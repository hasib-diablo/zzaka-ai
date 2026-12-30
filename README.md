# DIABLO AI

A responsive short-reply chat website powered by the OpenAI API.

## Features
- Short, natural replies in Bangla, English, Hindi and Banglish
- Chat context for follow-up messages
- Mobile-friendly dark DIABLO interface
- API key stays on the server (never sent to the browser)
- Basic request rate limiting, input validation and 30-second upstream timeout
- Render deployment configuration included

## Requirements
- Node.js 18 or newer
- An active OpenAI API key and API billing/quota for the selected model

## Run locally
1. Install packages: `npm install`
2. Set `OPENAI_API_KEY` to your OpenAI API key.
3. Optional: set `OPENAI_MODEL` (defaults to `gpt-4.1-mini`).
4. Start: `npm start`
5. Open `http://localhost:3000`.

Never commit `.env` or paste your API key into frontend files.

## Deploy on Render
1. Open your Render Web Service connected to this repository.
2. Go to **Environment**.
3. Add `OPENAI_API_KEY` with your own OpenAI API key. Do not add it to GitHub.
4. Optional: add `OPENAI_MODEL` = `gpt-4.1-mini`.
5. Remove the old `ZAKA_API_KEY` variable so there is no confusion.
6. Save changes and deploy the latest commit.

## API
- `GET /api/health` — health and configuration status (does not reveal the key)
- `POST /api/chat` — accepts `{ "messages": [{"role":"user","content":"Hello"}] }`

## Notes
- The server sends requests to `https://api.openai.com/v1/chat/completions`.
- The browser never receives the API key.
- ChatGPT subscriptions and API billing are separate. API calls are billed to the organization/project that owns the key; check API billing and available credits in the OpenAI Platform dashboard.
