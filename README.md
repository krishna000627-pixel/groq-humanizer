# Humanize — T5-base GitHub Actions + Web App

This repo now gives you **two** free, zero-CC ways to humanize text:

## 1. Real Python `T5-base` Batch Humanizer (GitHub Actions — Recommended)

Runs the dedicated paraphrase model **`humarin/chatgpt_paraphraser_on_T5_base`** (or **`Vamsi/T5_Paraphrase_Paws`**) line-by-line in the cloud on GitHub Actions — **\$0, no credit card, no phone RAM/storage**.

### How to use from your phone or PC
1. Open the **`input/`** folder on GitHub (or edit [`input/sample.txt`](input/sample.txt) / add `input/draft.txt`).
2. Paste your text and **Commit** directly to `main`.
3. Open the **Actions** tab → **Humanize with T5-base** (runs automatically in ~1–2 minutes; model is cached after the first run).
4. Copy the finished text straight from the **Run Summary** or from **`output/<filename>.humanized.txt`**.

You can also click **Actions → Humanize with T5-base → Run workflow** manually to pick:
- **`model`:** `humarin/chatgpt_paraphraser_on_T5_base` or `Vamsi/T5_Paraphrase_Paws`
- **`strength`:** `light`, `balanced`, or `deep`
- **`translate_hops`:** optional MyMemory round-trip translation (`none`, `de`, `fr`, `es`, `ja`, `de,fr`)
- **`strip_headings`:** remove markdown headings like `## The Path Forward`

## 2. Live Web App Linked to T5-base (GitHub Pages)

Live at [krishna000627-pixel.github.io/groq-humanizer](https://krishna000627-pixel.github.io/groq-humanizer/):
- **T5-base (GH Action) mode** — paste a fine-grained GitHub token (`Contents: Read & write` + `Actions: Read & write` on this repo only) in **Keys & Setup**. The site uploads your text to `input/web-job.txt`, triggers `humanize.yml`, shows live progress, and loads `output/web-job.humanized.txt` straight back into the editor (~35–60s).
- **Keyless mode** — local rule-based rephrase + free MyMemory round-trip translation + **G-Translate** button.
- **Gemini API mode** — bring your own free key from [Google AI Studio](https://aistudio.google.com/apikey) (stored in a path-scoped browser cookie or `localStorage`).

## Privacy Note

- GitHub Actions runs on GitHub's servers. If you want your drafts private, make the repo private (note: GitHub Pages on a free plan requires a public repo).
- In the web app, your Gemini API key stays strictly in this browser and is sent only to `generativelanguage.googleapis.com`.
