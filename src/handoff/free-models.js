// Keeps a run going on OpenRouter's free models. They are shared, so any one of them can
// answer "limit reached" at any time. When one fails, the same model call goes to the next
// free model. Only free models are ever tried, and only when the visitor chose a free one.
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

// Free models that call tools, ordered so that neighbours run on different providers.
// The last one is OpenRouter's own pick among the free models on offer that day.
export const FREE_MODELS = [
  "google/gemma-4-31b-it:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "recursive/flint-v1.1:free",
  "google/gemma-4-26b-a4b-it:free",
  "openrouter/free"
];
// The runtime stops contacting vendors 90 seconds into a run, so every wait here is short.
const ATTEMPT_MS = 25000;
const LONGEST_WAIT_MS = 30000;
// A model that failed goes to the back of the line for this long.
const REST_MS = 120000;

const isFree = model => /:free$/.test(model) || model === "openrouter/free";
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

// A reply can be HTTP 200 and still hold an error, nothing, or a call to no known tool.
function problemIn(text, tools) {
  const chunks = text.split("\n").filter(line => line.startsWith("data:")).map(line => parse(line.slice(5))).filter(Boolean);
  const failed = [parse(text), ...chunks].find(chunk => chunk?.error);
  if (failed) return failed.error.message || "provider error";
  const deltas = chunks.map(chunk => chunk.choices?.[0]?.delta || {});
  const names = deltas.flatMap(delta => delta.tool_calls || []).map(call => call.function?.name).filter(Boolean);
  if (names.some(name => !tools.includes(name))) return "called an unknown tool";
  if (!names.length && !deltas.some(delta => delta.content?.trim())) return "empty reply";
  return "";
}

// OpenRouter's own limits cover all free models together, so another model cannot help.
function accountLimit(response, text) {
  const error = parse(text)?.error;
  const period = response.status === 429 && /free-models-per-(min|day)/.exec(error?.message || "")?.[1];
  const reset = Number(error?.metadata?.headers?.["X-RateLimit-Reset"] || response.headers.get("X-RateLimit-Reset"));
  return period && {period, wait: Math.max(1000, (reset || Date.now() + 60000) - Date.now() + 1000)};
}

const refusal = (status, message) => new Response(JSON.stringify({error: {message}}), {status, headers: {"Content-Type": "application/json"}});

// Returns a fetch that adds the fallback. `report` gets {model, reason, next} or {wait},
// and `answered` gets the name of the free model that wrote each reply.
export function withFreeModels(fetch, {report = () => {}, answered = () => {}, sleep = ms => new Promise(done => setTimeout(done, ms))} = {}) {
  let chosen, working;
  const failures = new Map();
  const failedAt = model => Date.now() - (failures.get(model) || 0) < REST_MS ? failures.get(model) : 0;
  return async (input, options = {}) => {
    const body = String(input?.url || input) === ENDPOINT && typeof options.body === "string" ? parse(options.body) : null;
    if (!body || !isFree(body.model || "")) return fetch(input, options);
    if (chosen !== body.model) chosen = working = body.model;
    const order = [...new Set([working, chosen, ...FREE_MODELS])].sort((a, b) => failedAt(a) - failedAt(b));
    const tools = (body.tools || []).map(tool => tool.function.name);

    for (let round = 0, waited = false; ; round++) {
      for (let index = 0; index < order.length; index++) {
        const model = order[index];
        const timeout = AbortSignal.timeout(ATTEMPT_MS);
        let response, text, reason;
        try {
          response = await fetch(input, {...options, body: JSON.stringify({...body, model}),
            signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout});
          text = await response.text();
        } catch (error) {
          options.signal?.throwIfAborted();
          reason = timeout.aborted ? "no answer in " + ATTEMPT_MS / 1000 + " seconds" : "connection failed";
        }
        if (!reason) {
          if ([401, 402].includes(response.status)) return new Response(text, response);
          const limit = accountLimit(response, text);
          if (limit?.period === "min" && !waited && limit.wait <= LONGEST_WAIT_MS) {
            waited = true;
            report({wait: Math.ceil(limit.wait / 1000)});
            await sleep(limit.wait);
            options.signal?.throwIfAborted();
            index--;
            continue;
          }
          if (limit) {
            return refusal(429, limit.period === "day" ? "This OpenRouter account has used its free requests for today; the offline demo still works"
              : "This OpenRouter account sent too many free requests this minute");
          }
          reason = response.ok ? problemIn(text, tools) : "HTTP " + response.status;
          if (!reason) {
            working = model;
            failures.delete(model);
            answered(model === "openrouter/free" && /"model":\s*"([^"]+)"/.exec(text)?.[1] || model);
            return new Response(text, response);
          }
        }
        failures.set(model, Date.now());
        report({model, reason, next: order[index + 1] || ""});
      }
      if (round) return refusal(503, "All free OpenRouter models are busy; the offline demo still works");
      report({wait: 10});
      await sleep(10000);
      options.signal?.throwIfAborted();
    }
  };
}
