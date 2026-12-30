const form = document.getElementById("chatForm");
const input = document.getElementById("prompt");
const messagesEl = document.getElementById("messages");
const sendBtn = document.getElementById("sendBtn");
const clearBtn = document.getElementById("clearBtn");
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
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history.slice(-10) })
    });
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

form.addEventListener("submit", event => {
  event.preventDefault();
  sendMessage(input.value);
});
document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt));
});
clearBtn.addEventListener("click", () => {
  history = [];
  messagesEl.replaceChildren();
  addMessage("assistant", "New chat started. What reply do you need? ✦");
});
