# Reader

Turns PDF novels into clean, comfortable pages and reads them aloud. Everything happens on your device: no account, no server, and no book ever leaves it.

- App: https://ksoleeu52-gif.github.io/reader/
- Voice test: https://ksoleeu52-gif.github.io/reader/voice-test.html

## Install on Android
Open the app link in Chrome, tap the menu, then **Add to Home screen** and **Install**. It opens full screen and works offline.

## Work on it
```
npm install
npm run dev        # development server
npm run build      # type-check and build into dist/
npm test           # unit tests
```
`npm run deploy` builds and publishes `dist/` to the `gh-pages` branch.

Checks that drive the built app in Chrome at Galaxy S25 Plus size (run `npm run build` first):
```
node scripts/make-samples.mjs            # makes sample novels from public-domain books
node scripts/score-reflow.mjs            # compares the cleaned-up text with the original
node scripts/check-reading.mjs           # every character appears once, nothing is cut off
node scripts/check-features.mjs gestures # or: extras, library
node scripts/check-listen.mjs wasm       # or: basic, broken-gpu
node scripts/check-laptop.mjs
node scripts/check-live.mjs app         # or: voice (checks the published site)
```

## How it fits together
- `src/import` reads a PDF with pdf.js and rebuilds paragraphs, headings and scene breaks (`reflow.ts`).
- `src/reader` splits text into pages by measuring it (`layout.ts`) and turns them (`PageTurner.tsx`, `curl.ts`).
- `src/speech` holds the `VoiceProvider` interface, its Natural (Kokoro) and Basic (Web Speech) versions, and the player.
- `src/lib` holds storage, settings and the dictionary. `sw/sw.js` makes the app work offline.

`DECISIONS.md` records the choices made along the way.

## Credits
Kokoro-82M voice model and kokoro-js (Apache 2.0), which use the espeak-ng phonemizer (GPL 3.0). pdf.js (Apache 2.0). WordNet 3.1 (Princeton University). Literata, Source Serif 4 and Atkinson Hyperlegible (SIL Open Font License). Sample books are public-domain texts from Project Gutenberg.
