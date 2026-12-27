# Humanize — Gemini & Keyless Text Humanizer

A zero-build static web app hosted on GitHub Pages that rephrases and round-trip translates text directly in your browser using either **Keyless mode** (no API key needed) or your own free **Gemini API key**.

## Modes

- **Keyless (No API Key)** — works out of the box with:
  - Client-side phrase & structure rephraser (strips AI clichés, markdown headings, em-dashes, contrast templates, and optionally adds natural contractions).
  - Real keyless **round-trip translation** via [MyMemory](https://mymemory.translated.net/) (`EN → DE → EN`, `EN → FR → EN`, `EN → ES → EN`, `EN → JA → EN`, or double-hop `DE → FR` / `JA → DE`).
  - One-click **G-Translate** button to send your draft straight into Google Translate.
- **Gemini API** — bring your own free key from [Google AI Studio](https://aistudio.google.com/apikey):
  - Auto-loads active Gemini models from your account.
  - 6-step pipeline with sentence-by-sentence rewriting, clause merging/reshaping, optional MyMemory round-trip translation on top, meaning check, and local AI tells scanner.
  - API key stored in a path-scoped browser cookie (`SameSite=Strict`, `Secure` on HTTPS, 30-day expiry) by default, with a toggle/fallback to `localStorage`.

## Features

- Editable output box (click any sentence to tweak before copying)
- Word-by-word Diff view, Copy, Save `.txt`, and local History (last 15 runs)
- Light/dark theme & mobile-friendly layout
- Local AI tells checker (em-dashes, contrast frames, colon lists, cliché headings, buzzwords, uniform rhythm)

## Privacy Note

This site is purely static with no backend server:
- In **Keyless mode**, text goes only to MyMemory when round-trip translation is enabled.
- In **Gemini mode**, your API key stays in this browser (client-readable cookie or `localStorage`) and is sent only to `generativelanguage.googleapis.com`.
- Avoid saving API keys on shared or public devices.
