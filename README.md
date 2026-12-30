# DIABLO AI

A responsive short-reply chat website powered by the Google Gemini API.

## Features
- Short, natural replies in Bangla, English, Hindi and Banglish
- Chat context for follow-up messages
- Mobile-friendly dark DIABLO interface
- API key stays on the server (never sent to the browser)
- Basic request rate limiting, input validation and 30-second upstream timeout
- Render deployment configuration included

## Requirements
- Node.js 18 or newer
- A Google AI Studio Gemini API key and access to the selected model

## Run locally
1. Install packages: `npm install`
2. Set `GEMINI_API_KEY` to your Google AI Studio API key.
3. Optional: set `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`).
4. Start: `npm start`
5. Open `http://localhost:3000`.

Never commit `.env` or paste your API key into frontend files.

## Deploy on Render
1. Open your Render Web Service connected to this repository.
2. Go to **Environment**.
3. Add `GEMINI_API_KEY` with your key from Google AI Studio. Do not add it to GitHub.
4. Set `GEMINI_MODEL` = `gemini-3.5-flash-lite` (or another model enabled for your project).
5. Remove the old `OPENAI_API_KEY`, `OPENAI_MODEL`, and `ZAKA_API_KEY` variables.
6. Save changes and deploy the latest commit.

## API
- `GET /api/health` — health and configuration status (does not reveal the key)
- `POST /api/chat` — accepts `{ "messages": [{"role":"user","content":"Hello"}] }`

## Notes
- The server sends requests to Google's `generateContent` endpoint using the `x-goog-api-key` header.
- The browser never receives the API key.
- Gemini API free-tier availability, model access and rate limits depend on the Google AI Studio project. Check the AI Studio rate limits and billing pages for your project.
