# Cloud Run relay for Groq

Deploy this directory as a standalone Cloud Run service in a billing-enabled
project. Create separate Secret Manager entries for the existing Groq key
and a random relay token. Grant the runtime service account access to only
those two secrets. Then deploy from this directory:

```sh
gcloud run deploy voicepluss-groq-relay --source . \
  --project PROJECT_ID --region REGION --service-account RUNTIME_SERVICE_ACCOUNT \
  --allow-unauthenticated --timeout 200s \
  --set-secrets GROQ_API_KEY=GROQ_SECRET:1,GROQ_RELAY_TOKEN=RELAY_SECRET:1
```

The public ingress uses a relay token checked by the app. The only supported
route is `POST /transcribe`. It forwards audio to Groq's transcription endpoint.

After deploying this repository's updated VoicePluss build, put
`GROQ_RELAY_URL=https://SERVICE_HOST/transcribe` and the matching
`GROQ_RELAY_TOKEN` in `/etc/voicepluss.env` and restart `voicepluss.service`.
Keep `GROQ_API_KEY` in the VoicePluss environment for other Groq features.
Check `/api/health`, then try a short spoken clip. Remove the two relay settings
and restart VoicePluss to return to direct transcription.
