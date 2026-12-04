# ClipFit Local

Zero-upload, in-browser video compressor that fits clips under a target size (default **10 MB for Discord**).

- **Main engine:** mp4box (demux) → WebCodecs `VideoDecoder`/`AudioDecoder` → resize / FPS limit → `VideoEncoder` (H.264) + `AudioEncoder` (AAC) → mp4-muxer (`fastStart: 'in-memory'`), all inside a Web Worker.
- **Fallback:** single-thread ffmpeg.wasm (no SharedArrayBuffer → **no COOP/COEP headers needed**). Used for WebM/MKV, browsers without WebCodecs, or when the WebCodecs path fails.
- **Size guard:** `limit = targetMB × 1,000,000 × 0.95`, `total = limit × 8 × 0.94 / duration`, `video = total − audio`. After encoding, the real size is checked; if it overshoots, it re-encodes with less bitrate (and a lower resolution/FPS if the encoder can't comply), up to 5 passes.

## Scripts

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # -> dist/
npm run preview
```

## Pages & languages

| URL | Entry HTML | Language |
|---|---|---|
| `/` | `index.html` | English (x-default) |
| `/ja/` | `ja/index.html` | Japanese |

Both entries load the same app; the language comes from the URL path (`src/i18n.tsx`). The EN/JA switch is a real link, handled in-app with `history.pushState`, so a loaded video survives the switch. Each HTML file has its own title, description, OGP, JSON-LD and `hreflang` links.

The production origin `https://clipfit-local.pages.dev` is hard-coded in `index.html`, `ja/index.html`, `public/robots.txt`, `public/sitemap.xml` and `SITE_URL` in `src/i18n.tsx`. Update all of them if you use a custom domain.

## Deploy (Cloudflare Pages)

Connect the GitHub repo in Cloudflare Pages:

- Framework preset: **None** (or Vite)
- Build command: `npm run build`
- Build output directory: `dist`
- Node version: taken from `.node-version` (22)

`public/_headers` sets caching only. COOP/COEP are deliberately absent. `public/404.html` makes unknown paths return a real 404.

## Licenses

Bundled code: React (MIT), mp4box.js (BSD-3-Clause), mp4-muxer (MIT), @ffmpeg/ffmpeg & @ffmpeg/util (MIT), Tailwind CSS (MIT).

**Note:** `@ffmpeg/core` (the WASM binary, includes x264) is **GPL-2.0-or-later**. It is *not* bundled. The fallback engine fetches it at runtime from jsDelivr (`src/engine/wasm/ffmpegEngine.ts`). That also keeps every deployed file under Cloudflare Pages' 25 MiB limit.
