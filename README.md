# VAD — Voice Activity Detection

Browser-only voice activity detection with classic DSP: short-time energy + zero-crossing rate, 10th-percentile noise floor, threshold, median smoothing. No server, no external APIs.

Next.js 15 (App Router) · TypeScript · Tailwind · Web Audio / MediaRecorder · Recharts · Lucide.

## Run

```bash
npm install
npm run dev          # http://localhost:3000
```

Microphone needs a secure context: `localhost` or HTTPS. Allow the permission prompt, then use **Record Audio** (Dashboard) or **Start Listening** (Live). Audio never leaves the browser.

## Check

```bash
npm test             # algorithm tests on synthetic speech + noise
npm run typecheck
npm run build
```

## Deploy

Push to GitHub → Vercel → *Add New Project* → import the repo → Deploy (defaults work; no env vars).

## Layout

`src/lib/vad.ts` DSP core (offline + streaming) · `vad.worker.ts` off-thread analysis · `public/vad-worklet.js` live capture (ScriptProcessor fallback).
