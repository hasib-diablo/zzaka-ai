const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const archiver = require("archiver");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const API_BASE = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}`;

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/chat", rateLimit({ windowMs: 60000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }));
app.use("/api/build", rateLimit({ windowMs: 60000, limit: 4, standardHeaders: "draft-7", legacyHeaders: false }));

const SYSTEM_PROMPT = "You are DIABLO AI, a helpful, friendly, concise assistant. Reply naturally in the same language as the user (Bangla, Banglish, English, or Hindi). Keep ordinary answers short, usually 1–3 sentences. Be accurate, respectful, and safe.";

function getText(data) {
  return data.candidates?.[0]?.content?.parts?.map(p => typeof p.text === "string" ? p.text : "").join("").trim() || "";
}
async function askGemini(contents, systemInstruction, maxOutputTokens, timeoutMs = 60000) {
  if (!API_KEY) throw Object.assign(new Error("GEMINI_API_KEY is missing. Add it in Render → Environment."), { status: 503 });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systemInstruction }] }, contents, generationConfig: { maxOutputTokens, temperature: 0.55 } }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = response.status;
      const apiStatus = data.error?.status || status;
      let message = "Gemini request failed. Please try again.";
      if (status === 400) message = "Gemini rejected the request. Check the model and request format.";
      else if (status === 401) message = "Gemini API key is invalid.";
      else if (status === 403) message = "Gemini access denied. Check API key restrictions and model access.";
      else if (status === 404) message = `Gemini model not found: ${MODEL}. Check GEMINI_MODEL in Render.`;
      else if (status === 429) message = "Gemini quota or rate limit reached. Try again later.";
      else if (status === 503) message = "Gemini is temporarily overloaded. Please try again shortly.";
      throw Object.assign(new Error(`${message} [${apiStatus}]`), { status: 502 });
    }
    const text = getText(data);
    if (!text) throw Object.assign(new Error("Gemini returned an empty response. Please try again."), { status: 502 });
    return text;
  } catch (err) {
    if (err.name === "AbortError") throw Object.assign(new Error("Gemini took too long to respond. Please try again."), { status: 504 });
    throw err;
  } finally { clearTimeout(timer); }
}

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "DIABLO AI", provider: "Google Gemini", model: MODEL, configured: Boolean(API_KEY) }));

app.post("/api/chat", async (req, res) => {
  const messages = req.body?.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12) return res.status(400).json({ error: "Send between 1 and 12 chat messages." });
  const contents = [];
  for (const item of messages) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") return res.status(400).json({ error: "Invalid message format." });
    const content = item.content.trim();
    if (!content || content.length > 3000) return res.status(400).json({ error: "Each message must be 1–3000 characters." });
    const role = item.role === "assistant" ? "model" : "user";
    const last = contents.at(-1);
    if (last?.role === role) last.parts[0].text += "\n" + content;
    else contents.push({ role, parts: [{ text: content }] });
  }
  while (contents.length && contents[0].role !== "user") contents.shift();
  if (!contents.length) return res.status(400).json({ error: "A user message is required." });
  try {
    const reply = await askGemini(contents, SYSTEM_PROMPT, 300, 45000);
    res.json({ reply, model: MODEL });
  } catch (err) {
    console.error("Chat request:", err.message);
    res.status(err.status || 502).json({ error: err.message });
  }
});

app.post("/api/build", async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const type = typeof req.body?.type === "string" ? req.body.type : "website";
  const allowed = ["website", "webapp", "android", "python", "node"];
  if (!allowed.includes(type)) return res.status(400).json({ error: "Unsupported project type." });
  if (prompt.length < 8 || prompt.length > 5000) return res.status(400).json({ error: "Describe your project in 8–5000 characters." });

  const buildPrompt = `Create a complete, runnable ${type} project for this request: ${prompt}
Return ONLY valid JSON with this exact shape: {"projectName":"short-name","files":[{"path":"relative/file/path","content":"complete file content"}]}.
Include all essential source/configuration/documentation files. Do not include binary files, APK binaries, node_modules, build outputs, secrets, or placeholder-only files. For Android, generate a complete Android Studio Gradle project with Gradle build files, manifest, source code and a README explaining how to build the APK. Use safe relative file paths. Keep the project focused and functional.`;
  try {
    const raw = await askGemini([{ role: "user", parts: [{ text: buildPrompt }] }], "You are DIABLO AI Builder, an expert software engineer. Output only the requested JSON. Escape all JSON string characters correctly.", 8192, 90000);
    let parsed;
    try {
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      parsed = JSON.parse(cleaned);
    } catch { throw Object.assign(new Error("Builder returned invalid project data. Try a shorter or simpler project request."), { status: 502 }); }
    if (!parsed || !Array.isArray(parsed.files) || parsed.files.length < 1 || parsed.files.length > 35) throw Object.assign(new Error("Project file output was empty or too large. Try a smaller project."), { status: 502 });
    const files = [];
    let total = 0;
    for (const file of parsed.files) {
      if (!file || typeof file.path !== "string" || typeof file.content !== "string") continue;
      const name = file.path.replace(/\\/g, "/");
      if (!name || name.startsWith("/") || name.includes("\0") || name.split("/").some(part => part === ".." || part === "")) continue;
      total += Buffer.byteLength(file.content, "utf8");
      if (total > 1_500_000) throw Object.assign(new Error("Generated project is too large. Ask for a smaller project."), { status: 413 });
      files.push({ path: name, content: file.content });
    }
    if (!files.length) throw Object.assign(new Error("No safe project files were generated. Please try again."), { status: 502 });
    const projectName = String(parsed.projectName || "diablo-project").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 48) || "diablo-project";
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${projectName}.zip"`);
    const archive = archiver("zip", { zlib: { level: 6 } });
    archive.on("error", err => { console.error("ZIP error:", err.message); if (!res.headersSent) res.status(500).end("Could not package project."); else res.destroy(err); });
    archive.pipe(res);
    for (const file of files) archive.append(file.content, { name: `${projectName}/${file.path}` });
    await archive.finalize();
  } catch (err) {
    console.error("Builder request:", err.message);
    if (!res.headersSent) res.status(err.status || 502).json({ error: err.message });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`DIABLO AI running on port ${PORT} using Gemini model ${MODEL}`));
