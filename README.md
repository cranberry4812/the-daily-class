# The Daily Class

A calm, textbook-style static web app (and installable offline PWA) delivering **one 45–60 minute class a day for a full year** (**31 December 2026 – 30 December 2027**, Days 1–365).

## Curriculum Structure
- **Country of the Day**: Randomly shuffled across all **195 countries** (193 UN members + Vatican City and Palestine) with **zero repeats** in Days 1–195, followed by a second deeper-dive visit across Days 196–365.
- **Weekday Main Lesson Rotation** (each track advances chronologically across the year):
  - **Sun & Mon**: History
  - **Tue**: Literature
  - **Wed**: Science
  - **Thu**: Art
  - **Fri**: Music
  - **Sat**: Philosophy & Ideas
- **On This Day**: Verified historical event occurring on that exact month and day.
- **Inside Every Complete Lesson (`lessons/YYYY-MM-DD.json`)**:
  - Country overview with flag, quick facts (World Bank 2025 population + source), geography, history, culture, and key terms.
  - Structured main lesson with headings, margin notes, glossary, and D3 timeline figure.
  - Public-domain / CC photo plates from Wikimedia Commons with credits, licenses, and click-to-zoom lightbox.
  - Embedded YouTube lectures (`youtube-nocookie.com` click-to-load facade) with **"What to watch for"** prompts.
  - Interactive activities: **Flashcards**, **Drag-and-Drop Timeline**, **Interactive Map Quiz**, **10-Question Quiz with Explanations**, and a hands-on **"Try It Yourself"** exercise.
  - Personal Notebook reflection (auto-saved locally with `.md` export), Read-Aloud speech controls, Mark as Finished, streak counter, and Year Calendar.

## Current Publishing Status
- **Full-year schedule**: Complete (`data/schedule.json`, 365 days).
- **Published full lessons**: Days 1–14 (`2026-12-31` through `2027-01-13`), tracked in `data/manifest-lessons.json`.
- **Syllabus previews**: Days 15–365 display an honest preview banner, quick country facts, flag, globe, and trusted research links until each weekly update publishes them.

## Zero-Build Deployment
This site uses pure HTML, Vanilla CSS, self-hosted D3/TopoJSON (`vendor/`), and JSON data files—no bundler or build step required. Push new `lessons/YYYY-MM-DD.json` files and update `data/manifest-lessons.json` to publish automatically via Cloudflare Pages.

See [SETUP_GUIDE.md](SETUP_GUIDE.md) for step-by-step GitHub, Cloudflare Pages, Android Home screen widget, and reminder instructions.
