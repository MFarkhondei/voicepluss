import { timingSafeEqual } from 'node:crypto';

export async function POST(request) {
  const { GROQ_API_KEY, VOICEPLUSS_RELAY_TOKEN } = process.env;
  if (!GROQ_API_KEY || !VOICEPLUSS_RELAY_TOKEN) {
    return Response.json({ error: 'Relay is not configured' }, { status: 503 });
  }

  const expected = Buffer.from(`Bearer ${VOICEPLUSS_RELAY_TOKEN}`);
  const provided = Buffer.from(request.headers.get('authorization') ?? '');
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data;/i.test(contentType) || !request.body) {
    return Response.json({ error: 'Expected multipart audio' }, { status: 415 });
  }

  try {
    const result = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${GROQ_API_KEY}`, 'content-type': contentType },
      body: request.body,
      duplex: 'half',
      redirect: 'error',
      signal: AbortSignal.timeout(45_000),
    });
    return new Response(result.body, {
      status: result.status,
      headers: {
        'content-type': result.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return Response.json({ error: 'Groq request failed' }, { status: 502 });
  }
}
