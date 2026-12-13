// Runs only for the home page and the offline demo's
// scripted router. Everything else is served by Cloudflare's static assets.
import {relayCompletion} from "./relay-inference.js";

const LOCAL = ["localhost", "127.0.0.1"];
const PAGE = ["/", "/index.html"];

export default {async fetch(request, env) {
  const url = new URL(request.url);
  // Visitors can enter a model key, so the page is only ever served over HTTPS.
  if (url.protocol === "http:" && !LOCAL.includes(url.hostname)) {
    url.protocol = "https:";
    return Response.redirect(url.href, 301);
  }
  // no-transform keeps Cloudflare from adding its analytics script to a page that can hold a key.
  if (PAGE.includes(url.pathname) && (request.method === "GET" || request.method === "HEAD")) {
    return new Response((await env.ASSETS.fetch(new Request(new URL("/index.html", url), request))).body, {
      headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Strict-Transport-Security": "max-age=2592000"}});
  }
  if (!env.OFFLINE_DEMO || url.pathname !== "/local-inference/chat/completions") return new Response("Not found", {status: 404});
  if (request.method !== "POST" || request.headers.get("Origin") !== url.origin) return new Response(null, {status: 404});
  if (Number(request.headers.get("Content-Length")) > 96000) return new Response("Request too large", {status: 413});
  try {
    const body = await request.text();
    if (body.length > 96000) return new Response("Request too large", {status: 413});
    const result = relayCompletion(body);
    return result === null ? new Response("Choose one supported incident.", {status: 422})
      : new Response(result, {headers: {"Content-Type": "text/event-stream", "Cache-Control": "no-store"}});
  } catch {
    return new Response("Invalid workflow request", {status: 400});
  }
}};
