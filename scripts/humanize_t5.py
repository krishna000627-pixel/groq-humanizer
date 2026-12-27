#!/usr/bin/env python3
"""Sentence-by-sentence T5-base paraphraser for GitHub Actions batch runs."""

from __future__ import annotations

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

MODEL_NAME = os.environ.get("MODEL_NAME", "humarin/chatgpt_paraphraser_on_T5_base").strip()
INPUT_FILE = os.environ.get("INPUT_FILE", "").strip()
TRANSLATE_HOPS = os.environ.get("TRANSLATE_HOPS", "none").strip().lower()
STRENGTH = os.environ.get("STRENGTH", "balanced").strip().lower()
STRIP_HEADINGS = os.environ.get("STRIP_HEADINGS", "true").strip().lower() == "true"

ABBREV_RE = re.compile(
    r"\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e|U\.S|U\.K|No|Inc|Ltd|St)\.$",
    re.IGNORECASE,
)
MD_HEADING_RE = re.compile(r"^#{1,6}\s+.*$")
NUMBER_RE = re.compile(r"\b\d{2,4}(?:,\d{3})*\b")
STOP_AI_PHRASES = (
    "delve", "tapestry", "multifaceted", "underscore", "furthermore",
    "moreover", "nevertheless", "in conclusion", "it is important to note",
    "pivotal", "realm", "embark", "foster", "leverage", "seamless",
    "harness", "testament", "ever-evolving", "holistic", "path forward",
    "not only", "not just",
)


def split_sentences(paragraph: str) -> list[str]:
    """Split a paragraph into individual sentences while respecting common abbreviations."""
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
    return sentences


def parse_paragraphs(text: str) -> list[list[str]]:
    """Split text into paragraphs on blank lines OR single newlines (never one huge blob)."""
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


def word_set(s: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", s.lower()))


def extract_proper_terms(sentence: str) -> set[str]:
    """Extract mid-sentence capitalized proper nouns/acronyms (e.g. UNESCO, Spain, Gellhorn)."""
    tokens = re.findall(r"\b[A-Z][A-Za-z0-9-]{1,}\b", sentence)
    if not tokens:
        return set()
    # Skip the very first word if it is only sentence-case (keep acronyms like UNESCO)
    first_word = sentence.strip().split()[0].strip(".,!?;:\"'()")
    terms: set[str] = set()
    for tok in tokens:
        if tok == first_word and not tok.isupper():
            continue
        terms.add(tok)
    return terms


def score_candidate(original: str, candidate: str) -> float:
    """Prefer paraphrases that preserve facts/numbers/names while genuinely changing phrasing."""
    cand = candidate.strip()
    if not cand:
        return -999.0

    score = 0.0
    orig_words = original.split()
    cand_words = cand.split()
    ratio = len(cand_words) / max(1, len(orig_words))

    # Keep length reasonably close to original
    if 0.65 <= ratio <= 1.45:
        score += 2.0
    elif 0.45 <= ratio <= 1.75:
        score += 0.5
    else:
        score -= 4.0

    # Strongly reward keeping exact numbers/years from original
    orig_nums = set(NUMBER_RE.findall(original))
    if orig_nums:
        kept = sum(1 for n in orig_nums if n in cand)
        score += (kept / len(orig_nums)) * 8.0
        if kept < len(orig_nums):
            score -= (len(orig_nums) - kept) * 4.0

    # Strongly reward keeping proper nouns/acronyms (e.g. UNESCO, Gaza, Martha)
    proper = extract_proper_terms(original)
    if proper:
        cand_lower = cand.lower()
        kept_names = sum(1 for t in proper if t.lower() in cand_lower)
        score += (kept_names / len(proper)) * 6.0
        if kept_names < len(proper):
            score -= (len(proper) - kept_names) * 3.0

    # Reward genuine wording difference (lower Jaccard overlap)
    ow = word_set(original)
    cw = word_set(cand)
    if ow and cw:
        jaccard = len(ow & cw) / len(ow | cw)
        if jaccard >= 0.98:
            score -= 2.5  # almost identical copy
        elif 0.30 <= jaccard <= 0.80:
            score += (1.0 - jaccard) * 3.5
        elif jaccard < 0.20:
            score -= 3.5  # likely hallucinated / drifted too far

    # Penalize em-dashes and leftover AI phrases
    score -= cand.count("—") * 1.2
    lower = cand.lower()
    for phrase in STOP_AI_PHRASES:
        if phrase in lower:
            score -= 1.0

    # Prefer proper ending punctuation when original has it
    if original.rstrip().endswith((".", "!", "?")) and cand.rstrip().endswith((".", "!", "?")):
        score += 0.5

    return score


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
            temperature=0.82,
            num_return_sequences=6,
            no_repeat_ngram_size=2,
            repetition_penalty=1.15,
        )
    else:  # balanced (default) — faithful beam search with proper-noun/number scoring
        gen_kwargs = dict(
            do_sample=False,
            num_beams=6,
            num_return_sequences=5,
            no_repeat_ngram_size=2,
            repetition_penalty=1.15,
        )

    max_new = min(320, max(64, int(len(sentence.split()) * 2.4)))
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
    return best.replace("—", ", ")


