import { createFileRoute } from "@tanstack/react-router";
import { handleUpload, readPart } from "../../lib/upload.server";
import { transcribeWithGoogle } from "../../lib/googleTranscription";
import { groqTranscriptionTarget } from "../../lib/groqTranscriptionTarget";

const MAX_BYTES = 24 * 1024 * 1024;
import { normalizeLanguage, callGroq } from "../../lib/provider.server";

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (request.headers.has("x-upload")) return handleUpload(request);
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "درخواست نامعتبر است." }, { status: 400 });
        }

        const file = form.has("session")
          ? await readPart(String(form.get("session")), Number(form.get("index")), String(form.get("provider"))).catch(() => null)
          : form.get("file");
        if (!(file instanceof File) || file.size === 0) {
          return Response.json({ error: "فایل صوتی ارسال نشده است." }, { status: 400 });
        }

        if (file.size > MAX_BYTES) {
          return Response.json(
            {
              error:
                "فایل بزرگ‌تر از ۲۴ مگابایت است. لطفاً از نسخهٔ جدید فرانت استفاده کنید تا خودکار تقسیم شود.",
            },
            { status: 400 },
          );
        }

        const provider = form.get("provider") ?? "groq";
        if (provider !== "groq" && provider !== "google") {
          return Response.json({ error: "مدل تبدیل صوت نامعتبر است." }, { status: 400 });
        }
        const apiKey = provider === "groq" ? groqTranscriptionTarget().token : "";
        if (provider === "groq" && !apiKey) {
          return Response.json({ error: "کلید سرویس Groq روی سرور تنظیم نشده است." }, { status: 503 });
        }
        if (provider === "google" && file.size > 1024 * 1024) {
          return Response.json({ error: "بخش صوتی Google بزرگ‌تر از حد مجاز است." }, { status: 413 });
        }
        const model = String(form.get("model") || "whisper-large-v3").trim() || "whisper-large-v3";
        const language = normalizeLanguage(form.get("language"));
        const filename = file.name || "audio.wav";

        try {
          const result = provider === "google"
            ? await transcribeWithGoogle(file, language, request.signal)
            : await callGroq(file, filename, apiKey, model, language);
          return Response.json(result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error("[transcribe]", message);
          // پیام از قبل فارسی/دوستانه است
          return Response.json({ error: message.slice(0, 400) }, { status: 502 });
        }
      },
    },
  },
});
