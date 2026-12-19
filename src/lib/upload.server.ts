import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CHUNK_SIZE, MAX_FILE_BYTES, sizeError } from "./transcriptionUpload.ts";

type Job = {
  dir: string; size: number; written: number; seconds: number; count: number;
  touched: number; busy: boolean; cancel: AbortController;
};
const jobs = new Map<string, Job>();
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function dispose(id: string, job: Job) {
  job.cancel.abort();
  if (job.busy) return;
  jobs.delete(id);
  await rm(job.dir, { recursive: true, force: true }).catch(() => {});
}

async function convert(job: Job, signal: AbortSignal) {
  const local = join(process.cwd(), ".output", "server", "ffmpeg");
  const bin = process.env.FFMPEG_PATH || (existsSync(local) ? local : "ffmpeg");
  // Reset timestamps and align audio packets to 100 ms so cuts are sample-exact.
  await promisify(execFile)(bin, [
    "-nostdin", "-v", "error", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,ogg,flac,matroska,webm,aac,asf,avi",
    "-threads", "1", "-i", "input", "-map", "0:a:0", "-vn", "-map_metadata", "-1",
    "-af", "aresample=16000,asetnsamples=n=1600:p=0,asetpts=N/SR/TB",
    "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-t", "43201",
    "-f", "segment", "-segment_time", String(job.seconds), "-reset_timestamps", "1", "%05d.wav",
  ], { cwd: job.dir, timeout: 300000, windowsHide: true, signal: AbortSignal.any([signal, job.cancel.signal]) });
  const count = (await readdir(job.dir)).filter(n => n.endsWith(".wav")).length;
  if (!count) throw new Error("empty");
  if (count * job.seconds > 43200) throw new Error("duration");
  await rm(join(job.dir, "input"));
  job.count = count;
}

export async function handleUpload(req: Request) {
  const h = req.headers;
  const action = h.get("x-upload");
  let id = h.get("x-session") || "";
  let job = jobs.get(id);
  if (action === "release") {
    if (job) await dispose(id, job);
    return Response.json({ ok: true });
  }
  const size = Number(h.get("x-size"));
  const offset = Number(h.get("x-offset"));
  const seconds = h.get("x-provider") === "google" ? 30 : 120;
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_BYTES) return fail(sizeError, 413);
  if (action !== "append" && action !== "prepare") return fail("درخواست نامعتبر است.");
  if (!id && offset === 0 && action === "append") {
    if (jobs.size >= 4) return fail("سرور مشغول است. کمی بعد تلاش کنید.", 429);
    id = randomUUID();
    job = { dir: "", size, written: 0, seconds, count: 0, touched: Date.now(), busy: false, cancel: new AbortController() };
    jobs.set(id, job);
    const current = job;
    const timer = setInterval(() => {
      if (!jobs.has(id)) clearInterval(timer);
      else if (Date.now() - current.touched > 30 * 60000) void dispose(id, current);
    }, 60000);
    timer.unref();
  }
  if (!job || job.busy || job.count || job.size !== size || job.seconds !== seconds || job.written !== offset)
    return fail("نشست بارگذاری نامعتبر یا منقضی شده است.", 409);
  job.busy = true;
  try {
    if (!job.dir) job.dir = await mkdtemp(join(tmpdir(), "voicepluss-"));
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
    await convert(job, req.signal);
    return Response.json({ count: job.count, seconds });
  } catch (e) {
    job.cancel.abort();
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
