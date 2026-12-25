import {Engine} from "./runtime/engine.js";
import {incidents} from "./incidents.js";
import {UNTRUSTED, evidenceFields, handoffText, providers, reviewItems, sourcesFor, watchRun} from "./evidence.js";
import {screenText} from "./screen.js";
import {withFreeModels} from "./free-models.js";
import {addLine, watchTrace} from "./run-log.js";
import {currentSetup, modelLabel, finishSignIn, mountSettings} from "./settings.js";

const get = id => document.getElementById(id);
const [runButton, status, output, consent, picker, mode, inference, title, log] =
  ["run", "status", "output", "consent", "incident", "mode", "inference", "report-title", "log"].map(get);
const site = new URL("./", import.meta.url).href.replace(/\/$/, "");
const COLLECTING = "The agents are collecting evidence…";
// The free model that wrote the latest reply, when the visitor runs on OpenRouter's free models.
let freeModel = "";
globalThis.fetch = withFreeModels(globalThis.fetch.bind(globalThis), {
  answered: model => {
    freeModel = model;
    status.textContent = COLLECTING;
  },
  report: ({model, reason, next, wait}) => {
    const text = wait ? "The free models are at their limit. Trying again in " + wait + " seconds."
      : model + " could not answer (" + reason + ")." + (next ? " Trying " + next + "." : "");
    addLine(log, text, "failed");
    status.textContent = text;
  }
});
const OFFLINE = "Offline demo: scripted routing, no AI model";

function node(tag, text, parent) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent?.append(element);
  return element;
}

function sourceLink(parent, evidence) {
  node("a", evidence.record, parent).href = evidence.source;
}

function reset() {
  title.textContent = incidents[picker.value].title;
  output.replaceChildren();
  log.replaceChildren();
  status.className = "";
  status.textContent = "Ready to read vendor evidence.";
}

function addExport(report) {
  const panel = node("div", "", output);
  panel.className = "copy-panel";
  const copy = node("button", "Copy handoff", panel);
  const save = node("button", "Download .md", panel);
  for (const button of [copy, save]) { button.type = "button"; button.className = "secondary"; }
  const feedback = node("p", "", panel);
  feedback.setAttribute("role", "status");
  const fallback = node("div", "", panel);
  fallback.hidden = true;
  const field = node("textarea", "", node("label", "Handoff text", fallback));
  field.readOnly = true;
  field.rows = 8;
  const text = handoffText(report);

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      feedback.textContent = "Handoff copied.";
    } catch {
      fallback.hidden = false;
      field.value = text;
      field.focus();
      field.select();
      feedback.textContent = "Clipboard unavailable. Copy the selected handoff text manually.";
    }
  });
  save.addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], {type: "text/markdown"}));
    link.download = "handoff-" + report.incident + ".md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    feedback.textContent = "Handoff downloaded.";
  });
}

function render(report) {
  addExport(report);
  const review = node("section", "", output);
  review.className = "review";
  node("h3", "Human review", review);
  const issues = node("ul", "", review);
  for (const parts of reviewItems(report.sources)) {
    const line = node("li", "", issues);
    for (const part of parts) typeof part === "string" ? line.append(part) : sourceLink(line, part);
  }
  if (report.summary) {
    const summary = node("section", "", output);
    summary.className = "summary";
    node("h3", "AI summary", summary);
    node("p", report.summary, summary).className = "model-text";
    node("p", "Written by " + report.inference + ". The vendor records below come straight from each vendor's site, not from the model. No vendor record confirms end-to-end recovery.", summary).className = "note";
  }
  const grid = node("div", "", output);
  grid.className = "grid";
  for (const {name, evidence, state, reason, readAt, untrusted = []} of report.sources) {
    const card = node("article", "", grid);
    node("h3", name, card);
    if (untrusted.length) {
      const alert = node("p", "", card);
      alert.className = "untrusted-note";
      node("strong", UNTRUSTED + ". ", alert);
      alert.append("This record holds text that gives orders to an AI model. Relay Desk withheld it from the model and did not act on it. The status below is the vendor's own, unchanged.");
    }
    if (!evidence) {
      node("p", state === "Skipped" ? "Source skipped. This vendor was not contacted." : "Evidence unavailable. " + reason, card);
      continue;
    }
    const facts = node("dl", "", card);
    for (const [label, value] of evidenceFields(evidence)) {
      node("dt", label, facts);
      sourceLink(node("dd", value + " · ", facts), evidence);
    }
    const updates = node("details", "", card);
    updates.open = untrusted.length > 0;
    node("summary", evidence.updates.length + " vendor updates", updates);
    const list = node("ol", "", updates);
    for (const {at, text} of evidence.updates) {
      const item = node("li", "", list);
      node("time", at, item);
      item.append(" ");
      // Vendor text is always added as text, never as markup. Text aimed at a model gets a label.
      for (const run of screenText(text)) {
        if (!run.untrusted) { item.append(run.text); continue; }
        const mark = node("mark", "", item);
        mark.className = "untrusted";
        node("b", UNTRUSTED, mark);
        node("q", run.text.trim(), mark);
        item.append(" ");
      }
    }
    node("p", "Read at " + readAt.replace("T", " ").replace(/\.\d+Z$/, " UTC"), card).className = "note";
  }
}

