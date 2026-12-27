#!/usr/bin/env python3
"""v10.0 Offline Humanizer: BART-paraphrase -> Humarin T5-base (1x/2x) -> OPUS-MT round-trip.
Zero external API quotas, invented-name blocker, negation/number guards,
standalone title stripping, auto ~380-word chunking, and exact sentence cache tracking."""

from __future__ import annotations

import collections
import gc
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
INPUT_DIR = ROOT / "input"
OUTPUT_DIR = ROOT / "output"
CACHE_DIR = ROOT / ".t5-cache"
CACHE_FILE = CACHE_DIR / "sentence_cache.json"

BART_ID = "eugenesiow/bart-paraphrase"
HUMARIN_ID = "humarin/chatgpt_paraphraser_on_T5_base"
OPUS_PAIRS: dict[str, tuple[str, str]] = {
    "de": ("Helsinki-NLP/opus-mt-en-de", "Helsinki-NLP/opus-mt-de-en"),
    "fr": ("Helsinki-NLP/opus-mt-en-fr", "Helsinki-NLP/opus-mt-fr-en"),
    "es": ("Helsinki-NLP/opus-mt-en-es", "Helsinki-NLP/opus-mt-es-en"),
}
# Verified Hugging Face PR refs containing model.safetensors (avoids PyTorch CVE-2025-32434 .bin restriction)
SAFETENSORS_REVISIONS: dict[str, str] = {
    "Helsinki-NLP/opus-mt-en-de": "refs/pr/5",
    "Helsinki-NLP/opus-mt-de-en": "refs/pr/6",
    "Helsinki-NLP/opus-mt-en-fr": "refs/pr/9",
    "Helsinki-NLP/opus-mt-fr-en": "refs/pr/17",
    "Helsinki-NLP/opus-mt-en-es": "refs/pr/4",
    "Helsinki-NLP/opus-mt-es-en": "refs/pr/6",
}

PASSES = 1 if str(os.environ.get("PASSES", "2")).strip() == "1" else 2
INPUT_FILE = os.environ.get("INPUT_FILE", "").strip()
TRANSLATE_HOPS = os.environ.get("TRANSLATE_HOPS", "de").strip().lower()
STRENGTH = os.environ.get("STRENGTH", "balanced").strip().lower()
STRIP_HEADINGS = os.environ.get("STRIP_HEADINGS", "true").strip().lower() != "false"
BYPASS_CACHE = os.environ.get("BYPASS_CACHE", "false").strip().lower() == "true"
CHUNK_TARGET_WORDS = 380

