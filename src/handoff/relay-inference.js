import {incidents} from "./incidents.js";

export function relayCompletion(body) {
  const {messages, tools = []} = JSON.parse(body);
  const request = messages.findLast(message => message.role === "user")?.content;
  const keys = new Set(typeof request === "string" ? request.match(/\b[A-Z]{3}-\d{3}\b/g) : []);
  const [key] = keys;
  if (keys.size !== 1 || !Object.hasOwn(incidents, key)) return null;

  const toolNames = tools.map(tool => tool.function.name);
  const results = messages.filter(message => message.role === "tool");
  const call = name => ({tool_calls: [{index: 0, id: "read-" + name, type: "function",
    function: {name, arguments: JSON.stringify(name === "website_read_incident" ? {key}
      : name === "website_get_incident" ? {} : {request: "Read the public synthetic incident record " + key + "."})}}]});
  const decode = content => {
    try { return JSON.parse(content); } catch { return null; }
  };
  let delta;
  if (toolNames.includes("website_read_incident")) {
    const receipt = decode(results.at(-1)?.content);
    delta = results.length ? {content: JSON.stringify(receipt?.status === "succeeded" ? receipt.result : null)}
      : call("website_read_incident");
  } else if (toolNames.includes("collect_evidence")) {
    // The front agent: read the page's incident, collect the evidence, then pass it on.
    const next = ["website_get_incident", "collect_evidence"].find(name =>
      toolNames.includes(name) && !results.some(result => result.name === name));
    delta = next ? call(next) : {content: decode(results.at(-1).content)?.text ?? JSON.stringify({sources: []})};
  } else {
    const next = ["northline", "harbor"].find(name =>
      toolNames.includes(name) && !results.some(result => result.name === name));
    delta = next ? call(next) : {content: JSON.stringify({sources: results.map(({name, content}) => {
      const value = decode(content);
      const evidence = value?.text ? decode(value.text) : value;
      return {name, evidence: evidence?.key === key ? evidence : null,
        state: evidence?.key === key ? "Read" : content.startsWith("The user declined") ? "Declined" : "Unavailable"};
    })})};
  }
  return "data: " + JSON.stringify({model:"neuro-san-mock-relay", choices:[{index:0, delta,
    finish_reason: delta.tool_calls ? "tool_calls" : "stop"}]}) + "\n\ndata: [DONE]\n\n";
}
