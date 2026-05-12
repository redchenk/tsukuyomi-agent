# Tsukuyomi Space App

Standalone Room AI Agent app extracted from `tsukuyomi-space`.

## Current Scope

- Vue 3 + Vite standalone web/PWA shell
- Room page and Room settings page
- Live2D runtime and Tsukimi Yachiyo model assets
- Browser-local settings, profile, notes, chat history, knowledge base and memories
- Browser-direct LLM/MCP/TTS settings, including provider TTS and local GPT-SoVITS
- App-owned Hermes Agent runtime for planning, tools, web/vision and other agent tasks, with frontend fallback
- Browser-direct Open-Meteo room weather fallback

## Development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5174/`.

The app uses hash routing (`/#/settings`) so it can run from static hosts without server rewrites.

## Build

```bash
npm run build
```

## Hermes Agent Runtime

The app keeps normal chat, Live2D, desktop pet, TTS playback and TTS provider/local GPT-SoVITS in the frontend path. Agent-class tasks are routed to Hermes when it is available; otherwise the app falls back to the existing frontend chat flow.

Desktop builds manage Hermes through Tauri commands:

- Config is written under the app data directory in `tsukuyomi-agent/agent-config.json`.
- The runtime first looks for a bundled `hermes-agent/hermes` binary in the app resources, then an app-owned install under the app data directory, then falls back to automatically installing Hermes from the official installer.
- Hermes is started with the gateway runtime and the same LLM provider API values saved in Room Settings. TTS playback still stays in the app, including local GPT-SoVITS.
- Stopping or cleaning Hermes only touches app-owned runtime data, not saved LLM/TTS settings.
- For offline-ready installers, run `scripts/prepare-hermes-runtime.sh` before packaging so `vendor/hermes-agent/runtime/` is bundled into the desktop app resources.

## Installable Apps

Platform packaging is configured in [PLATFORMS.md](./PLATFORMS.md).

- `npm run desktop:build` builds Windows/macOS desktop packages with Tauri.
- `npm run android:sync` syncs the Android project for Android Studio/Gradle.
- `npm run android:build:debug` builds an installable Android debug APK.
- `npm run ios:sync` syncs the iOS project after Xcode/CocoaPods are available.
- GitHub Actions `Build Artifacts` publishes Web, Android, macOS, Windows and iOS-project artifacts.

## Next Targets

- Install local Rust/Cargo, Android SDK and CocoaPods/Xcode so native packages can be produced.
- Add signed/notarized macOS and signed Windows builds for public distribution.
- Trim Live2D assets before publishing installable builds.
