// Mounts the kit's own assistant panel, so a visitor can run this vendor's network on
// this page. The agent has one tool, this page's read_incident action.
const status = document.querySelector("#assistant-status");
const base = new URL("./", import.meta.url).href;
try {
  // Load the runtime here, so a missing or broken runtime is reported too.
  const {boot} = await import("./runtime/index.js");
  const {engine} = await boot("#agent-app", {originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href});
  status.textContent = engine.byokKey ? "The agent is connected to this page."
    : "The agent needs your AI provider key. Add it in AI model settings below. The key stays in this browser.";
} catch (error) {
  console.error("Assistant startup failed", error);
  status.textContent = "The agent could not load. The records above are complete without it.";
}
