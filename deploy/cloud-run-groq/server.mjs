import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pipeline } from "node:stream/promises";

const { GROQ_API_KEY, GROQ_RELAY_TOKEN, PORT = "8080" } = process.env;
if (!GROQ_API_KEY || !GROQ_RELAY_TOKEN) throw new Error("Missing relay secrets");
const expected = Buffer.from(`Bearer ${GROQ_RELAY_TOKEN}`);

export const server = createServer(async (request, response) => {
  response.setHeader("cache-control", "no-store");
  const fail = (status, message) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message } }));
  };
  if (request.method !== "POST" || request.url !== "/transcribe") {
    return fail(404, "Not found");
  }
  const provided = Buffer.from(request.headers.authorization ?? "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return fail(401, "Unauthorized");
  }
  const contentType = request.headers["content-type"] ?? "";
  if (!/^multipart\/form-data;/i.test(contentType)) {
    return fail(415, "Expected multipart audio");
  }
  const abort = new AbortController();
  response.on("close", () => abort.abort());
  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { authorization: `Bearer ${GROQ_API_KEY}`, "content-type": contentType },
      body: request,
      duplex: "half",
      redirect: "error",
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(180_000)]),
    });
    response.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
    });
    if (upstream.body) await pipeline(upstream.body, response);
    else response.end();
  } catch {
    if (!response.headersSent && !response.destroyed) fail(502, "Groq request failed");
    else response.destroy();
  }
}).listen(Number(PORT), "0.0.0.0");
