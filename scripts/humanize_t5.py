#!/usr/bin/env python3
"""Full-phase sentence-by-sentence T5-base humanizer with exact cache tracking."""

from __future__ import annotations

import collections
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
INPUT_DIR = ROOT / "input"
OUTPUT_DIR = ROOT / "output"
CACHE_DIR = ROOT / ".t5-cache"
CACHE_FILE = CACHE_DIR / "sentence_cache.json"

MODEL_NAME = os.environ.get("MODEL_NAME", "humarin/chatgpt_paraphraser_on_T5_base").strip()
INPUT_FILE = os.environ.get("INPUT_FILE", "").strip()
TRANSLATE_HOPS = os.environ.get("TRANSLATE_HOPS", "none").strip().lower()
STRENGTH = os.environ.get("STRENGTH", "balanced").strip().lower()
STRIP_HEADINGS = os.environ.get("STRIP_HEADINGS", "true").strip().lower() != "false"
BYPASS_CACHE = os.environ.get("BYPASS_CACHE", "false").strip().lower() == "true"

ABBREV_RE = re.compile(
    r"\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e|U\.S|U\.K|No|Inc|Ltd|St)\.$",
    re.IGNORECASE,
)
MD_HEADING_RE = re.compile(r"^#{1,6}\s+.*$")
NUMBER_RE = re.compile(r"\b\d{2,4}(?:,\d{3})*\b")
NEGATION_WORDS = {"not", "never", "without", "no", "none", "neither", "cannot", "can't", "don't", "doesn't", "didn't", "won't", "weren't", "wasn't", "denied", "barred", "refused"}
STOP_AI_PHRASES = (
    "delve", "tapestry", "multifaceted", "underscore", "furthermore",
    "moreover", "nevertheless", "in conclusion", "it is important to note",
    "pivotal", "realm", "embark", "foster", "leverage", "seamless",
    "harness", "testament", "ever-evolving", "holistic", "path forward",
    "not only", "not just", "in addition,", "although ",
)
POLISH_REPLACEMENTS = [
    (re.compile(r"\s*—\s*"), ", "),
    (re.compile(r"\bIn addition,\s+"), "Also, "),
    (re.compile(r"\bFurthermore,\s+"), "Also, "),
    (re.compile(r"\bMoreover,\s+"), "Also, "),
    (re.compile(r"\bNevertheless,\s+"), "Still, "),
    (re.compile(r"\bConsequently,\s+"), "So, "),
    (re.compile(r"\bIn conclusion,\s+"), "In short, "),
    (re.compile(r"\s{2,}"), " "),
    (re.compile(r"\s+([,.;!?])"), r"\1"),
]


def sha_key(*parts: str) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(p.encode("utf-8"))
        h.update(b"\x00")
    return h.hexdigest()[:16]


def load_cache() -> dict[str, str]:
    if not CACHE_FILE.exists():
        return {}
    try:
        data = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {str(k): str(v) for k, v in data.items()}
    except Exception as exc:
        print(f"WARNING: Could not read cache ({exc}); starting fresh.", file=sys.stderr)
    return {}


