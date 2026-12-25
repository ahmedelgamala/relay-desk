// The AI model settings panel. Keys are stored by the runtime's own byok.js, in this
// browser only, and the runtime sends them only to the chosen provider.
import {deleteByokProfile, getSelectedByokProfile, loadTabByokSetup, saveTabByokSetup, upsertByokProfile} from "./runtime/byok.js";
import {providerButtons, providerForApiKey} from "./runtime/ui.js";
import {OtariConnect} from "./runtime/otari-connect.js";
import {OpenRouterConnect} from "./runtime/openrouter-connect.js";

// Finish a sign-in that this tab started. Call it before reading the setup.
export async function finishSignIn() {
  return (await OtariConnect.finish()) || (await OpenRouterConnect.finish());
}

export const currentSetup = () => loadTabByokSetup();

export function modelLabel({router, model}, manifest, networkModel) {
  return new URL(router || manifest.llm_router.byok_router).host + " · " + (model || networkModel);
}

export function mountSettings(dialog, manifest, networkModel, onChange) {
  const field = name => dialog.querySelector("#" + name);
  const [provider, key, router, model, message] = ["provider", "key", "router", "model", "settings-message"].map(field);
  const providers = providerButtons();
  for (const {name, accessNote} of providers) provider.add(new Option(name + " · " + accessNote, name));
  provider.add(new Option("Other OpenAI-compatible router", "other"));

  const report = text => { message.textContent = text; };
  const use = entry => {
    provider.value = providers.some(({name}) => name === entry?.name) ? entry.name : "other";
    if (entry) { router.value = entry.router; model.value = entry.model; }
  };
  provider.addEventListener("change", () => {
    const entry = providers.find(({name}) => name === provider.value);
    router.value = entry?.router || "";
    model.value = entry?.model || "";
    // A key belongs to one provider. Keep a typed key only when it is this provider's own.
    if (!entry || providerForApiKey(key.value)?.name !== entry.name) key.value = "";
  });
  key.addEventListener("input", () => {
    const entry = providerForApiKey(key.value);
    if (entry && entry.router !== router.value) use(entry);
  });
  const connectors = [["connect-otari", OtariConnect], ["connect-otari-eu", OtariConnect], ["connect-openrouter", OpenRouterConnect]];
  for (const [id, connector] of connectors) {
    field(id).hidden = !connector.isAvailable();
  }
  // An Otari account belongs to one region, and each region has its own sign-in.
  field("connect-otari").addEventListener("click", () => OtariConnect.connect(report, "us"));
  field("connect-otari-eu").addEventListener("click", () => OtariConnect.connect(report, "eu"));
  field("connect-openrouter").addEventListener("click", () => OpenRouterConnect.connect(OpenRouterConnect.keyLabel(manifest.brand), report));

  field("settings-form").addEventListener("submit", event => {
    event.preventDefault();
    const setup = {key: key.value.trim(), router: router.value.trim().replace(/\/$/, ""), model: model.value.trim()};
    let target;
    try { target = new URL(setup.router); } catch { return report("Enter the provider URL, such as https://api.otari.ai/api/v1."); }
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
    if (target.protocol !== "https:" && !local) return report("Use an https provider URL, so that your key is encrypted on the way.");
    if (!setup.key) return report("Paste a key, or close this panel and use the offline demo.");
    if (!setup.model) return report("Enter a model name that your provider supports.");
    const {profile} = upsertByokProfile({...setup, id: getSelectedByokProfile()?.id, name: provider.value === "other" ? target.host : provider.value});
    saveTabByokSetup(profile);
    dialog.close();
    onChange();
  });
  field("delete-setup").addEventListener("click", () => {
    const saved = getSelectedByokProfile();
    if (saved) deleteByokProfile(saved.id);
    saveTabByokSetup(null);
    key.value = "";
    report("The saved key was deleted from this browser.");
    onChange();
  });
  field("close-settings").addEventListener("click", () => dialog.close());

  return () => {
    const setup = currentSetup();
    router.value = setup.router || manifest.llm_router.byok_router;
    model.value = setup.model || networkModel;
    key.value = setup.key;
    provider.value = providers.find(entry => entry.router === router.value)?.name || "other";
    report("");
    dialog.showModal();
  };
}