def translate_chunk_mymemory(text: str, src: str, dst: str) -> str:
    params = urllib.parse.urlencode({"q": text, "langpair": f"{src}|{dst}"})
    url = f"https://api.mymemory.translated.net/get?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "humanize-t5-action/1.0"})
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
        time.sleep(0.3)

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
    print(f"Loading model: {MODEL_NAME} (strength={STRENGTH}, translate={TRANSLATE_HOPS}, strip_headings={STRIP_HEADINGS})")
    t0 = time.time()
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
    model.eval()
    print(f"Model loaded in {time.time() - t0:.1f}s")

    summary_lines: list[str] = [
        "## T5-base Humanizer Results",
        f"- **Model:** `{MODEL_NAME}`",
        f"- **Strength:** `{STRENGTH}` | **Back-translation:** `{TRANSLATE_HOPS}` | **Strip headings:** `{STRIP_HEADINGS}`",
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
        for p_idx, sents in enumerate(paragraphs, 1):
            rewritten_sents: list[str] = []
            for s in sents:
                done += 1
                print(f"  [{done}/{total_sents}] Paragraph {p_idx}: {s[:70]}{'...' if len(s) > 70 else ''}")
                rewritten_sents.append(paraphrase_sentence(s, tokenizer, model))
            out_paragraphs.append(" ".join(rewritten_sents))

        result = "\n\n".join(out_paragraphs).strip()

        if TRANSLATE_HOPS and TRANSLATE_HOPS != "none":
            try:
                print(f"  Running MyMemory round-trip translation ({TRANSLATE_HOPS})...")
                result = round_trip_translate(result, TRANSLATE_HOPS)
            except Exception as exc:
                print(f"  WARNING: Back-translation skipped ({exc})", file=sys.stderr)
                summary_lines.append(f"> Note: Back-translation skipped for `{path.name}` ({exc}).")

        orig_nums = set(NUMBER_RE.findall(raw))
        missing_nums = sorted(n for n in orig_nums if n not in result)
        out_path = OUTPUT_DIR / f"{path.stem}.humanized.txt"
        out_path.write_text(result + "\n", encoding="utf-8")
        elapsed = time.time() - start
        print(f"Wrote {out_path.relative_to(ROOT)} in {elapsed:.1f}s (missing numbers: {missing_nums or 'none'})")

        summary_lines.append(f"### `{path.relative_to(ROOT)}` → `{out_path.relative_to(ROOT)}` ({elapsed:.1f}s)")
        if missing_nums:
            summary_lines.append(f"- ⚠️ Check missing numbers: `{', '.join(missing_nums)}`")
        summary_lines.append("")
        summary_lines.append("```text")
        summary_lines.append(result)
        summary_lines.append("```")
        summary_lines.append("")

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("\n".join(summary_lines) + "\n")


if __name__ == "__main__":
    main()
