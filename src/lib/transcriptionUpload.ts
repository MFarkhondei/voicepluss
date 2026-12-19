export const MAX_FILE_BYTES = 500 * 1024 * 1024;
export const CHUNK_SIZE = 768 * 1024;
export const sizeError = "حجم هر فایل باید حداکثر ۵۰۰ مگابایت باشد.";
export type RemotePart = { session: string; index: number; offsetSeconds: number };

export async function uploadFileInChunks(
  file: Blob, provider: "google" | "groq", signal: AbortSignal,
  onProgress: (pct: number) => void, remember: (id: string) => void,
  backgroundLanguage?: string,
): Promise<RemotePart[]> {
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error(sizeError);
  let session = "";
  async function post(action: string, offset: number, body?: Blob) {
    const res = await fetch("/api/transcribe", {
      method: "POST", signal, body,
      headers: {
        "X-Upload": action, "X-Language": backgroundLanguage || "fa", "X-Session": session, "X-Offset": String(offset),
        "X-Size": String(file.size), "X-Provider": provider,
      },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(data?.error || `خطای بارگذاری فایل (${res.status})`);
    return data;
  }
  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    const chunk = file.slice(offset, offset + CHUNK_SIZE);
    const data = await post("append", offset, chunk);
    if (!session) {
      session = data.session;
      remember(session);
    }
    onProgress(Math.floor(100 * (offset + chunk.size) / file.size));
  }
  if (backgroundLanguage) {
    await post("enqueue", file.size);
    return [];
  }
  const { count, seconds } = await post("prepare", file.size);
  return Array.from({ length: count }, (_, index) => ({ session, index, offsetSeconds: index * seconds }));
}

export async function releaseUpload(session: string) {
  await fetch("/api/transcribe", {
    method: "POST", headers: { "X-Upload": "release", "X-Session": session }, keepalive: true,
  }).catch(() => {});
}
