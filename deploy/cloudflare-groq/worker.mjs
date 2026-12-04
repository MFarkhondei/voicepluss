function fail(status, message) {
  return Response.json({ error: { message } }, { status });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const probe = request.method === "GET" && path === "/diagnostics/groq";
    if (!probe && (request.method !== "POST" || path !== "/transcribe")) {
      return fail(404, "Not found");
    }
    if (!env.GROQ_API_KEY || !env.GROQ_RELAY_TOKEN) {
      return fail(503, "Relay not configured");
    }

    const encoder = new TextEncoder();
    const actual = encoder.encode(request.headers.get("authorization") ?? "");
    const expected = encoder.encode(`Bearer ${env.GROQ_RELAY_TOKEN}`);
    if (actual.length !== expected.length || !crypto.subtle.timingSafeEqual(actual, expected)) {
      return fail(401, "Unauthorized");
    }

    if (probe) {
      try {
        const upstream = await fetch("https://api.groq.com/openai/v1/models", {
          headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
          redirect: "manual",
          signal: AbortSignal.timeout(8_000),
        });
        return Response.json({ upstreamStatus: upstream.status }, {
          headers: { "cache-control": "no-store" },
        });
      } catch (error) {
        const timeout = error instanceof Error && error.name === "TimeoutError";
        return fail(502, timeout ? "Groq probe timed out" : "Groq fetch failed before HTTP response");
      }
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!request.body || !/^multipart\/form-data;/i.test(contentType)) {
      return fail(415, "Expected multipart audio");
    }

    try {
      const upstream = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, "content-type": contentType },
        body: request.body,
        redirect: "manual",
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        await upstream.body?.cancel();
        return fail(502, "Unexpected Groq redirect");
      }
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "content-type": upstream.headers.get("content-type") ?? "application/json",
          "cache-control": "no-store",
        },
      });
    } catch (error) {
      console.error("Groq upstream fetch failed", error instanceof Error ? error.message : "Unknown error");
      return fail(502, "Groq request failed");
    }
  },
};
