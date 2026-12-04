export function groqTranscriptionTarget() {
  const relay = process.env.GROQ_RELAY_URL?.trim();
  if (!relay) {
    return {
      url: "https://api.groq.com/openai/v1/audio/transcriptions",
      token: process.env.GROQ_API_KEY?.trim() ?? "",
    };
  }
  const url = new URL(relay);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("GROQ_RELAY_URL must be an HTTPS URL without credentials");
  }
  return { url: url.href, token: process.env.GROQ_RELAY_TOKEN?.trim() ?? "" };
}
