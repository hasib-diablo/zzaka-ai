const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
// Render runs behind a reverse proxy; trust the single proxy hop for client IP detection.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
const apiUrlFor = model => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/chat", rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a minute and try again." }
}));

const SYSTEM_PROMPT = "You are DIABLO AI, a helpful, friendly, concise assistant. Reply naturally in the same language as the user (Bangla, Banglish, English, or Hindi). Keep ordinary answers short, usually 1–3 sentences. Be accurate, respectful, and safe.";

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "DIABLO AI", provider: "Google Gemini", model: MODEL, configured: Boolean(API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: "GEMINI_API_KEY is missing. Add it in Render → Environment." });
  }

  const messages = req.body && req.body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
    return res.status(400).json({ error: "Send between 1 and 12 chat messages." });
  }

  const contents = [];
  for (const item of messages) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
      return res.status(400).json({ error: "Invalid message format." });
    }
    const content = item.content.trim();
    if (!content || content.length > 3000) {
      return res.status(400).json({ error: "Each message must be 1–3000 characters." });
    }
    const role = item.role === "assistant" ? "model" : "user";
    // Gemini expects alternating user/model turns. Merge consecutive messages with the same role.
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += "\n" + content;
    else contents.push({ role, parts: [{ text: content }] });
  }

  while (contents.length && contents[0].role !== "user") contents.shift();
  if (!contents.length) return res.status(400).json({ error: "A user message is required." });

  const requestBody = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    generationConfig: { maxOutputTokens: 180, temperature: 0.7 }
  };

  async function requestModel(model) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(apiUrlFor(model), {
        method: "POST",
        headers: {
          "x-goog-api-key": API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      return { response, data, model };
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    let result;
    try {
      result = await requestModel(MODEL);
      if (result.response.status === 503) {
        console.warn(`Gemini model ${MODEL} is overloaded (503); retrying once after a short delay.`);
        await new Promise(resolve => setTimeout(resolve, 1200));
        result = await requestModel(MODEL);
      }
    } catch (err) {
      if (err.name !== "AbortError") throw err;
      console.warn(`Gemini model ${MODEL} timed out; trying fallback model ${FALLBACK_MODEL}.`);
      result = { response: { ok: false, status: 504 }, data: { error: { message: "Primary model timed out" } }, model: MODEL, timedOut: true };
    }

    if (result.response.status === 503 || result.timedOut) {
      console.warn(`Switching from ${MODEL} to fallback model ${FALLBACK_MODEL}.`);
      try {
        result = await requestModel(FALLBACK_MODEL);
      } catch (err) {
        if (err.name === "AbortError") {
          return res.status(504).json({ error: "Gemini models are taking too long to respond. Please try again shortly." });
        }
        throw err;
      }
    }

    const { response, data } = result;
    const activeModel = result.model;
    if (!response.ok) {
      const apiError = data.error || {};
      const detail = apiError.message || "No error message returned";
      const status = response.status;
      console.error("Gemini API failure:", JSON.stringify({
        status, statusText: apiError.status, message: detail,
        model: activeModel, requestId: response.headers?.get?.("x-goog-request-id")
      }));

      let message = "Gemini API request failed. Check Render logs for details.";
      if (status === 400) message = "Gemini rejected the request (400). Check the model and request format.";
      else if (status === 401) message = "Gemini rejected the API key (401). Check that GEMINI_API_KEY is correct and active.";
      else if (status === 403) message = "Gemini access denied (403). Check AI Studio project eligibility, Gemini API key restrictions and model access.";
      else if (status === 404) message = `Gemini model not found (404): ${activeModel}. Check the model name in Render.`;
      else if (status === 429) message = "Gemini rate limit or quota reached (429). Check your AI Studio usage limits and try again later.";
      else if (status === 503) message = "Gemini is temporarily overloaded (503), including the fallback model. Please try again shortly.";
      return res.status(502).json({ error: `${message} [${apiError.status || status}]` });
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map(part => typeof part.text === "string" ? part.text : "")
      .join("").trim();
    if (!reply) {
      console.error("Gemini returned no text:", JSON.stringify({ model: activeModel, promptFeedback: data.promptFeedback }));
      return res.status(502).json({ error: "Gemini returned an empty reply. Please try again." });
    }
    res.json({ reply, model: activeModel });
  } catch (err) {
    console.error("Gemini request failed:", err.name, err.message);
    res.status(502).json({
      error: err.name === "AbortError"
        ? "Gemini did not respond within 30 seconds. Please try again."
        : "Could not connect to Gemini. Check the service status and try again."
    });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`DIABLO AI running on port ${PORT} using Gemini model ${MODEL}`));
