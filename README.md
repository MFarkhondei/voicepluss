# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Audio transcription

For audio transcription, select **Groq (Whisper)** or **Google Speech Recognition**
under the output language. Groq uses `GROQ_API_KEY`.
Google uses Python's `SpeechRecognition.recognize_google` without a Gemini key.
On the Node server, install `SpeechRecognition` in a Python virtual environment
and set `VOICEPLUSS_GOOGLE_PYTHON` to that environment's Python executable.
The selected provider receives the audio. For Google, subtitle times describe
the 30-second chunks rather than individual phrases.

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
