# Tsukuyomi Space App

`tsukuyomi-agent` 是从 `tsukuyomi-space` 的 Room 页面独立出来的全平台 AI 伴随应用。项目目标是让八千代在桌面、移动端和 Web 中都能保持一致体验：Live2D 互动、聊天、TTS、记忆、知识库、桌宠模式，以及可选的 Hermes Agent 深度能力。

## 核心功能

- 全平台应用：支持 Web/PWA、macOS、Windows、Android、iOS 构建。
- Room 体验：保留 Room 页面、Room Setting、Live2D、天气、用户资料、便签、知识库、记忆与聊天历史。
- 桌宠模式：桌面端可将 Live2D 变成可拖动桌宠，保留文本输入、LLM 回复和 TTS 播放能力。
- TTS：支持服务商 TTS，也支持本地 GPT-SoVITS 接口。
- 八千代灵魂：可在用户长时间未操作时主动关怀；识别低落情绪时优先安慰，并可播放本地合成的舒缓背景音。
- Hermes Agent：将计划、工具调用、记忆整理、Web/Vision 等 agent 类任务交给 Hermes；普通聊天仍可由前端直接调用 LLM。

## 安全与隐私

应用默认遵循本地优先原则，用户配置和 Room 数据保存在本机。Hermes 只接收必要的上下文和允许范围内的任务。

- 电脑操控能力默认关闭，需要用户在设置中主动开启。
- 内置安全白名单限制 Hermes 可执行的任务范围，减少误操作风险。
- 简单对话、TTS 播放、Live2D 和桌宠交互不依赖 Hermes，Hermes 不可用时应用仍可正常使用。
- TTS 设置继续独立保留，服务商模式和本地 GPT-SoVITS 模式不会被 Hermes 接管。

## Hermes 集成

桌面端通过 Tauri 管理应用自有的 Hermes runtime：

- 配置文件写入应用数据目录下的 `tsukuyomi-agent/agent-config.json`。
- 启动时优先使用应用自有 Hermes，其次使用安装包内 bundled runtime，必要时再尝试自动安装。
- Hermes 会读取 Room Setting 中保存的 LLM 服务商、API Key、Base URL 和模型配置。
- 设置页提供 Hermes 状态查看、启动、停止、清理和一键更新能力。
- 停止或清理 Hermes 只影响应用自有 runtime，不会删除用户保存的 LLM/TTS 设置。

如需制作离线可体验的桌面安装包，请先准备 Hermes runtime：

```bash
./scripts/prepare-hermes-runtime.sh
```

## 开发

```bash
npm install
npm run dev
```

默认开发地址：

```text
http://127.0.0.1:5174/
```

项目使用 hash routing，例如 `/#/settings`，因此可以部署到普通静态站点，不要求服务器配置 history fallback。

## 构建

```bash
npm run build
```

桌面端：

```bash
npm run desktop:build
```

macOS 拖拽安装 DMG：

```bash
npm run desktop:build:mac-dmg
```

Android：

```bash
npm run android:sync
npm run android:build:debug
```

iOS：

```bash
npm run ios:sync
```

## 发布产物

GitHub Actions 中的 `Build Artifacts` 会在推送 `main` 后自动构建并更新 Release，包含：

- Web dist zip
- Android debug APK
- Android release unsigned APK
- macOS aarch64 DMG
- Windows setup EXE
- iOS unsigned IPA
- iOS Xcode project zip

注意：Android release APK 和 iOS IPA 均为未签名构件，正式安装或分发前需要按平台要求签名。
