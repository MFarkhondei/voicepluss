import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { uploadFileInChunks } from "../src/lib/transcriptionUpload.ts";

const dir = mkdtempSync(join(tmpdir(), "voicepluss-test-"));
process.env.VOICEPLUSS_QUEUE_DIR = dir;
process.env.GROQ_API_KEY = "test";
delete process.env.GROQ_RELAY_URL;
const { handleUpload } = await import("../src/lib/upload.server.ts");
let calls = 0;
const original = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (url !== "/api/transcribe") {
    assert.equal(init.body.get("language"), "fa");
    calls++;
    return Response.json({ text: "سلام", segments: [{ start: 0, end: 1, text: "سلام" }] });
  }
  const req = new Request("http://localhost/api/transcribe", init);
  if (init.body) req.headers.set("content-length", String(init.body.size));
  return handleUpload(req);
};
try {
  const blob = new Blob([execFileSync("ffmpeg", ["-v","error","-f","lavfi","-i","sine=duration=121","-c:a","flac","-f","flac","pipe:1"], {maxBuffer: 8e6})]);
  let id;
  const controller = new AbortController();
  await uploadFileInChunks(blob, "groq", controller.signal, () => {}, value => id = value, "fa");
  controller.abort();
  const status = async session => (await fetch("/api/transcribe", { method:"POST", headers:{"X-Upload":"status","X-Session":session} })).json();
  assert.equal((await status("unknown")).state, "expired");
  let result;
  for (let i = 0; i < 150; i++) {
    await wait(100);
    result = await status(id);
    if (result.state === "ready" || result.state === "failed") break;
  }
  assert.equal(result.state, "ready");
  assert.deepEqual(result.segments.map(s => s.start), [0,120]);
  assert.equal((await status(id)).text, "سلام سلام");
  assert.equal(calls, 2);
  console.log("Background upload, disconnect, timing and retrieval OK");
} finally {
  globalThis.fetch = original;
  rmSync(dir, {recursive:true,force:true});
}
