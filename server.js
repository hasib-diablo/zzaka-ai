const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENAI_API_KEY;
const API_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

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

const SYSTEM_PROMPT = `You are DIABLO AI, a helpful, friendly, concise assistant. Reply naturally in the same language as the user (Bangla, Banglish, English, or Hindi). Keep ordinary answers short, usually 1–3 sentences. Be accurate, respectful, and safe.`;

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "DIABLO AI", provider: "OpenAI", model: MODEL, configured: Boolean(API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: "OPENAI_API_KEY is missing. Add it in Render → Environment." });
  }

  const messages = req.body && req.body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
    return res.status(400).json({ error: "Send between 1 and 12 chat messages." });
  }

  const safeMessages = [];
  for (const item of messages) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
      return res.status(400).json({ error: "Invalid message format." });
    }
    const content = item.content.trim();
    if (!content || content.length > 3000) {
      return res.status(400).json({ error: "Each message must be 1–3000 characters." });
    }
    safeMessages.push({ role: item.role, content });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...safeMessages],
        max_tokens: 180,
        temperature: 0.7,
        stream: false
      }),
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiError = data.error || {};
      const code = apiError.code || apiError.type || "UNKNOWN";
      const detail = apiError.message || "No error message returned";
      console.error("OpenAI API failure:", JSON.stringify({
        status: response.status,
        code,
        message: detail,
        requestId: response.headers.get("x-request-id")
      }));

      let message = "OpenAI API request failed. Check Render logs for details.";
      if (response.status === 401) message = "OpenAI rejected the API key (401). Check that OPENAI_API_KEY is correct and active.";
      else if (response.status === 403) message = "OpenAI access denied (403). Check project permissions and model access.";
      else if (response.status === 429 && (code === "insufficient_quota" || /quota|billing/i.test(detail))) message = "OpenAI API quota/billing limit reached. Check API billing and usage limits in your OpenAI Platform account.";
      else if (response.status === 429) message = "OpenAI rate limit reached. Wait a moment and try again.";
      else if (response.status === 404) message = "The selected OpenAI model was not found or is unavailable to this project. Check OPENAI_MODEL.";
      if (code !== "UNKNOWN") message += ` [${code}]`;
      return res.status(502).json({ error: message });
    }

    const reply = data.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      console.error("OpenAI returned no chat text:", JSON.stringify({ model: MODEL, responseKeys: Object.keys(data) }));
      return res.status(502).json({ error: "OpenAI returned an empty reply. Please try again." });
    }
    res.json({ reply: reply.trim(), model: MODEL });
  } catch (err) {
    console.error("Chat request failed:", err.name, err.message);
    res.status(502).json({
      error: err.name === "AbortError"
        ? "OpenAI did not respond within 30 seconds. Please try again."
        : "Could not connect to OpenAI. Check the service status and try again."
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`DIABLO AI running on port ${PORT} using OpenAI model ${MODEL}`));
