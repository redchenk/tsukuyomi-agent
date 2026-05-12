# Tsukuyomi Space App Platform Builds

This project uses one Vue/Vite app as the shared UI core.

- Web/PWA: Vite build in `dist/`
- Windows/macOS desktop: Tauri in `src-tauri/`
- Android/iOS mobile: Capacitor in `android/` and `ios/`

## Common Commands

```bash
npm install
npm run build
```

Local test artifacts are collected in `artifacts/` when built manually.

GitHub Actions also builds and uploads artifacts for Web, Android, macOS, Windows and the generated iOS Xcode project. Open the `Build Artifacts` workflow on GitHub and download the artifacts from a run.

## Desktop: Windows and macOS

Desktop packaging uses Tauri 2.

```bash
npm run desktop:dev
npm run desktop:build
```

Requirements:

- Rust toolchain from rustup
- macOS builds require Xcode/Command Line Tools
- Windows builds should be produced on Windows, or in a Windows CI runner
- macOS `.app`/`.dmg` should be produced on macOS

Current local blocker:

- Rust/Cargo are installed.
- Cargo dependency download uses the project-local `.cargo/config.toml` mirror.
- macOS linking is blocked until the Xcode license is accepted with `sudo xcodebuild -license accept`.

## Android

Android packaging uses Capacitor.

```bash
npm run android:sync
npm run android:build:debug
npm run android:build:release
npm run android:open
```

Then build APK/AAB from Android Studio or Gradle.

Requirements:

- Android Studio
- Android SDK
- JDK 21 is already available locally

Current local status:

- The `android/` project has been generated.
- `npm run android:sync` succeeds.
- Gradle wrapper is installed and runnable.
- A project-local Android SDK can be placed in `.android-sdk/`.
- `android/local.properties` should point to that SDK on local machines and is intentionally gitignored.
- `assembleDebug` and `assembleRelease` have been verified locally after installing SDK API 35/build-tools.

## iOS

iOS packaging uses Capacitor.

```bash
npm run mobile:add:ios
npm run ios:sync
npm run ios:open
```

Requirements:

- Full Xcode installation
- Xcode license accepted
- CocoaPods
- Apple Developer account for device signing and App Store/TestFlight builds

Current local blocker:

- CocoaPods installation is blocked until the Xcode license is accepted with `sudo xcodebuild -license accept`.
- The `ios/` project has not been generated yet because Capacitor requires CocoaPods during `cap add ios`.

## Release Notes

Capacitor is pinned to 7.6.3 because the current local Node runtime is 20.20.2. Capacitor 8 requires Node 22 or newer. Upgrade Node first before moving Capacitor to 8.x.
