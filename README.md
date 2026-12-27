# Humanize — Groq Text Humanizer

A fast, zero-build static web app that rewrites stiff or robotic text into natural, human-sounding prose directly in your browser using the **Groq API**.

## Features

- **Bring Your Own Key (BYOK)**: Users enter their own free [Groq API key](https://console.groq.com/keys), saved in a browser cookie (`SameSite=Strict`, `Secure` on HTTPS, 30-day expiry) by default or in `localStorage`.
- **No Backend Needed**: Calls `https://api.groq.com/openai/v1/chat/completions` directly via HTTPS with real-time streaming.
- **Live Model Discovery**: Automatically fetches active chat models from your Groq account (defaults to `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, and `openai/gpt-oss-20b`).
- **6-Step Sentence Pipeline**: Live checklist UI that reads/splits paragraphs, rewrites sentence by sentence in plain literal English, merges & reshapes clauses, checks preserved numbers/facts, scans for AI patterns, and polishes the final editable text.
- **Anti-Drama Literal Prompting**: Uses plain, everyday phrasing instead of poetic metaphors or slick essay clichés, with an editable output box so you can tweak any sentence before copying.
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
