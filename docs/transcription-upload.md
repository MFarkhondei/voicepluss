# Large transcription uploads

The main page posts sequential 768 KiB slices to /api/transcribe. Files over 24 MiB go to the server for audio extraction, including the original video if selected. Each file is limited to 500 MiB. Server conversion accepts up to 12 hours and has a five-minute timeout. Groq parts are 120 seconds and Google parts are 30 seconds.

Use a single Node process with a writable temporary directory and FFmpeg on PATH or set FFMPEG_PATH. The production workflow copies the bundled binary into .output/server under the app working directory. Allow the preparation request five minutes at the reverse proxy. Keep existing multipart limits for small files. Up to four sessions can run per process. Reserve approximately 2 GiB of temporary storage per session. Sessions expire after 30 minutes idle. Clean stale voicepluss-* job directories after an abnormal process exit when no jobs are running.

Run node tests/upload.mjs with Node 24 and FFmpeg. Set TEST_500=1 to pad the AAC sample to exactly 500 MiB. The tests call the upload handler locally without contacting transcription providers.
