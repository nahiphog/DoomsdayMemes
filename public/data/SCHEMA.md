# doom-meme-posts.json

Replace `public/data/doom-meme-posts.json` with a new snapshot of the same shape. The dashboard loads this file at runtime, so a static host can swap the JSON without changing app code. Rebuild only if you also change the app.

This file is the 22 Dec 2026 snapshot extracted from the original Canvas page (`doomMemePosts`). Do not invent posts or metrics.

## Shape

```ts
{
  updatedAt: string;      // ISO-8601 timestamp of the snapshot
  windowStart: string;    // ISO-8601 start of the collected window
  windowEnd: string;      // ISO-8601 end of the collected window
  posts: {
    id: string;           // X post id
    name: string;         // display name
    username: string;     // handle without @
    text: string;         // full post text
    createdAt: string;    // ISO-8601 post time (UTC)
    createdAtMyt: string; // display timestamp, e.g. "19 Dec 2026, 5:15 PM MYT"
    likes: number;
    reposts: number;
    replies: number;
    quotes: number;
    views: number;
    engagement: number;   // likes + reposts + replies + quotes
    url: string;          // https://x.com/<username>/status/<id>
    tags: string[];       // e.g. "Roast", "Plot Holes", "Doom's Plan"
  }[];
}
```

## Daily refresh

1. Collect the latest week's posts in this exact shape.
2. Overwrite `public/data/doom-meme-posts.json`.
3. Keep `engagement` equal to `likes + reposts + replies + quotes`.
4. Keep `createdAtMyt` in Malaysia Time (`UTC+8`).
5. Reload the site. The app reads the JSON on each page load.

The dashboard drops any post whose text, name, username, or tags mention SpongeBob, Bikini Bottom, or Krabby Patty.
