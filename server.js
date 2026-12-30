const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ZAKA_API_KEY;
const API_URL = "https://zaka.la/v1/chat/completions";
const MODEL = "zaka-standard";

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

const SYSTEM_PROMPT = `You are DIABLO AI, a friendly short-reply assistant.
Your job is to write concise, natural, human-like chat replies.
Rules:
- Reply in the same language as the user's message, including Bangla, English, Hindi or Banglish.
- Keep replies short: usually one sentence, maximum two.
- Sound casual, warm and natural, not robotic.
- Do not add explanations, headings, disclaimers or quotation marks unless asked.
- If the user provides a message to reply to, write a suitable response they can send.
- If context is provided, use it to keep the conversation coherent.
- Never claim to be a human.`;

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "DIABLO AI", model: MODEL, configured: Boolean(API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  if (!API_KEY) return res.status(503).json({ error: "The server owner has not configured the Zaka API key yet." });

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
        max_tokens: 120,
        temperature: 0.7,
        stream: false
      }),
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Zaka API error:", response.status);
      return res.status(502).json({ error: "DIABLO AI could not get a reply. Check the API key, model access and Zaka quota." });
    }
    const reply = data.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return res.status(502).json({ error: "The AI returned an empty response. Please try again." });
    }
    res.json({ reply: reply.trim(), model: MODEL });
  } catch (err) {
    console.error("Chat request failed:", err.name);
    res.status(502).json({
      error: err.name === "AbortError" ? "The AI request timed out. Please try again." : "Could not connect to the AI service. Please try again."
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`DIABLO AI running on port ${PORT}`));
