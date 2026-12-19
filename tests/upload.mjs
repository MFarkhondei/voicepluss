import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleUpload, readPart } from "../src/lib/upload.server.ts";
import { uploadFileInChunks, releaseUpload, MAX_FILE_BYTES } from "../src/lib/transcriptionUpload.ts";

const dir = mkdtempSync(join(tmpdir(), "voicepluss-test-"));
const url = "http://localhost/api/transcribe";
const original = globalThis.fetch;
globalThis.fetch = async (_, init) => {
  const request = new Request(url, init);
  if (init.body) request.headers.set("content-length", String(init.body.size));
  return handleUpload(request);
};
try {
  const oversize = await handleUpload(new Request(url, {method:"POST", headers:{
    "x-upload":"append", "x-size": String(MAX_FILE_BYTES+1),
  }}));
  assert.equal(oversize.status, 413);
  for (const [provider, codec, expected] of [
    ["google", "aac", [0,30,60,90,120,150]],
    ["groq", "alac", [0,120]],
  ]) {
    const path = join(dir, codec + ".m4a");
    execFileSync("ffmpeg", ["-v","error","-f","lavfi","-i","anoisesrc=d=151:r=96000","-ac","2","-c:a",codec,path]);
    let file = new Blob([readFileSync(path)]);
    if (codec === "aac" && process.env.TEST_500) {
      const room = MAX_FILE_BYTES - file.size;
      const header = Buffer.alloc(8);
      header.writeUInt32BE(room);
      header.write("free",4);
      const pad = new Blob([new Uint8Array(1024 * 1024)]);
      file = new Blob([file, header, ...Array(Math.floor((room-8)/pad.size)).fill(pad), pad.slice(0,(room-8)%pad.size)]);
      assert.equal(file.size,MAX_FILE_BYTES);
    }
    if (codec === "alac") assert(file.size > 24*1024*1024);
    let id, pct = 0;
    try {
      const parts = await uploadFileInChunks(file,provider,new AbortController().signal,
        p => {assert(p >= pct); pct = p}, s => id = s);
      assert.equal(pct,100);
      assert.deepEqual(parts.map(p=>p.offsetSeconds),expected);
      for (const {index} of parts) {
        const part = await readPart(id,index,provider);
        const wav = Buffer.from(await part.arrayBuffer());
        const duration = wav.readUInt32LE(wav.indexOf("data")+4)/32000;
        const target = index === parts.length-1 ? 151-expected[index] : expected[1];
        assert(Math.abs(duration-target)<0.05, String(duration));
      }
      console.log(provider,file.size,parts.length,"OK");
    } finally { if (id) await releaseUpload(id); }
    assert.equal(await readPart(id,0,provider),null);
  }
} finally {
  globalThis.fetch = original;
  rmSync(dir,{recursive:true,force:true});
}