ABBREV_RE = re.compile(
    r"\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e|U\.S|U\.K|No|Inc|Ltd|St)\.$",
    re.IGNORECASE,
)
HONORIFIC_RE = re.compile(r"\b(Mr|Mrs|Ms|Dr|Prof)\.\s+[A-Z][a-z]+")
MD_HEADING_RE = re.compile(r"^#{1,6}\s+.*$")
NUMBER_RE = re.compile(r"\b\d{2,4}(?:,\d{3})*\b")
COMMON_SENT_WORDS = {
    "The", "This", "That", "These", "Those", "There", "Their", "They", "Then",
    "When", "Where", "While", "Which", "With", "Without", "Since", "Although",
    "Also", "Many", "Most", "More", "Some", "Such", "After", "Before", "During",
    "Between", "Through", "Over", "Under", "Even", "Still", "However", "Despite",
    "Because", "Women", "Female", "Journalists", "Reporters", "Online", "Local",
    "Global", "World", "War", "Wars", "Conflict", "Conflicts", "Frontlines",
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    "January", "February", "March", "April", "May", "June", "July", "August",
    "September", "October", "November", "December",
}
NEGATION_WORDS = {
    "not", "never", "without", "no", "none", "neither", "cannot",
    "can't", "don't", "doesn't", "didn't", "won't", "weren't", "wasn't",
    "denied", "barred", "refused",
}
STOP_AI_PHRASES = (
    "delve", "tapestry", "multifaceted", "underscore", "furthermore",
    "moreover", "nevertheless", "in conclusion", "it is important to note",
    "pivotal", "realm", "embark", "foster", "leverage", "seamless",
    "harness", "testament", "ever-evolving", "holistic", "path forward",
    "not only", "not just", "in addition,", "although ",
)
POLISH_REPLACEMENTS = [
    (re.compile(r"^\s*paraphrasedoutput:\s*", re.IGNORECASE), ""),
    (re.compile(r"^\s*paraphrase:\s*", re.IGNORECASE), ""),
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


def resolve_pass_chain(passes: int) -> list[str]:
    """1x = BART -> Humarin; 2x = BART -> Humarin -> Humarin."""
    return [BART_ID, HUMARIN_ID] if passes <= 1 else [BART_ID, HUMARIN_ID, HUMARIN_ID]


def resolve_mt_langs(hops_spec: str) -> list[str]:
    if not hops_spec or hops_spec == "none":
        return []
    return [lang.strip() for lang in hops_spec.split(",") if lang.strip() in OPUS_PAIRS]


def is_standalone_title(line: str, idx: int) -> bool:
    s = line.strip()
    if not s or s.endswith((".", "!", "?", ";", ",")):
        return False
    words = s.split()
    if len(words) < 2 or len(words) > 22:
        return False
    if idx == 0 or len(words) <= 9:
        return True
    if ":" in s and len(words) <= 18:
        return True
    return False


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
    if len(cache) > 10000:
        keys = list(cache.keys())[-10000:]
        cache = {k: cache[k] for k in keys}
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


def split_long_sentence(sentence: str, max_words: int = 40) -> list[str]:
    words = sentence.split()
    if len(words) <= max_words:
        return [sentence]
    if ";" in sentence:
        parts = [p.strip() for p in sentence.split(";") if p.strip()]
        if len(parts) > 1 and all(len(p.split()) >= 5 for p in parts):
            out: list[str] = []
            for p in parts:
                if not p.endswith((".", "!", "?")):
                    p += "."
                out.extend(split_long_sentence(p, max_words))
            return out

    mid = len(sentence) // 2
    matches = list(re.finditer(r",\s+(?:and|but|while|although|whereas|which|where)\s+", sentence))
    if not matches:
        matches = list(re.finditer(r",\s+", sentence))
    if matches:
        best = min(matches, key=lambda m: abs(m.start() - mid))
        left = sentence[:best.start()].strip()
        right = sentence[best.start() + 1:].strip()
        if len(left.split()) >= 6 and len(right.split()) >= 6:
            if not left.endswith((".", "!", "?")):
                left += "."
            right = right[0].upper() + right[1:]
            return split_long_sentence(left, max_words) + split_long_sentence(right, max_words)
    return [sentence]


def split_sentences(paragraph: str, max_words: int = 40) -> list[str]:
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
        expanded.extend(split_long_sentence(s, max_words))
    return expanded


def parse_paragraphs(text: str, strip_titles: bool = True, max_words: int = 40) -> list[list[str]]:
    blocks: list[str] = []
    raw_lines = [l.strip() for l in text.splitlines() if l.strip()]
    for idx, line in enumerate(raw_lines):
        if MD_HEADING_RE.match(line):
            if strip_titles:
                continue
            blocks.append(line)
            continue
        if strip_titles and is_standalone_title(line, idx):
            print(f"  Stripped standalone title: {line}")
            continue
        blocks.append(line)

    paragraphs: list[list[str]] = []
    for block in blocks:
        if MD_HEADING_RE.match(block):
            paragraphs.append([block])
            continue
        sents = split_sentences(block, max_words)
        if sents:
            paragraphs.append(sents)
    return paragraphs


def build_chunks(paragraphs: list[str], target_words: int = CHUNK_TARGET_WORDS) -> list[dict]:
    chunks: list[list[str]] = []
    current: list[str] = []
    cur_words = 0

    for para in paragraphs:
        p = para.strip()
        if not p:
            continue
        pw = len(p.split())
        if pw > target_words * 1.25:
            for s in split_sentences(p, 999):
                sw = len(s.split())
                if current and cur_words + sw > target_words:
                    chunks.append([" ".join(current)])
                    current = [s]
                    cur_words = sw
                else:
                    current.append(s)
                    cur_words += sw
            if current:
                chunks.append([" ".join(current)])
                current = []
                cur_words = 0
            continue

        if current and cur_words + pw > target_words:
            chunks.append(current)
            current = [p]
            cur_words = pw
        else:
            current.append(p)
            cur_words += pw

    if current:
        chunks.append(current)

    return [
        {"index": i, "words": len("\n\n".join(paras).split()), "text": "\n\n".join(paras).strip()}
        for i, paras in enumerate(chunks, 1)
    ]


def word_list(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", s.lower())


def extract_proper_terms(sentence: str) -> set[str]:
    tokens = re.findall(r"\b[A-Z][A-Za-z0-9-]{1,}\b", sentence)
    if not tokens:
        return set()
    first_word = sentence.strip().split()[0].strip(".,!?;:\"'()")
    terms: set[str] = set()
    for tok in tokens:
        if tok == first_word and not tok.isupper():
            continue
        if tok in COMMON_SENT_WORDS and not tok.isupper():
            continue
        terms.add(tok)
    return terms


def find_invented_names(source_text: str, candidate_text: str) -> list[str]:
    src_lower = source_text.lower()
    invented: set[str] = set()
    for m in HONORIFIC_RE.finditer(candidate_text):
        phrase = m.group(0)
        if phrase.lower() not in src_lower:
            invented.add(phrase)
    for tok in extract_proper_terms(candidate_text):
        if len(tok) <= 2 and not tok.isupper():
            continue
        if tok.lower() not in src_lower:
            invented.add(tok)
    return sorted(invented)


def polish_text(text: str) -> str:
    cleaned = text.strip()
    for pat, rep in POLISH_REPLACEMENTS:
        cleaned = pat.sub(rep, cleaned)
    return cleaned.strip()


def score_candidate(original: str, candidate: str) -> float:
    cand = polish_text(candidate)
    if not cand:
        return -999.0

    score = 0.0
    ow_list = word_list(original)
    cw_list = word_list(cand)
    ratio = len(cw_list) / max(1, len(ow_list))

    if 0.68 <= ratio <= 1.40:
        score += 2.0
    elif 0.50 <= ratio <= 1.65:
        score += 0.5
    else:
        score -= 4.5

    orig_nums = set(NUMBER_RE.findall(original))
    if orig_nums:
        kept = sum(1 for n in orig_nums if n in cand)
        score += (kept / len(orig_nums)) * 8.0
        if kept < len(orig_nums):
            score -= (len(orig_nums) - kept) * 4.5

    proper = extract_proper_terms(original)
    if proper:
        cand_lower = cand.lower()
        kept_names = sum(1 for t in proper if t.lower() in cand_lower)
        score += (kept_names / len(proper)) * 7.0
        if kept_names < len(proper):
            score -= (len(proper) - kept_names) * 4.0

    invented = find_invented_names(original, cand)
    for item in invented:
        score -= 12.0 if "." in item else 8.0

    orig_negs = sum(1 for w in ow_list if w in NEGATION_WORDS)
    cand_negs = sum(1 for w in cw_list if w in NEGATION_WORDS)
    if orig_negs != cand_negs:
        score -= abs(orig_negs - cand_negs) * 2.5

    orig_counts = collections.Counter(w for w in ow_list if len(w) >= 5)
    cand_counts = collections.Counter(w for w in cw_list if len(w) >= 5)
    for w, count in cand_counts.items():
        if count >= 2 and count > orig_counts.get(w, 0) + 1:
            score -= (count - orig_counts.get(w, 0)) * 3.0

    ow = set(ow_list)
    cw = set(cw_list)
    if ow and cw:
        jaccard = len(ow & cw) / len(ow | cw)
        if jaccard >= 0.97:
            score -= 2.5
        elif 0.28 <= jaccard <= 0.80:
            score += (1.0 - jaccard) * 3.5
        elif jaccard < 0.20:
            score -= 4.0

    score -= cand.count("—") * 1.2
    lower = cand.lower()
    for phrase in STOP_AI_PHRASES:
        if phrase in lower:
            score -= 1.0

    if original.rstrip().endswith((".", "!", "?")) and cand.rstrip().endswith((".", "!", "?")):
        score += 0.5

    return score


def format_prompt(model_id: str, sentence: str) -> str:
    return sentence if "bart" in model_id.lower() else f"paraphrase: {sentence}"


def paraphrase_sentence(
    model_id: str,
    sentence: str,
    tokenizer: AutoTokenizer,
    model: AutoModelForSeq2SeqLM,
) -> str:
    if MD_HEADING_RE.match(sentence) or len(sentence.split()) < 4:
        return sentence

    prompt = format_prompt(model_id, sentence)
    max_in = min(384, max(128, int(len(sentence.split()) * 3)))
    max_new = min(320, max(64, int(len(sentence.split()) * 2.2)))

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
            num_beams=1,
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

    with torch.no_grad():
        outputs = model.generate(
            inputs["input_ids"],
            attention_mask=inputs.get("attention_mask"),
            max_new_tokens=max_new,
            early_stopping=True if not gen_kwargs.get("do_sample") else False,
            **gen_kwargs,
        )

    candidates = [
        polish_text(re.sub(r"\s+", " ", txt))
        for txt in tokenizer.batch_decode(outputs, skip_special_tokens=True)
    ]
    best = max(candidates, key=lambda c: score_candidate(sentence, c))
    return polish_text(best)


def opus_translate_batch(
    sentences: list[str],
    tokenizer: AutoTokenizer,
    model: AutoModelForSeq2SeqLM,
) -> list[str]:
    if not sentences:
        return []
    out: list[str] = []
    batch_size = 8
    for i in range(0, len(sentences), batch_size):
        batch = sentences[i : i + batch_size]
        inputs = tokenizer(batch, return_tensors="pt", padding=True, truncation=True, max_length=256)
        with torch.no_grad():
            gen = model.generate(**inputs, max_new_tokens=256, num_beams=4)
        out.extend(polish_text(t) for t in tokenizer.batch_decode(gen, skip_special_tokens=True))
    return out


def resolve_input_files() -> list[Path]:
    if INPUT_FILE:
        target = ROOT / INPUT_FILE
        if not target.exists():
            print(f"ERROR: Input file not found: {target}", file=sys.stderr)
            sys.exit(1)
        return [target]
    if not INPUT_DIR.exists():
        return []
    return sorted(p for p in INPUT_DIR.iterdir() if p.is_file() and p.suffix.lower() in {".txt", ".md"})


def main() -> None:
    files = resolve_input_files()
    if not files:
        print("No input .txt or .md files found in input/.")
        return

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    pass_chain = resolve_pass_chain(PASSES)
    mt_langs = resolve_mt_langs(TRANSLATE_HOPS)
    cache = load_cache()
    print(f"Chain: {' -> '.join(pass_chain)} | offline MT: {mt_langs or 'none'} | strength={STRENGTH} | bypass={BYPASS_CACHE}")
    print(f"Loaded sentence cache: {len(cache)} entries")

    texts: dict[Path, str] = {p: p.read_text(encoding="utf-8") for p in files}
    working: dict[Path, str] = dict(texts)
    stats: dict[Path, dict[str, int]] = {
        p: {"hits": 0, "fresh": 0, "total": 0} for p in files
    }
    start_all = time.time()

    loaded_model_id: str | None = None
    tokenizer: AutoTokenizer | None = None
    model: AutoModelForSeq2SeqLM | None = None

    def ensure_model(model_id: str) -> tuple[AutoTokenizer, AutoModelForSeq2SeqLM]:
        nonlocal loaded_model_id, tokenizer, model
        if loaded_model_id == model_id and tokenizer is not None and model is not None:
            return tokenizer, model
        if model is not None or tokenizer is not None:
            print(f"Unloading {loaded_model_id} to free RAM...")
            del model, tokenizer
            model = None
            tokenizer = None
            gc.collect()
        print(f"Loading model: {model_id}")
        t0 = time.time()
        rev = SAFETENSORS_REVISIONS.get(model_id)
        if rev:
            tokenizer = AutoTokenizer.from_pretrained(model_id, revision=rev)
            model = AutoModelForSeq2SeqLM.from_pretrained(model_id, revision=rev, use_safetensors=True)
        else:
            tokenizer = AutoTokenizer.from_pretrained(model_id)
            model = AutoModelForSeq2SeqLM.from_pretrained(model_id)
        model.eval()
        loaded_model_id = model_id
        print(f"Model ready in {time.time() - t0:.1f}s")
        return tokenizer, model

    # Stage 1..N: BART -> Humarin (1x or 2x)
    for pass_idx, model_id in enumerate(pass_chain, 1):
        print(f"\n=== Pass {pass_idx}/{len(pass_chain)}: {model_id} ===")
        for path in files:
            paragraphs = parse_paragraphs(working[path], strip_titles=STRIP_HEADINGS if pass_idx == 1 else False, max_words=40)
            total_sents = sum(len(p) for p in paragraphs)
            stats[path]["total"] += total_sents
            print(f"Processing {path.relative_to(ROOT)}: {len(paragraphs)} paragraphs, {total_sents} sentences")

            out_paragraphs: list[str] = []
            done = 0
            for sents in paragraphs:
                rewritten_sents: list[str] = []
                for s in sents:
                    done += 1
                    s_key = sha_key(model_id, STRENGTH, "v10", s)
                    if not BYPASS_CACHE and s_key in cache:
                        stats[path]["hits"] += 1
                        print(f"  [P{pass_idx} {done}/{total_sents}] HIT ({s_key})")
                        rewritten_sents.append(cache[s_key])
                    else:
                        tok, mdl = ensure_model(model_id)
                        stats[path]["fresh"] += 1
                        print(f"  [P{pass_idx} {done}/{total_sents}] RUN ({s_key}): {s[:55]}...")
                        out_s = paraphrase_sentence(model_id, s, tok, mdl)
                        cache[s_key] = out_s
                        rewritten_sents.append(out_s)
                out_paragraphs.append(" ".join(rewritten_sents))

            working[path] = "\n\n".join(polish_text(p) for p in out_paragraphs if p.strip()).strip()
            save_cache(cache)

    # Stage N+1: Offline OPUS-MT Round-trip Translation (zero API limits!)
    mt_applied = False
    for lang in mt_langs:
        fwd_id, rev_id = OPUS_PAIRS[lang]
        print(f"\n=== Offline OPUS-MT Round-trip: EN -> {lang.upper()} -> EN ===")
        for mt_model_id in (fwd_id, rev_id):
            for path in files:
                paragraphs = [p.strip() for p in working[path].split("\n\n") if p.strip()]
                para_sents = [split_sentences(p, 40) for p in paragraphs]
                flat_sents = [s for ps in para_sents for s in ps]
                stats[path]["total"] += len(flat_sents)

                missing_indices: list[int] = []
                missing_texts: list[str] = []
                resolved: list[str] = [""] * len(flat_sents)
                for idx, s in enumerate(flat_sents):
                    m_key = sha_key("opus", mt_model_id, s)
                    if not BYPASS_CACHE and m_key in cache:
                        stats[path]["hits"] += 1
                        resolved[idx] = cache[m_key]
                    else:
                        stats[path]["fresh"] += 1
                        missing_indices.append(idx)
                        missing_texts.append(s)

                if missing_texts:
                    tok, mdl = ensure_model(mt_model_id)
                    print(f"  {mt_model_id}: translating {len(missing_texts)}/{len(flat_sents)} sentences...")
                    translated = opus_translate_batch(missing_texts, tok, mdl)
                    for idx, orig_s, tr_s in zip(missing_indices, missing_texts, translated):
                        m_key = sha_key("opus", mt_model_id, orig_s)
                        cache[m_key] = tr_s
                        resolved[idx] = tr_s
                else:
                    print(f"  {mt_model_id}: {len(flat_sents)}/{len(flat_sents)} cache hits!")

                cursor = 0
                out_paras: list[str] = []
                for ps in para_sents:
                    seg = resolved[cursor : cursor + len(ps)]
                    cursor += len(ps)
                    out_paras.append(polish_text(" ".join(seg)))
                working[path] = "\n\n".join(p for p in out_paras if p).strip()
                save_cache(cache)
        mt_applied = True

    summary_lines: list[str] = [
        "## Humanizer Results (v10.0 — BART + Humarin + Offline OPUS-MT)",
        f"- **Chain:** `{' → '.join(pass_chain)}`",
        f"- **Offline MT:** `{', '.join(l.upper() for l in mt_langs) or 'none'}` | **Strength:** `{STRENGTH}`",
        "",
    ]

    for path in files:
        raw = texts[path]
        result = working[path]
        out_paras = [p.strip() for p in result.split("\n\n") if p.strip()]
        chunks = build_chunks(out_paras, CHUNK_TARGET_WORDS)

        orig_nums = set(NUMBER_RE.findall(raw))
        missing_nums = sorted(n for n in orig_nums if n not in result)
        invented_names = find_invented_names(raw, result)
        doc_key = sha_key("v10", str(PASSES), STRENGTH, TRANSLATE_HOPS, str(STRIP_HEADINGS), raw.strip())

        out_path = OUTPUT_DIR / f"{path.stem}.humanized.txt"
        out_path.write_text(result + "\n", encoding="utf-8")

        elapsed = round(time.time() - start_all, 1)
        st = stats[path]
        meta = {
            "cacheKey": doc_key,
            "model": "hybrid:bart+humarin+opus",
            "chain": pass_chain,
            "passes": PASSES,
            "strength": STRENGTH,
            "translateHops": TRANSLATE_HOPS,
            "stripHeadings": STRIP_HEADINGS,
            "mtApplied": mt_applied,
            "totalSentences": st["total"],
            "cacheHits": st["hits"],
            "freshRuns": st["fresh"],
            "cacheStoreSize": len(cache),
            "missingNumbers": missing_nums,
            "inventedNames": invented_names,
            "elapsedSeconds": elapsed,
            "chunks": chunks,
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        (OUTPUT_DIR / f"{path.stem}.meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

        print(f"Wrote {out_path.relative_to(ROOT)} ({len(chunks)} chunks) in {elapsed}s | cache {st['hits']}/{st['total']} | invented={invented_names}")
        summary_lines.append(
            f"### `{path.relative_to(ROOT)}` → `{out_path.relative_to(ROOT)}` ({len(chunks)} chunks, {elapsed}s, cache `{st['hits']}/{st['total']}`)"
        )
        if missing_nums:
            summary_lines.append(f"- Missing numbers: `{', '.join(missing_nums)}`")
        if invented_names:
            summary_lines.append(f"- Check new capitalized names: `{', '.join(invented_names[:10])}`")
        for c in chunks:
            summary_lines.extend([f"**Chunk {c['index']} ({c['words']} words)**", "```text", c["text"], "```", ""])

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("\n".join(summary_lines) + "\n")


if __name__ == "__main__":
    main()