function ask(provider, info) {
  get("consent-title").textContent = "Contact " + provider.name + "?";
  get("destination").textContent = provider.origin;
  get("request").textContent = info.requestText;
  consent.returnValue = "decline";
  const decision = new Promise(resolve => consent.addEventListener("close", () =>
    resolve(consent.returnValue === "allow" ? "allow" : "decline"), {once: true}));
  consent.showModal();
  return decision;
}

async function buildHandoff() {
  const incident = picker.value;
  const offline = mode.value === "offline";
  const setup = currentSetup();
  reset();
  status.textContent = "Loading the handoff network…";
  const engine = new Engine(offline ? {originUrl: site + "/offline-demo"}
    : {originUrl: site, byokKey: setup.key, routerOverride: setup.router, modelOverride: setup.model});
  watchTrace(engine.trace, log);
  const run = watchRun(engine, ask);
  freeModel = "";
  let answer = "", failure = "";
  try {
    await engine.loadTop();
    status.textContent = COLLECTING;
    answer = await engine.run("Prepare the handoff for " + incident + ".");
  } catch (error) {
    console.error(error);
    failure = error.message;
  }
  // Evidence already read stays useful when a later model step fails.
  if (!failure || run.receipts.size) {
    const label = offline ? OFFLINE : modelLabel({...setup, model: freeModel || setup.model}, manifest, networkModel);
    const sources = sourcesFor(run, incident);
    render({incident, title: incidents[incident].title, sources, inference: label, summary: offline ? "" : answer.trim()});
    status.textContent = sources.filter(source => source.evidence).length + " of " + providers.length + " source records read.";
  }
  if (failure) {
    status.className = "failed";
    status.textContent = "The run stopped. " + failure;
  }
}

function showInference() {
  const setup = currentSetup();
  inference.textContent = mode.value === "offline"
    ? OFFLINE + ". The agents, consent and vendor reads are real."
    : modelLabel(setup, manifest, networkModel) + (setup.key ? " · key ending " + setup.key.slice(-4) : " · no key yet");
}

const fetchJson = async path => {
  const response = await fetch(site + path);
  if (!response.ok) throw Error(path + " returned HTTP " + response.status);
  return response.json();
};
for (const [key, {title}] of Object.entries(incidents)) picker.add(new Option(key + " · " + title, key));
const signIn = await finishSignIn();
const [manifest, network] = await Promise.all([fetchJson("/agent-manifest.json"), fetchJson("/handoff.network.json")]);
const networkModel = network.llm_config.model_name;
const openSettings = mountSettings(get("settings"), manifest, networkModel, () => {
  mode.value = currentSetup().key ? "model" : "offline";
  showInference();
});
mode.value = currentSetup().key ? "model" : "offline";
reset();
showInference();
if (signIn) status.textContent = signIn.message;

get("open-settings").addEventListener("click", openSettings);
picker.addEventListener("change", reset);
mode.addEventListener("change", showInference);
runButton.addEventListener("click", async () => {
  if (mode.value === "model" && !currentSetup().key) return openSettings();
  const controls = [runButton, picker, mode, get("open-settings")];
  for (const control of controls) control.disabled = true;
  try { await buildHandoff(); } finally { for (const control of controls) control.disabled = false; }
});
runButton.disabled = false;
