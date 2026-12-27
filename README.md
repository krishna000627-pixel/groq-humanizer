# Humanize — Full-Phase T5-base Pipeline (`v6.0`)

A minimal, focused **`T5-base`** humanizer powered by **GitHub Actions** and linked directly to **GitHub Pages**, with exact sentence-level and run-level cache tracking.

## How it works
1. **Browser Cache Store (`SHA-256`)** — every exact `(model + strength + MT + stripHeadings + text)` run is cached locally for instant **0.0s** hits, with a **Cache** drawer to inspect, load, delete, or clear entries (and a **Re-run (fresh)** button to bypass).
2. **GitHub Actions Sentence Cache (`.t5-cache/sentence_cache.json`)** — persists across runs via `actions/cache@v4`, keyed by `sha256(model + strength + sentence)`. If you edit 2 sentences in a long article, all unchanged sentences hit cache instantly.
3. **Full-Phase T5-base Script (`scripts/humanize_t5.py`)**:
   - Sub-splits very long sentences (`>42` words) to prevent T5 looping/repetition.
   - Scores candidates to preserve **numbers/years**, **proper nouns/acronyms**, and **negations/polarity**, while penalizing repeated words (`harassment... harassment`).
   - Polishes robotic transitions and optionally runs MyMemory round-trip translation (`de`, `fr`, `es`, `ja`, `de,fr`).
   - Writes `output/<name>.humanized.txt` and `output/<name>.meta.json` with exact cache-hit counts.

## Live Website
https://krishna000627-pixel.github.io/groq-humanizer/

Add a fine-grained GitHub token (**Contents: Read & write** + **Actions: Read & write** on this repo only) under **GitHub Token**. Your token stays strictly in this browser (path-scoped cookie or `localStorage`).
