import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readdir, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = await mkdtemp(join(tmpdir(), "voicepluss-storage-test-"));
process.env.VOICEPLUSS_QUEUE_DIR = dir;
const { prepareStorage, sweepStorage, uploadRoot } = await import("../src/lib/storage.server.ts");
try {
  await prepareStorage();
  const active = join(uploadRoot, "part-active");
  const keep = "a".repeat(36);
  const old = new Date(Date.now() - 90000000);
  for (const folder of [active, join(uploadRoot, "part-abcdef"), join(uploadRoot,"other"), join(dir,keep), join(dir,"b".repeat(36))]) {
    await mkdir(folder);
    await utimes(folder, old, old);
  }
  await mkdir(join(uploadRoot, "part-recent"));
  await writeFile(join(dir,keep+".json"), "{}");
  await sweepStorage(path => path === active);
  assert.deepEqual((await readdir(uploadRoot)).sort(), ["other","part-active","part-recent"]);
  assert.deepEqual((await readdir(dir)).sort(), [keep,keep+".json","incoming"]);
  console.log("Storage cleanup OK");
} finally {
  await rm(dir, {recursive:true,force:true});
}
