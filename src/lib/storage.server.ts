import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const queueRoot = process.env.VOICEPLUSS_QUEUE_DIR || (process.env.NODE_ENV === "production"
  ? join(process.cwd(), ".voicepluss-data")
  : join(tmpdir(), "voicepluss-queue"));
export const uploadRoot = join(queueRoot, "incoming");
export const uploadTimeout = 30 * 60_000;

export async function prepareStorage() {
  await mkdir(uploadRoot, { recursive: true, mode: 0o700 });
}

// Only remove app-owned staging directories. A live upload can be older
// than the timeout while its last chunk is still being processed.
export async function sweepStorage(inUse: (dir: string) => boolean, now = Date.now()) {
  for (const entry of await readdir(uploadRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^part-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
    const dir = join(uploadRoot, entry.name);
    const info = await stat(dir).catch(() => null);
    if (info && now - info.mtimeMs > uploadTimeout && !inUse(dir)) {
      await rm(dir, { recursive: true, force: true });
    }
  }

  // A crash between moving an upload and saving its manifest can leave
  // a directory with no task. Never age out a resumable task.
  for (const entry of await readdir(queueRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) continue;
    const dir = join(queueRoot, entry.name);
    const info = await stat(dir).catch(() => null);
    if (!info || now - info.mtimeMs < 86400000) continue;
    try {
      await stat(dir + ".json");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        await rm(dir, { recursive: true, force: true });
      }
    }
  }
}
