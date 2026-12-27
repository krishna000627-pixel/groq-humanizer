# Humanize — Hybrid `BART → Humarin` Pipeline (`v9.0`)

Finalized, minimal humanizer powered by **GitHub Actions** and linked directly to **GitHub Pages**, with exact cache tracking, invented-name blocking, standalone title stripping, and automatic ~380-word chunking.

## Pipeline
- **`1x`:** `eugenesiow/bart-paraphrase` → `humarin/chatgpt_paraphraser_on_T5_base`
- **`2x` (default):** `eugenesiow/bart-paraphrase` → `humarin/chatgpt_paraphraser_on_T5_base` → `humarin/chatgpt_paraphraser_on_T5_base` *(never re-runs BART twice)*
- **Invented-name blocker:** penalizes any candidate sentence introducing capitalized proper nouns or `Mr.`/`Mrs.`/`Ms.`/`Dr.` honorifics absent from the original sentence.
- **Exact cache store:** SHA-256 browser cache + persistent GitHub Actions sentence cache + active workflow run persistence across tab switches and app reopens.
- **Chunks view:** splits long output into ~380-word chunks with individual Copy buttons alongside `Clean` and `Diff`.

## Live Website
https://krishna000627-pixel.github.io/groq-humanizer/
