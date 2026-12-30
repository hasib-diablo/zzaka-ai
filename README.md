# DIABLO AI

A responsive short-reply chat website powered by Zaka's OpenAI-compatible Chat Completions API and the `zaka-standard` model.

## Features
- Short, natural replies in Bangla, English, Hindi and Banglish
- Chat context for follow-up messages
- Mobile-friendly dark DIABLO interface
- API key stays on the server (never sent to the browser)
- Basic request rate limiting, input validation and 30-second upstream timeout
- Render deployment configuration included

## Requirements
- Node.js 18 or newer
- A Zaka API key with access/quota for `zaka-standard`

## Run locally
1. Install packages: `npm install`
2. Set the environment variable `ZAKA_API_KEY` to your newly generated Zaka key.
3. Start: `npm start`
4. Open `http://localhost:3000`.

Do not commit `.env` or paste your API key into frontend files.

## Deploy on Render
1. Push this repository to GitHub (already done).
2. In Render, create **New + → Web Service** and connect this repository.
3. Runtime: **Node**; Build command: `npm install`; Start command: `npm start`.
4. Add environment variable `ZAKA_API_KEY` with your newly generated Zaka API key.
5. Deploy. Your site will be available at the Render URL.

You can also use the included `render.yaml` Blueprint. Add `ZAKA_API_KEY` in the Render dashboard when prompted.

## API
- `GET /api/health` — health and configuration status (does not reveal the key)
- `POST /api/chat` — accepts `{ "messages": [{"role":"user","content":"Hello"}] }`

## Notes
- The server sends requests to `https://zaka.la/v1/chat/completions` with model `zaka-standard`.
- The browser does not call Zaka directly, so the API key is not exposed in page source or browser request headers.
- The in-memory rate limit resets when the service restarts and is not a complete abuse-prevention system. For a public multi-user launch, consider persistent rate limiting, authentication, usage limits and monitoring.
- Zaka usage may incur charges according to your account's plan and quota.
