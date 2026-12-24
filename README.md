# Doomsday Roast Board

A static dashboard of the past week of X posts roasting *Avengers: Doomsday* and Doctor Doom's plan. It is a standalone port of the Canvas page **Doomsday Roast Board: Brainrot X Memes Dashboard**.

The page keeps the original brainrot styling, Doctor Doom background, stats, top-10 engagement chart, sorting, search, tag filters, Plan IQ slider, endless runner, Web Audio soundboard, collapsed long posts, MYT timestamps, and links to each X post. Posts that mention SpongeBob, Bikini Bottom, or Krabby Patty are dropped.

The posts in this repo are the **22 Dec 2026** snapshot. The app does not fetch live data from X. Replace the JSON file to refresh the board.

## Posts data

The snapshot lives at [`public/data/doom-meme-posts.json`](public/data/doom-meme-posts.json). The shape is documented in [`public/data/SCHEMA.md`](public/data/SCHEMA.md).

A daily refresh is a file swap: overwrite that JSON with a new snapshot of the same shape, then reload the site.

## Install

```bash
npm install
```

## Run locally

```bash
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

## Build

```bash
npm run build
npm run preview
```

`npm run build` writes a static site to `dist/`. Serve that folder with any static host.

## Layout

```
public/doom-mocking-bg-v2.jpg   Doctor Doom background
public/data/doom-meme-posts.json  22 Dec 2026 posts snapshot
public/data/SCHEMA.md             JSON shape for daily refresh
src/App.tsx                       dashboard UI
src/types.ts                      post and feed types
```
