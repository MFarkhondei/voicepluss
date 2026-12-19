import { convert } from "./convert.server.ts";
import { enqueue, backgroundStatus } from "./background.server.ts";
import { randomUUID } from "node:crypto";
import { appendFile, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { prepareStorage, sweepStorage, uploadRoot, uploadTimeout } from "./storage.server.ts";
import { join } from "node:path";
import { CHUNK_SIZE, MAX_FILE_BYTES, sizeError } from "./transcriptionUpload.ts";

type Job = {
  dir: string; size: number; written: number; seconds: number; count: number;
  touched: number; busy: boolean; cancel: AbortController;
};
const jobs = new Map<string, Job>();
async function cleanupUploads() {
  await prepareStorage();
  await sweepStorage(dir => [...jobs.values()].some(job => job.dir === dir));
}
void cleanupUploads().catch(console.error);
setInterval(() => void cleanupUploads().catch(console.error), 10 * 60_000).unref();

const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function dispose(id: string, job: Job) {
  job.cancel.abort();
  if (job.busy) return;
  jobs.delete(id);
  await rm(job.dir, { recursive: true, force: true }).catch(() => {});
}

export async function handleUpload(req: Request) {
  const h = req.headers;
  const action = h.get("x-upload");
  let id = h.get("x-session") || "";
  if (action === "status") return backgroundStatus(id);
  let job = jobs.get(id);
  if (action === "release") {
    if (job) await dispose(id, job);
    return Response.json({ ok: true });
  }
  const size = Number(h.get("x-size"));
  const offset = Number(h.get("x-offset"));
  const seconds = h.get("x-provider") === "google" ? 30 : 120;
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_BYTES) return fail(sizeError, 413);
  if (action !== "append" && action !== "prepare" && action !== "enqueue") return fail("درخواست نامعتبر است.");
  if (!id && offset === 0 && action === "append") {
    if (jobs.size >= 4) return fail("سرور مشغول است. کمی بعد تلاش کنید.", 429);
    id = randomUUID();
    job = { dir: "", size, written: 0, seconds, count: 0, touched: Date.now(), busy: false, cancel: new AbortController() };
    jobs.set(id, job);
    const current = job;
    const timer = setInterval(() => {
      if (!jobs.has(id)) clearInterval(timer);
      else if (!current.busy && Date.now() - current.touched > uploadTimeout) void dispose(id, current);
    }, 60000);
    timer.unref();
  }
  if (!job || job.busy || job.count || job.size !== size || job.seconds !== seconds || job.written !== offset)
    return fail("نشست بارگذاری نامعتبر یا منقضی شده است.", 409);
  job.busy = true;
  try {
    if (!job.dir) {
      await prepareStorage();
      job.dir = await mkdtemp(join(uploadRoot, "part-"));
    }
    if (action === "append") {
      const expected = Math.min(CHUNK_SIZE, size - offset);
      if (!expected || Number(h.get("content-length")) !== expected) throw new Error("size");
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length !== expected) throw new Error("size");
      await appendFile(join(job.dir, "input"), bytes);
      job.written += bytes.length;
      return Response.json({ session: id });
    }
    if (offset !== size) throw new Error("size");
    if (action === "enqueue") {
      const queued = await enqueue(id, job.dir, seconds, h.get("x-language"));
      if (!queued) return fail("صف سرور پر است. کمی بعد تلاش کنید.", 429);
      jobs.delete(id);
      return Response.json({ id });
    }
    await convert(job, req.signal);
    await rm(join(job.dir, "input"));
    return Response.json({ count: job.count, seconds });
  } catch (e) {
    job.cancel.abort();
    if ((e as NodeJS.ErrnoException).code === "ENOSPC") return fail("فضای ذخیره‌سازی سرور کافی نیست.", 507);
    if (e instanceof Error && e.message === "duration") return fail("مدت فایل بیشتر از ۱۲ ساعت است.");
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return fail("FFmpeg روی سرور در دسترس نیست.", 503);
    return fail("بارگذاری یا استخراج صدا در سرور ناموفق بود. فایل را بررسی کنید.", 422);
  } finally {
    job.busy = false;
    job.touched = Date.now();
    if (job.cancel.signal.aborted) await dispose(id, job);
  }
}

export async function readPart(id: string, index: number, provider: string) {
  const job = jobs.get(id);
  if (!job || !Number.isInteger(index) || index < 0 || index >= job.count ||
      job.seconds !== (provider === "google" ? 30 : 120)) return null;
  job.touched = Date.now();
  const path = join(job.dir, String(index).padStart(5, "0") + ".wav");
  if ((await stat(path)).size > job.seconds * 32000 + 1024) return null;
  return new File([new Uint8Array(await readFile(path))], "part.wav", { type: "audio/wav" });
}
