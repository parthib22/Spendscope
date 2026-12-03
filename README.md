# SpendScope

AI-powered expense analytics for Android. Rust core + Tauri 2 shell + minimal hand-built UI (Instrument Serif + Inter) + Gemini.

Drop in a CSV (`amount, comment, commit_time`) and get:

- **Overview** — animated total, fixed-vs-flexible split, category breakdown (rent toggle), scrubbable daily/cumulative chart, top merchants, biggest buys
- **Story mode** — a swipeable "Wrapped"-style replay of your month
- **Insights (Gemini)** — headline, spender persona, habits score, 6–8 insights, savings ideas, suggested budget, forecast, 30-day challenge. Gemini also categorises merchants the rules couldn't.
- **Patterns** — 24-hour spending clock, week × hour heatmap, weekday and week-over-week bars, measured habits (small purchases, late-night spend, quick-commerce share)
- **Ask** — chat with your data ("Where can I cut ₹2,000?")

## Build the APK

**Option A — no local Android setup: GitHub Actions.** Push this folder to a GitHub repo, open *Actions → Build Android APK → Run workflow*, download the `SpendScope-apk` artifact, and install it on your phone (allow "install unknown apps").

**Option A2 — Windows, one double-click.** Keep `build.bat` in this project folder and run it. It installs JDK, Android SDK/NDK, Rust and the Tauri CLI into `C:\SpendScope-build` (needs Visual Studio C++ Build Tools) and writes `SpendScope.apk` next to it.

**Option B — locally.** Install Rust, JDK 17, Android Studio (SDK + NDK 27.2.12479018), then:

```bash
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.2.12479018
./scripts/build_apk.sh            # debug-signed APK, installs directly
```

The APK lands in `src-tauri/gen/android/app/build/outputs/apk/`. `RELEASE=1` produces an unsigned release APK; sign it with `apksigner` and your own keystore before installing.

**Run on a connected phone / emulator:** `cargo tauri android dev`

## First run

Open Settings (⚙︎) and paste a Gemini API key (free at <https://aistudio.google.com/apikey>). The default is `gemini-flash-latest` (Google's alias for the newest Flash). In Settings you can choose **Auto**, load the models your key can use, or type any model id. If a model is retired the app asks Google which models are available, switches to the best one and remembers it, so a model deprecation no longer breaks the app. The key is stored only in the app's local storage and sent only to `generativelanguage.googleapis.com`.

## Privacy

CSV parsing and every chart number are computed on-device in Rust. When you ask for insights or chat, a compact text summary plus the transaction list (date, time, amount, merchant) goes to Gemini. Nothing else leaves the device.

## CSV format

Header names are matched flexibly (`amount|amt|price…`, `comment|note|description…`, `commit_time|time|date|timestamp…`). Dates accepted: `M/D/YY, h:mm AM`, `M/D/YYYY, h:mm AM`, `YYYY-MM-DD HH:MM[:SS]`, `YYYY-MM-DDTHH:MM:SS`, `DD-MM-YYYY HH:MM`. Rows that can't be read are skipped and reported, not fatal.

## Layout

```
src-tauri/src/analytics.rs   CSV parsing, merchant rules, every aggregate (+ unit tests)
src-tauri/src/gemini.rs      Gemini REST client, JSON-schema output, chat
src-tauri/src/lib.rs         Tauri commands: analyze_csv, generate_insights, ask_question
ui/                          index.html, style.css, app.js (no build step, no CDN)
ui/sample.csv                your November file, for the "Try with sample data" button
ui/demo.json, preview-insights.json   browser-preview fixtures only (not used inside the APK flow)
```

## Customising

- Add merchants/categories: edit `RULES` in `analytics.rs` and `CAT` in `ui/app.js`.
- Add a fixed-cost category (e.g. EMI): append to `FIXED_CATEGORIES`.
- Change the AI's tone or outputs: the prompt and JSON schema are in `gemini.rs`.

## Previewing the UI in a desktop browser

```bash
cd ui && python3 -m http.server 8000      # open http://localhost:8000/?mock
```

Preview mode serves bundled data and canned insights (flagged by a banner). Inside the real app, all data comes from Rust and Gemini.

## Fonts

Headings use Instrument Serif; body text uses the system San Francisco font on Apple devices and bundled Inter elsewhere (SF can't be redistributed in an Android APK). Both bundled fonts are SIL OFL; licences are in `ui/fonts/`.
