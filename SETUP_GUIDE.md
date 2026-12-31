# One-Time Setup Guide: The Daily Class

Everything in this folder is 100% static and ready to host free on **Cloudflare Pages** connected to **GitHub**.

---

## 1. Put the site on GitHub (5 minutes)
1. Sign in to GitHub (or connect the GitHub plugin in Antigravity so future weekly updates can push automatically).
2. Create a new repository called `the-daily-class` (Public or Private—Cloudflare Pages supports both!).
3. Push the contents of `/home/antigravity/the-daily-class/` to the `main` branch:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Initial commit: The Daily Class (full year schedule + Days 1-14)"
   git remote add origin https://github.com/<YOUR-USERNAME>/the-daily-class.git
   git push -u origin main
   ```

---

## 2. Host free on Cloudflare Pages (3 minutes)
1. Log in to **https://dash.cloudflare.com** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select your `the-daily-class` GitHub repository.
3. Use these exact settings:
   - **Production branch**: `main`
   - **Framework preset**: `None`
   - **Build command**: *(leave blank)*
   - **Build output directory**: `/` *(or leave blank — root folder)*
4. Click **Save and Deploy**.
5. Within ~30 seconds, Cloudflare gives you a permanent HTTPS URL like `https://the-daily-class.pages.dev`!
6. From then on, every time a new week's lessons are pushed to GitHub (`lessons/YYYY-MM-DD.json` + updated `data/manifest-lessons.json`), Cloudflare Pages republishes your site automatically.

---

## 3. Install as an App & Enable Offline Reading
1. Open your live Cloudflare Pages URL in Chrome (Android or Desktop) or Safari (iPhone/iPad).
2. Tap the **⚙** button in the top-right bar → **Install app** (or browser menu → **Add to Home screen / Install app**).
3. Tap **Save offline** in the same menu to cache all published lessons, all 195 flags, and the world map for zero-internet reading.

---

## 4. Set Up Your Daily 8:00 AM Reminder
You have three options (pick any or combine them!):
- **Calendar alert (most reliable on phones)**: Tap **⚙ → Download .ics** (or import `downloads/daily-class-reminder.ics` directly into Google Calendar, Apple Calendar, or Android Calendar) for a recurring 8:00 AM notification across all 365 days.
- **In-browser notification**: Open **⚙**, choose your time (`08:00` default), and click **Enable**.
- **Antigravity scheduled reminder**: Already configured for **8:00 AM Pacific daily**!

---

## 5. Install the Native Android Home Screen Widget
The pre-built, signed widget APK is ready at `downloads/daily-class-widget.apk` (also downloadable right from **⚙ → Download APK** once hosted!).

1. Download `daily-class-widget.apk` to your Android phone.
2. Open the file and allow **"Install unknown apps"** when Android prompts (standard for sideloaded personal APKs).
3. Open **The Daily Class** app once, paste your live Cloudflare Pages URL (e.g. `https://the-daily-class.pages.dev`), and tap **Save & Refresh Widget**.
4. Long-press an empty spot on your Android Home screen → **Widgets** → **The Daily Class** → drag onto your screen.
5. It displays **Day N of 365**, **Subject**, **Date**, **Country of the Day**, and **Topic** completely offline using the bundled schedule—and tapping it jumps straight to that day's lesson (`#day-YYYY-MM-DD`)!

*(If you ever modify the Android source in `android-widget/`, rebuild with Android SDK 35 + `aapt2` / `javac` / `d8` / `zipalign` / `apksigner`.)*
