# Humanize — Offline `BART → Humarin → OPUS-MT` Pipeline (`v10.0`)

Quota-free, fact-guarded humanizer powered by **GitHub Actions** and linked directly to **GitHub Pages**.

## Pipeline
1. **`eugenesiow/bart-paraphrase`** (Pass 1 — breaks original phrasing)
2. **`humarin/chatgpt_paraphraser_on_T5_base`** (Pass 2, or Pass 2+3 on `2x` — never re-runs BART)
3. **Offline `Helsinki-NLP/opus-mt` round-trip translation** (`EN → DE → EN` default, plus `fr`, `es`, `de,fr`, or `none`) — **zero external API quotas, runs fully on GitHub CPU**
4. **Hard invented-name blocker** — heavily penalizes fake `Mr.`/`Mrs.`/`Dr.` honorifics or invented capitalized names not in the original text.
5. **Exact sentence & run cache** — caches BART, Humarin, and OPUS-MT sentences in `.t5-cache/sentence_cache.json` + browser `SHA-256` cache + active workflow persistence across tab switches/reopens.
6. **Auto ~380-word `Chunks` view** — per-chunk Copy buttons alongside `Clean` and `Diff`.

## Transferring to another GitHub account
The web app **auto-detects `<owner>/<repo>`** from the GitHub Pages URL! Just:
1. Transfer/push the repo to the new account.
2. Enable **Settings → Pages → `main` / `(root)`**.
3. Enable **Settings → Actions → General → Read and write permissions**.
4. Paste a new fine-grained token (`Contents` + `Actions` Read & write) under **GitHub Token**.

## Live Website
https://krishna000627-pixel.github.io/groq-humanizer/
