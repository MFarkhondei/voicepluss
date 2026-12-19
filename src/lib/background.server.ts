import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { convert } from "./convert.server.ts";
import { normalizeLanguage, recognize } from "./provider.server.ts";

type Result = Awaited<ReturnType<typeof recognize>>;
type Task = {
  id: string; seconds: number; language: string; count: number; done: number;
  state: "queued" | "running" | "ready" | "failed"; expires?: number;
};
const root = process.env.VOICEPLUSS_QUEUE_DIR || join(tmpdir(), "voicepluss-queue");
const tasks = new Map<string, Task>();
const path = (id: string) => join(root, id);
async function save(task: Task) {
  const name = path(task.id) + ".json";
  await writeFile(name + ".new", JSON.stringify(task), { mode: 0o600 });
  await rename(name + ".new", name);
}

async function run(task: Task) {
  const dir = path(task.id);
  const cancel = new AbortController();
  try {
    if (!task.count) {
      const job = { dir, seconds: task.seconds, count: 0, cancel };
      await convert(job, cancel.signal);
      task.count = job.count;
      await save(task);
    }
    await rm(join(dir, "input"), { force: true });
    const segments: Result["segments"] = [];
    const texts: string[] = [];
    for (let i = 0; i < task.count; i++) {
      const checkpoint = join(dir, i + ".json");
      let result: Result;
      if (i < task.done) {
        result = JSON.parse(await readFile(checkpoint, "utf8"));
      } else {
        const bytes = await readFile(join(dir, String(i).padStart(5, "0") + ".wav"));
        const file = new File([new Uint8Array(bytes)], "part.wav", { type: "audio/wav" });
        for (let attempt = 1; ; attempt++) {
          try {
            result = await recognize(file, task.seconds === 30 ? "google" : "groq", task.language, cancel.signal);
            break;
          } catch (error) {
            if (attempt >= 3 || task.seconds !== 30) throw error;
            await delay(attempt * 1000);
          }
        }
        await writeFile(checkpoint, JSON.stringify(result));
        task.done++;
        await save(task);
      }
      if (result.text) texts.push(result.text);
      const offset = i * task.seconds;
      for (const s of result.segments) segments.push({ ...s, start: s.start + offset, end: s.end + offset });
      if (!result.segments.length && result.text) segments.push({ start: offset, end: offset + (result.duration || task.seconds), text: result.text });
    }
    const text = (texts.join(" ") || segments.map(s => s.text).join(" ")).trim();
    if (!text) throw new Error("empty");
    await writeFile(path(task.id) + ".result", JSON.stringify({ text, segments }), { mode: 0o600 });
    task.state = "ready";
  } catch (error) {
    console.error("Background transcription failed", error instanceof Error ? error.name : "error");
    task.state = "failed";
  }
  task.expires = Date.now() + 86400000;
  await save(task);
  await rm(dir, { recursive: true, force: true });
}

let active = 0;
function drain() {
  for (const task of tasks.values()) {
    if (active >= 2) break;
    if (task.state !== "queued") continue;
    active++;
    task.state = "running";
    void run(task).catch(console.error).finally(() => { active--; drain(); });
  }
}

async function cleanup() {
  for (const [id, task] of tasks) {
    if (!task.expires || task.expires > Date.now()) continue;
    await rm(path(id) + ".result", { force: true });
    await rm(path(id) + ".json", { force: true });
    tasks.delete(id);
  }
}
async function restore() {
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (const name of await readdir(root)) {
    if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
    const task: Task = JSON.parse(await readFile(join(root, name), "utf8"));
    if (name !== task.id + ".json") continue;
    if (task.state === "running") task.state = "queued";
    tasks.set(task.id, task);
  }
  await cleanup();
  drain();
  setInterval(() => void cleanup().catch(console.error), 60000).unref();
}
const ready = restore();
ready.catch(console.error);

export async function enqueue(id: string, dir: string, seconds: number, language: string | null) {
  await ready;
  if ([...tasks.values()].filter(t => !t.expires).length >= 12) return false;
  const task: Task = { id, seconds, language: normalizeLanguage(language), count: 0, done: 0, state: "queued" };
  await rename(dir, path(id));
  try { await save(task); }
  catch (error) { await rename(path(id), dir); throw error; }
  tasks.set(id, task);
  drain();
  return true;
}

export async function backgroundStatus(id: string) {
  await ready;
  const task = tasks.get(id);
  if (!task || (task.expires && task.expires <= Date.now())) return Response.json({ state: "expired" });
  const result = task.state === "ready" ? JSON.parse(await readFile(path(id) + ".result", "utf8")) : {};
  return Response.json({ state: task.state, progress: Math.floor(100 * task.done / (task.count || 1)), ...result },
    { headers: { "Cache-Control": "no-store" } });
}