def save_cache(cache: dict[str, str]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    # Cap at 5000 most recent entries to keep cache tiny and fast
    if len(cache) > 5000:
        keys = list(cache.keys())[-5000:]
        cache = {k: cache[k] for k in keys}
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


def split_long_sentence(sentence: str, max_words: int = 42) -> list[str]:
    """Sub-split very long sentences so T5-base does not loop or drop items."""
    words = sentence.split()
    if len(words) <= max_words:
        return [sentence]
    # Try semicolon split first
    if ";" in sentence:
        parts = [p.strip() for p in sentence.split(";") if p.strip()]
        if len(parts) > 1 and all(len(p.split()) >= 5 for p in parts):
            return parts
    # Fallback split at ", and " / ", but " / ", while " near midpoint
    mid = len(sentence) // 2
    matches = list(re.finditer(r",\s+(?:and|but|while|although|whereas)\s+", sentence))
    if matches:
        best = min(matches, key=lambda m: abs(m.start() - mid))
        left = sentence[:best.start()].strip()
        right = sentence[best.start() + 1:].strip()
        if len(left.split()) >= 8 and len(right.split()) >= 8:
            if not left.endswith((".", "!", "?")):
                left += "."
            right = right[0].upper() + right[1:]
            return [left, right]
    return [sentence]


def split_sentences(paragraph: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+", paragraph.strip())
    sentences: list[str] = []
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if sentences and ABBREV_RE.search(sentences[-1]):
            sentences[-1] = f"{sentences[-1]} {part}"
        else:
            sentences.append(part)
    expanded: list[str] = []
    for s in sentences:
        expanded.extend(split_long_sentence(s))
    return expanded


def parse_paragraphs(text: str) -> list[list[str]]:
    blocks: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if MD_HEADING_RE.match(line):
            if STRIP_HEADINGS:
                continue
            blocks.append(line)
            continue
        blocks.append(line)

    paragraphs: list[list[str]] = []
    for block in blocks:
        if MD_HEADING_RE.match(block):
            paragraphs.append([block])
            continue
        sents = split_sentences(block)
        if sents:
            paragraphs.append(sents)
    return paragraphs


def word_list(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", s.lower())


def extract_proper_terms(sentence: str) -> set[str]:
    tokens = re.findall(r"\b[A-Z][A-Za-z0-9-]{1,}\b", sentence)
    if not tokens:
        return set()
    first_word = sentence.strip().split()[0].strip(".,!?;:\"'()")
    return {tok for tok in tokens if not (tok == first_word and not tok.isupper())}


def score_candidate(original: str, candidate: str) -> float:
    cand = candidate.strip()
    if not cand:
        return -999.0

    score = 0.0
    ow_list = word_list(original)
    cw_list = word_list(cand)
    ratio = len(cw_list) / max(1, len(ow_list))

    # Length preservation
    if 0.68 <= ratio <= 1.40:
        score += 2.0
    elif 0.50 <= ratio <= 1.65:
        score += 0.5
    else:
        score -= 4.5

    # Exact numbers/years preserved
    orig_nums = set(NUMBER_RE.findall(original))
    if orig_nums:
        kept = sum(1 for n in orig_nums if n in cand)
        score += (kept / len(orig_nums)) * 8.0
        if kept < len(orig_nums):
            score -= (len(orig_nums) - kept) * 4.5

    # Proper nouns / acronyms preserved
    proper = extract_proper_terms(original)
    if proper:
        cand_lower = cand.lower()
        kept_names = sum(1 for t in proper if t.lower() in cand_lower)
        score += (kept_names / len(proper)) * 6.5
        if kept_names < len(proper):
            score -= (len(proper) - kept_names) * 3.5

    # Negation / polarity preservation (prevents "without being denied" flips)
    orig_negs = sum(1 for w in ow_list if w in NEGATION_WORDS)
    cand_negs = sum(1 for w in cw_list if w in NEGATION_WORDS)
    if orig_negs != cand_negs:
        score -= abs(orig_negs - cand_negs) * 2.5

    # Penalize T5 word-looping (e.g. "harassment ... harassment ... harassment")
    orig_counts = collections.Counter(w for w in ow_list if len(w) >= 5)
    cand_counts = collections.Counter(w for w in cw_list if len(w) >= 5)
    for w, count in cand_counts.items():
        if count >= 2 and count > orig_counts.get(w, 0) + 1:
            score -= (count - orig_counts.get(w, 0)) * 3.0

    # Reward genuine paraphrasing (lower Jaccard overlap, without hallucination)
    ow = set(ow_list)
    cw = set(cw_list)
    if ow and cw:
        jaccard = len(ow & cw) / len(ow | cw)
        if jaccard >= 0.97:
            score -= 2.5
        elif 0.30 <= jaccard <= 0.80:
            score += (1.0 - jaccard) * 3.5
        elif jaccard < 0.22:
            score -= 4.0

    # Penalize em-dashes and leftover AI phrases
    score -= cand.count("—") * 1.2
    lower = cand.lower()
    for phrase in STOP_AI_PHRASES:
        if phrase in lower:
            score -= 1.0

    if original.rstrip().endswith((".", "!", "?")) and cand.rstrip().endswith((".", "!", "?")):
        score += 0.5

    return score


def polish_text(text: str) -> str:
    cleaned = text.strip()
    for pat, rep in POLISH_REPLACEMENTS:
        cleaned = pat.sub(rep, cleaned)
    return cleaned.strip()


def paraphrase_sentence(
    sentence: str,
    tokenizer: AutoTokenizer,
    model: AutoModelForSeq2SeqLM,
) -> str:
    if MD_HEADING_RE.match(sentence) or len(sentence.split()) < 4:
        return sentence

    if "paws" in MODEL_NAME.lower():
        prompt = f"paraphrase: {sentence} </s>"
    else:
        prompt = f"paraphrase: {sentence}"

    max_in = min(384, max(128, int(len(sentence.split()) * 3)))
    inputs = tokenizer(
        prompt,
        return_tensors="pt",
        padding="longest",
        max_length=max_in,
        truncation=True,
    )

    if STRENGTH == "light":
        gen_kwargs = dict(
            do_sample=False,
            num_beams=4,
            num_return_sequences=3,
            no_repeat_ngram_size=2,
            repetition_penalty=1.1,
        )
    elif STRENGTH == "deep":
        gen_kwargs = dict(
            do_sample=True,
            top_p=0.9,
            top_k=40,
            temperature=0.8,
            num_return_sequences=6,
            no_repeat_ngram_size=2,
            repetition_penalty=1.15,
        )
    else:
        gen_kwargs = dict(
            do_sample=False,
            num_beams=6,
            num_return_sequences=5,
            no_repeat_ngram_size=2,
            repetition_penalty=1.15,
        )

    max_new = min(320, max(64, int(len(sentence.split()) * 2.2)))
    with torch.no_grad():
        outputs = model.generate(
            inputs["input_ids"],
            attention_mask=inputs.get("attention_mask"),
            max_new_tokens=max_new,
            **gen_kwargs,
        )

    candidates = [
        re.sub(r"\s+", " ", txt).strip()
        for txt in tokenizer.batch_decode(outputs, skip_special_tokens=True)
    ]
    best = max(candidates, key=lambda c: score_candidate(sentence, c))
    return polish_text(best)


def translate_chunk_mymemory(text: str, src: str, dst: str) -> str:
    params = urllib.parse.urlencode({"q": text, "langpair": f"{src}|{dst}"})
    url = f"https://api.mymemory.translated.net/get?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "humanize-t5-action/2.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if data.get("quotaFinished"):
        raise RuntimeError("MyMemory daily quota reached.")
    translated = (data.get("responseData") or {}).get("translatedText", "")
    if not translated:
        raise RuntimeError("Empty MyMemory response.")
    return html.unescape(translated).strip()


def round_trip_translate(text: str, hops_spec: str) -> str:
    if not hops_spec or hops_spec == "none":
        return text
    pivots = [p.strip() for p in hops_spec.split(",") if p.strip()]
    chain = ["en", *pivots, "en"]
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    current = paragraphs

    for i in range(len(chain) - 1):
        src, dst = chain[i], chain[i + 1]
        next_paras: list[str] = []
        for para in current:
            sents = split_sentences(para)
            chunks: list[str] = []
            buf = ""
            for s in sents:
                if len(buf) + len(s) + 1 <= 360:
                    buf = f"{buf} {s}".strip()
                else:
                    if buf:
                        chunks.append(buf)
                    buf = s[:360]
            if buf:
                chunks.append(buf)
            out_chunks = [translate_chunk_mymemory(c, src, dst) for c in chunks]
            next_paras.append(" ".join(out_chunks).strip())
        current = next_paras
        time.sleep(0.25)

    return "\n\n".join(current)


def resolve_input_files() -> list[Path]:
    if INPUT_FILE:
        target = ROOT / INPUT_FILE
        if not target.exists():
            print(f"ERROR: Input file not found: {target}", file=sys.stderr)
            sys.exit(1)
        return [target]
    if not INPUT_DIR.exists():
        print("No input/ folder found.")
        return []
    return sorted(p for p in INPUT_DIR.iterdir() if p.is_file() and p.suffix.lower() in {".txt", ".md"})


def main() -> None:
    files = resolve_input_files()
    if not files:
        print("No input .txt or .md files found in input/.")
        return

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    cache = load_cache()
    print(f"Loaded sentence cache: {len(cache)} entries (bypass={BYPASS_CACHE})")

    tokenizer: AutoTokenizer | None = None
    model: AutoModelForSeq2SeqLM | None = None

    def ensure_model() -> tuple[AutoTokenizer, AutoModelForSeq2SeqLM]:
        nonlocal tokenizer, model
        if tokenizer is None or model is None:
            print(f"Loading model: {MODEL_NAME} (strength={STRENGTH}, translate={TRANSLATE_HOPS}, strip_headings={STRIP_HEADINGS})")
            t0 = time.time()
            tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
            model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
            model.eval()
            print(f"Model loaded in {time.time() - t0:.1f}s")
        return tokenizer, model

    summary_lines: list[str] = [
        "## T5-base Full-Phase Results",
        f"- **Model:** `{MODEL_NAME}`",
        f"- **Strength:** `{STRENGTH}` | **MT:** `{TRANSLATE_HOPS}` | **Bypass cache:** `{BYPASS_CACHE}`",
        "",
    ]

    for path in files:
        raw = path.read_text(encoding="utf-8")
        paragraphs = parse_paragraphs(raw)
        total_sents = sum(len(p) for p in paragraphs)
        print(f"Processing {path.relative_to(ROOT)}: {len(paragraphs)} paragraphs, {total_sents} sentences")
        start = time.time()

        out_paragraphs: list[str] = []
        done = 0
        cache_hits = 0
        fresh_runs = 0

        for p_idx, sents in enumerate(paragraphs, 1):
            rewritten_sents: list[str] = []
            for s in sents:
                done += 1
                s_key = sha_key(MODEL_NAME, STRENGTH, s)
                if not BYPASS_CACHE and s_key in cache:
                    cache_hits += 1
                    print(f"  [{done}/{total_sents}] CACHE HIT ({s_key}): {s[:60]}...")
                    rewritten_sents.append(cache[s_key])
                else:
                    tok, mdl = ensure_model()
                    fresh_runs += 1
                    print(f"  [{done}/{total_sents}] T5 RUN ({s_key}): {s[:60]}...")
                    out_s = paraphrase_sentence(s, tok, mdl)
                    cache[s_key] = out_s
                    rewritten_sents.append(out_s)
            out_paragraphs.append(" ".join(rewritten_sents))

        result = polish_text("\n\n".join(out_paragraphs))
        # Preserve paragraph breaks after polish
        result = "\n\n".join(polish_text(p) for p in out_paragraphs).strip()

        mt_ok = True
        if TRANSLATE_HOPS and TRANSLATE_HOPS != "none":
            try:
                print(f"  Running MyMemory round-trip translation ({TRANSLATE_HOPS})...")
                result = round_trip_translate(result, TRANSLATE_HOPS)
                result = "\n\n".join(polish_text(p) for p in result.split("\n\n") if p.strip()).strip()
            except Exception as exc:
                mt_ok = False
                print(f"  WARNING: Back-translation skipped ({exc})", file=sys.stderr)
                summary_lines.append(f"> Note: Back-translation skipped for `{path.name}` ({exc}).")

        orig_nums = set(NUMBER_RE.findall(raw))
        missing_nums = sorted(n for n in orig_nums if n not in result)
        doc_key = sha_key(MODEL_NAME, STRENGTH, TRANSLATE_HOPS, str(STRIP_HEADINGS), raw.strip())

        out_path = OUTPUT_DIR / f"{path.stem}.humanized.txt"
        out_path.write_text(result + "\n", encoding="utf-8")

        elapsed = round(time.time() - start, 1)
        meta = {
            "cacheKey": doc_key,
            "model": MODEL_NAME,
            "strength": STRENGTH,
            "translateHops": TRANSLATE_HOPS,
            "stripHeadings": STRIP_HEADINGS,
            "mtApplied": mt_ok and TRANSLATE_HOPS != "none",
            "totalSentences": total_sents,
            "cacheHits": cache_hits,
            "freshRuns": fresh_runs,
            "cacheStoreSize": len(cache),
            "missingNumbers": missing_nums,
            "elapsedSeconds": elapsed,
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        meta_path = OUTPUT_DIR / f"{path.stem}.meta.json"
        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

        print(f"Wrote {out_path.relative_to(ROOT)} in {elapsed}s | cache {cache_hits}/{total_sents} hits | key={doc_key}")
        summary_lines.append(
            f"### `{path.relative_to(ROOT)}` → `{out_path.relative_to(ROOT)}` ({elapsed}s, cache `{cache_hits}/{total_sents}`, key `{doc_key}`)"
        )
        if missing_nums:
            summary_lines.append(f"- Missing numbers check: `{', '.join(missing_nums)}`")
        summary_lines.extend(["", "```text", result, "```", ""])

    save_cache(cache)
    print(f"Saved sentence cache: {len(cache)} total entries")

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("\n".join(summary_lines) + "\n")


if __name__ == "__main__":
    main()
