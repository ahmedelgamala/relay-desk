// Serve the three built sites on this machine: node build.mjs, then node serve.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {relayCompletion} from "./src/handoff/relay-inference.js";
import {LOCAL} from "./build.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const server = join(ROOT, "vendor/agentify-website/scripts/serve_site.mjs");
const children = ["northline", "harbor"].map(id => {
  const {hostname, port} = new URL(LOCAL[id]);
  return spawn(process.execPath, [server, join(ROOT, "dist", id), "--port", port, "--open-as", hostname], {stdio: "inherit"});
});
// The main site also answers the offline demo's scripted router, as the hosted worker does.
const inner = spawn(process.execPath, [server, join(ROOT, "dist/handoff"), "--port", "8741"], {stdio: "inherit"});
const front = http.createServer(async (request, response) => {
  if (request.url === "/local-inference/chat/completions") {
    let body = "";
    for await (const chunk of request) body += chunk;
    try {
      if (request.method !== "POST" || body.length > 96000) throw Error("bad request");
      const result = relayCompletion(body);
      response.writeHead(result ? 200 : 422, {"Content-Type": result ? "text/event-stream" : "text/plain"});
      response.end(result || "Choose one supported incident.");
    } catch { response.writeHead(400).end("Invalid workflow request"); }
    return;
  }
  http.get({port: 8741, host: "127.0.0.1", path: request.url, headers: {...request.headers, host: "127.0.0.1:8741"}}, reply => {
    response.writeHead(reply.statusCode, reply.headers);
    reply.pipe(response);
  }).on("error", () => response.writeHead(502).end());
});
front.listen(8731, "127.0.0.1", () => console.log("Relay Desk: " + LOCAL.handoff + "/"));
const stop = () => { for (const child of [...children, inner]) child.kill(); front.close(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
