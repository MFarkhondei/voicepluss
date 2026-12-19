import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

export async function convert(job: { dir: string; seconds: number; cancel: AbortController; count: number }, signal: AbortSignal) {
  const local = join(process.cwd(), ".output", "server", "ffmpeg");
  const bin = process.env.FFMPEG_PATH || (existsSync(local) ? local : "ffmpeg");
  // Reset timestamps and align audio packets to 100 ms so cuts are sample-exact.
  await promisify(execFile)(bin, [
    "-y", "-nostdin", "-v", "error", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,ogg,flac,matroska,webm,aac,asf,avi",
    "-threads", "1", "-i", "input", "-map", "0:a:0", "-vn", "-map_metadata", "-1",
    "-af", "aresample=16000,asetnsamples=n=1600:p=0,asetpts=N/SR/TB",
    "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-t", "43201",
    "-f", "segment", "-segment_time", String(job.seconds), "-reset_timestamps", "1", "%05d.wav",
  ], { cwd: job.dir, timeout: 300000, windowsHide: true, signal: AbortSignal.any([signal, job.cancel.signal]) });
  const count = (await readdir(job.dir)).filter(n => n.endsWith(".wav")).length;
  if (!count) throw new Error("empty");
  if (count * job.seconds > 43200) throw new Error("duration");

  job.count = count;
}
