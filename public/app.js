const form = document.getElementById("chatForm");
const input = document.getElementById("prompt");
const messagesEl = document.getElementById("messages");
const sendBtn = document.getElementById("sendBtn");
const clearBtn = document.getElementById("clearBtn");
const chatPanel = document.getElementById("chatPanel");
const builderPanel = document.getElementById("builderPanel");
let history = [];

function addMessage(role, content, extraClass = "") {
  const wrap = document.createElement("div");
  wrap.className = `message ${role} ${extraClass}`.trim();
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content;
  wrap.appendChild(bubble);
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return wrap;
}
function fitInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 110) + "px";
}
input.addEventListener("input", fitInput);

async function sendMessage(text) {
  const clean = text.trim();
  if (!clean || sendBtn.disabled) return;
  addMessage("user", clean);
  history.push({ role: "user", content: clean });
  input.value = "";
  fitInput();
  sendBtn.disabled = true;
  const loading = addMessage("assistant", "DIABLO is thinking…", "loading");
  loading.querySelector(".bubble").classList.add("typing");
  try {
    const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history.slice(-10) }) });
    const data = await response.json();
    loading.remove();
    if (!response.ok) throw new Error(data.error || "Something went wrong.");
    addMessage("assistant", data.reply);
    history.push({ role: "assistant", content: data.reply });
    history = history.slice(-10);
  } catch (error) {
    loading.remove();
    addMessage("assistant", `Sorry! ${error.message}`);
    history.pop();
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
}
form.addEventListener("submit", event => { event.preventDefault(); sendMessage(input.value); });
document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click", () => sendMessage(button.dataset.prompt)));
clearBtn.addEventListener("click", () => {
  history = [];
  messagesEl.replaceChildren();
  addMessage("assistant", "New chat started. What can I help you with? ✦");
});
document.querySelectorAll(".mode-tab").forEach(button => {
  button.addEventListener("click", () => {
    const build = button.dataset.mode === "build";
    document.querySelectorAll(".mode-tab").forEach(tab => tab.classList.toggle("active", tab === button));
    chatPanel.hidden = build;
    builderPanel.hidden = !build;
  });
});

const buildForm = document.getElementById("buildForm");
const buildBtn = document.getElementById("buildBtn");
const buildStatus = document.getElementById("buildStatus");
buildForm.addEventListener("submit", async event => {
  event.preventDefault();
  const prompt = document.getElementById("buildPrompt").value.trim();
  const type = document.getElementById("projectType").value;
  if (prompt.length < 8) { buildStatus.textContent = "Please describe your project in a little more detail."; return; }
  buildBtn.disabled = true;
  buildBtn.textContent = "⌛ Building your project...";
  buildStatus.textContent = "DIABLO is generating project files. Larger projects can take a little longer.";
  try {
    const response = await fetch("/api/build", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, type }) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Project generation failed.");
    }
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename = match ? match[1] : "diablo-project.zip";
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    buildStatus.textContent = `Success! ${filename} is ready. Extract the ZIP to access your project files.`;
  } catch (error) {
    buildStatus.textContent = `Build failed: ${error.message}`;
  } finally {
    buildBtn.disabled = false;
    buildBtn.textContent = "✦ Generate project ZIP";
  }
});
