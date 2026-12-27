# Humanize — Groq Text Humanizer

A fast, zero-build static web app that rewrites stiff or robotic text into natural, human-sounding prose directly in your browser using the **Groq API**.

## Features

- **Bring Your Own Key (BYOK)**: Users enter their own free [Groq API key](https://console.groq.com/keys), saved in a browser cookie (`SameSite=Strict`, `Secure` on HTTPS, 30-day expiry) by default or in `localStorage`.
- **No Backend Needed**: Calls `https://api.groq.com/openai/v1/chat/completions` directly via HTTPS with real-time streaming.
- **Live Model Discovery**: Automatically fetches active chat models from your Groq account (defaults to `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, and `openai/gpt-oss-20b`).
- **Two-Pass Rewrite Pipeline**: Strips the original text down to bare plain-fact notes in Step 1 (breaking the AI sentence skeleton), then drafts fresh plain-English prose from those notes in Step 2.
- **Anti-Structure Rules & AI Tells Checker**: Explicitly forbids em-dash asides, `"not just X, but Y"` / `"more than X"` contrasts, colon + parallel `-ing` lists, cliché headings (like `## The Path Forward`), and inflated essay phrases — and flags any that remain in a local badge strip.
- **Advanced Sampling Controls**: Tune `temperature`, `frequency_penalty`, and `presence_penalty` inside *Advanced tuning & custom instructions*.
- **Tone & Strength Controls**: Natural, Casual, Professional, Academic, Concise, and Storytelling presets with Light / Balanced / Deep intensity, plus an optional **Keep markdown** toggle (off by default for clean prose).
- **History & Dark Mode**: Saves your last 15 rewrites locally with quick restore and export to `.txt`.

## Deploy to GitHub Pages

1. Push this repository to GitHub (make sure it is public on the free plan, or private on GitHub Pro/Team).
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
5. After ~1 minute, your site will be live at `https://<your-username>.github.io/<repo-name>/`.

## Local Preview

Open `index.html` directly in a browser, or run any static server:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Privacy Note

Because this app runs as a static site with no server:
- Your API key is stored only in this browser — in a path-scoped cookie (`SameSite=Strict`, `Secure` on HTTPS, 30-day expiry) by default, or in `localStorage` if you prefer (or if cookies are blocked on `file://`).
- Because JavaScript must read the key to call Groq directly from the browser, this cookie cannot be `HttpOnly`.
- Requests go directly from your browser to `api.groq.com`.
- Avoid saving your API key on shared or public computers.
