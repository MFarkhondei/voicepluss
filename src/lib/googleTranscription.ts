import { execFile } from "node:child_process";

const worker = `
import io
import json
import sys
import speech_recognition as sr

recognizer = sr.Recognizer()
recognizer.operation_timeout = 25
with sr.AudioFile(io.BytesIO(sys.stdin.buffer.read())) as source:
    duration = source.DURATION
    if not 0 < duration <= 31:
        sys.exit(2)
    audio = recognizer.record(source)
try:
    text = recognizer.recognize_google(audio, language=sys.argv[1]).strip()
except sr.UnknownValueError:
    text = ""
print(json.dumps({"text": text, "duration": duration}))
`;

const locales: Record<string, string> = { fa: "fa-IR", en: "en-US", de: "de-DE" };

export async function transcribeWithGoogle(file: File, language: string, signal: AbortSignal) {
  const audio = Buffer.from(await file.arrayBuffer());
  const result = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      process.env.VOICEPLUSS_GOOGLE_PYTHON || "python3",
      ["-c", worker, locales[language] ?? "fa-IR"],
      { signal, timeout: 35_000, maxBuffer: 64 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) {
          console.error("[google-transcribe] worker failed:", error.code ?? error.name);
          reject(new Error("تبدیل صوت با Google انجام نشد. دسترسی سرویس و نصب SpeechRecognition را بررسی کنید."));
        } else {
          resolve(stdout);
        }
      },
    );
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(audio);
  });
  const { text, duration } = JSON.parse(result) as { text: string; duration: number };
  return { text, duration, segments: text ? [{ start: 0, end: duration, text }] : [] };
}
