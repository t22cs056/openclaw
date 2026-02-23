# OpenClaw 技術アーキテクチャ全体まとめ

## 目次

1. [プロジェクト概要](#1-プロジェクト概要)
2. [技術スタック](#2-技術スタック)
3. [AIエージェントの作成・実行アーキテクチャ](#3-aiエージェントの作成実行アーキテクチャ)
4. [ツールシステム](#4-ツールシステム)
5. [モデル管理とフェイルオーバー](#5-モデル管理とフェイルオーバー)
6. [セッション管理](#6-セッション管理)
7. [メモリシステム（RAG）](#7-メモリシステムrag)
8. [スキルシステム](#8-スキルシステム)
9. [フックシステム](#9-フックシステム)
10. [チャンネル統合](#10-チャンネル統合)
11. [ゲートウェイアーキテクチャ](#11-ゲートウェイアーキテクチャ)
12. [プラグイン・拡張システム](#12-プラグイン拡張システム)
13. [サンドボックス・セキュリティ](#13-サンドボックスセキュリティ)
14. [ブラウザ自動化](#14-ブラウザ自動化)
15. [TTS（テキスト音声変換）](#15-ttsテキスト音声変換)
16. [ACP（Agent Client Protocol）](#16-acpagent-client-protocol)
17. [Cronスケジューリング](#17-cronスケジューリング)
18. [メディアパイプライン](#18-メディアパイプライン)
19. [ネイティブアプリ（macOS / iOS / Android）](#19-ネイティブアプリmacos--ios--android)
20. [Web UI](#20-web-ui)
21. [ビルドシステム](#21-ビルドシステム)
22. [テスト戦略](#22-テスト戦略)
23. [アーキテクチャ全体図](#23-アーキテクチャ全体図)

---

## 1. プロジェクト概要

**OpenClaw** はパーソナルAIアシスタントプラットフォームです。ユーザーが日常的に使うメッセージングチャンネル（WhatsApp、Telegram、Slack、Discord、Signal、iMessage など）上でAIアシスタントとして機能し、コーディング、ブラウザ操作、メモリ管理、スケジューリングなど多様なタスクを自律的に実行します。

- **ライセンス**: MIT
- **ランタイム**: Node.js 22+
- **パッケージマネージャ**: pnpm（Bunも部分的にサポート）
- **言語**: TypeScript（ESM）

---

## 2. 技術スタック

### コア言語・ランタイム

| 技術 | 用途 |
|---|---|
| **TypeScript (ESM)** | メインコードベース全体 |
| **Node.js 22+** | 本番ランタイム |
| **Bun** | TypeScript直接実行（開発・テスト時） |
| **Swift** | macOS / iOS ネイティブアプリ |
| **Kotlin** | Android ネイティブアプリ |

### 主要ライブラリ・フレームワーク

| ライブラリ | バージョン | 役割 |
|---|---|---|
| `@mariozechner/pi-agent-core` | 0.52.8 | エージェントコア（ツール定義、セッション管理、メッセージループ） |
| `@mariozechner/pi-ai` | 0.52.8 | AI通信レイヤー（Anthropic / OpenAI / Google 等のLLM APIクライアント） |
| `@mariozechner/pi-coding-agent` | 0.52.8 | コーディングツール（ファイルread/write/edit、bash実行） |
| `@mariozechner/pi-tui` | 0.52.8 | ターミナルUI |
| `@sinclair/typebox` | 0.34.48 | JSONスキーマ定義（ツールパラメータ型定義） |
| `zod` | ^4.3.6 | スキーマバリデーション（設定ファイル等） |
| `@whiskeysockets/baileys` | 7.0.0-rc.9 | WhatsApp Web接続（Baileys） |
| `grammy` | ^1.39.3 | Telegram Bot API |
| `@buape/carbon` | beta | Discord Bot |
| `@slack/bolt` + `@slack/web-api` | ^4.6.0 / ^7.13.0 | Slack Socket Mode / Web API |
| `@larksuiteoapi/node-sdk` | ^1.58.0 | Feishu（飛書）/ Lark 連携 |
| `@line/bot-sdk` | ^10.6.0 | LINE Bot |
| `playwright-core` | 1.58.2 | ブラウザ自動化（Chromium制御） |
| `express` | ^5.2.1 | HTTPサーバー（ブラウザ制御API） |
| `hono` | 4.11.8 | 軽量HTTPフレームワーク（ゲートウェイHTTP） |
| `ws` | ^8.19.0 | WebSocket通信（ゲートウェイ・クライアント間） |
| `sqlite-vec` | 0.1.7-alpha.2 | SQLiteベクトル拡張（メモリ検索用埋め込みベクトルDB） |
| `sharp` | ^0.34.5 | 画像処理（リサイズ、フォーマット変換） |
| `@agentclientprotocol/sdk` | 0.14.1 | Agent Client Protocol対応 |
| `@homebridge/ciao` | ^1.3.4 | mDNS/Bonjourディスカバリ |
| `croner` | ^10.0.1 | Cronスケジューリング |
| `jiti` | ^2.6.1 | 動的TypeScript/ESMロード（プラグインローダー） |
| `chokidar` | ^5.0.0 | ファイル変更監視 |
| `node-edge-tts` | ^1.2.10 | Microsoft Edge TTS |
| `@lydell/node-pty` | 1.2.0-beta.3 | 仮想端末（PTY）サポート |
| `@mozilla/readability` | ^0.6.0 | Webページ本文抽出 |
| `linkedom` | ^0.18.12 | サーバーサイドDOM |
| `commander` | ^14.0.3 | CLIフレームワーク |
| `@clack/prompts` | ^1.0.0 | CLIプロンプトUI |
| `undici` | ^7.21.0 | HTTP/2クライアント |
| `pdfjs-dist` | ^5.4.624 | PDF解析 |

### 開発・ビルドツール

| ツール | 役割 |
|---|---|
| `tsdown` / `rolldown` | TypeScriptバンドラー（ビルド） |
| `vitest` | テストフレームワーク（V8カバレッジ 70%閾値） |
| `oxlint` | リンター |
| `oxfmt` | フォーマッター |
| `tsx` | TypeScript直接実行（スクリプト用） |
| `typescript` | ^5.9.3 型チェック |
| `@typescript/native-preview` | 7.0.0-dev（tsgo: 高速型チェッカー） |

---

## 3. AIエージェントの作成・実行アーキテクチャ

### 概要

OpenClawのAIエージェントは **Pi Embedded Agent** アーキテクチャに基づいています。`@mariozechner/pi-agent-core` と `@mariozechner/pi-ai` ライブラリがエージェントの基盤を提供し、OpenClaw側で拡張しています。

### エージェント実行フロー

```
ユーザーメッセージ
    │
    ▼
┌──────────────────────┐
│  runEmbeddedPiAgent  │  ← src/agents/pi-embedded-runner/run.ts
│  (メインエントリ)      │
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  コマンドキュー制御    │  ← セッションレーン + グローバルレーン
│  (並行実行防止)        │     同一セッションへの並行書き込みを防止
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  モデル解決           │  ← プロバイダー + モデルID → resolveModel()
│  (認証プロファイル)     │     デフォルト: anthropic / claude-opus-4-6
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  システムプロンプト構築 │  ← src/agents/system-prompt.ts
│  (ID + スキル + メモリ  │     Identity, Skills, Memory, Tooling,
│   + ワークスペース情報) │     Workspace, Runtime 各セクション
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  ツールアセンブル       │  ← src/agents/pi-tools.ts
│  (多層ポリシー適用)     │     コーディングツール + シェルツール
│                        │     + ブラウザ + メッセージング + プラグイン
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  LLM API呼び出し      │  ← pi-ai ライブラリ経由
│  (ストリーミング)       │     Anthropic / OpenAI / Google / Bedrock 等
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  subscribeEmbedded    │  ← src/agents/pi-embedded-subscribe.ts
│  PiSession            │     ストリーミングイベントハンドリング
│  (応答処理)            │     ブロック分割・チャンク送信・ツール実行
└──────────────────────┘
```

### マルチエージェント

- **サブエージェント**: メインエージェントが `sessions_spawn` ツールで子エージェントを起動可能
- **エージェントID**: 各エージェントは固有IDを持ち、個別の設定・ツールポリシー・ワークスペースを保有
- **エージェントレジストリ**: `src/agents/subagent-registry.ts` で管理

### 認証プロファイルローテーション

```
┌───────────────────────────┐
│  Auth Profiles Manager     │ ← src/agents/auth-profiles.ts
│  ┌─────────────────────┐  │
│  │ Profile A (OAuth)    │  │ ← クールダウン・フェイルオーバー制御
│  │ Profile B (API Key)  │  │
│  │ Profile C (CLI)      │  │
│  └─────────────────────┘  │
│  順序: lastUsed → 明示     │
│  フォールバック: 自動ローテ  │
└───────────────────────────┘
```

---

## 4. ツールシステム

エージェントが利用できるツールは多層構造で構成されています。

### コーディングツール（pi-coding-agent由来）

| ツール | 説明 |
|---|---|
| `read_file` | ファイル読み取り（サンドボックス時は `container_read_file`） |
| `write_file` | ファイル書き込み |
| `edit_file` | ファイル編集（差分ベース） |
| `apply_patch` | OpenAIモデル用パッチ適用 |

### シェル実行ツール（bash-tools）

| ツール | 説明 |
|---|---|
| `exec` | シェルコマンド実行（PTYサポート、承認制御、セキュリティブロックリスト） |
| `process` | 長時間実行プロセス管理（stdin送信、出力tail、終了待機） |

### OpenClaw固有ツール（openclaw-tools）

| カテゴリ | ツール例 |
|---|---|
| ブラウザ | ページ操作、スクリーンショット、フォーム入力 |
| メッセージング | チャンネルへのメッセージ送信 |
| セッション | セッション管理・サブエージェント起動 |
| カメラ | デバイスカメラからの画像取得 |
| ゲートウェイ | ゲートウェイRPC連携 |
| メモリ | `memory_search` / `memory_get` |
| チャンネル固有 | ログイン等のチャンネル操作 |

### ツールポリシー（多層フィルタリング）

```
ツール定義
    │
    ▼
プロファイルポリシー → プロバイダーポリシー → グローバルポリシー
    │
    ▼
エージェント固有ポリシー → グループポリシー（チャンネル・スレッド単位）
    │
    ▼
サンドボックスポリシー → サブエージェントポリシー → オーナー専用ポリシー
    │
    ▼
最終的なツールセット（スキーマ正規化・フック・中断制御でラップ）
```

---

## 5. モデル管理とフェイルオーバー

### 対応プロバイダー

| プロバイダー | 認証方式 |
|---|---|
| **Anthropic** | OAuth (Pro/Max) / API Key |
| **OpenAI** | OAuth (ChatGPT/Codex) / API Key |
| **Google (Gemini)** | API Key / Gemini CLI Auth / Antigravity Auth |
| **AWS Bedrock** | AWS SDK認証 |
| **GitHub Copilot** | Copilot Token |
| **Ollama** | ローカル（API不要） |
| **z.ai / xAI** | API Key |
| **MiniMax** | Portal OAuth |
| **Qwen** | Portal OAuth |
| **Chutes** | OAuth |
| **Venice** | API Key |
| **OpenCode/Zen** | API Key |

### デフォルトモデル

- **プロバイダー**: `anthropic`
- **モデル**: `claude-opus-4-6`
- **コンテキストウィンドウ**: 200,000トークン

### フェイルオーバー機構

1. 認証エラー → 別の認証プロファイルにローテーション
2. 課金エラー / レート制限 → クールダウン後リトライ
3. コンテキストオーバーフロー → コンパクション実行後リトライ
4. コンパクション失敗 → thinkingレベル降格でリトライ
5. 全プロファイル失敗 → フォールバックモデルに切り替え

---

## 6. セッション管理

### セッションキー構造

```
<チャンネルID>:<チャットID>:<エージェントID>
例: whatsapp:+1234567890:default
```

### データ永続化

- セッション履歴: `~/.openclaw/agents/<agentId>/sessions/*.jsonl`（JSONLines形式）
- レーンキュー制御: 同一セッションへの並行書き込み防止
- セッション修復: `session-file-repair.ts` / `session-transcript-repair.ts`
- 書き込みロック: `session-write-lock.ts`

### セッション機能

- **コンパクション**: 長い会話履歴を要約して圧縮（`compaction.ts`）
- **モデルオーバーライド**: セッション毎にモデルを切り替え可能
- **Thinkingレベルオーバーライド**: セッション毎に推論深度を調整
- **送信ポリシー**: セッション毎のメッセージ送信制御
- **トランスクリプトイベント**: セッション変更のイベント通知

---

## 7. メモリシステム（RAG）

SQLite + sqlite-vecを使った本格的なRAG（検索拡張生成）パイプラインを実装しています。

### アーキテクチャ

```
メモリファイル（Markdown）
    │
    ▼
┌──────────────────────────┐
│  MemoryManager            │ ← src/memory/manager.ts
│  ┌──────────────────────┐│
│  │ チャンク分割          ││ ← マークダウンをトークンベースで分割
│  │ (オーバーラップ付き)   ││
│  └──────────┬───────────┘│
│             ▼             │
│  ┌──────────────────────┐│
│  │ 埋め込みベクトル生成   ││ ← OpenAI / Voyage / Gemini 対応
│  │ (バッチ処理)          ││
│  └──────────┬───────────┘│
│             ▼             │
│  ┌──────────────────────┐│
│  │ SQLite + sqlite-vec   ││ ← ベクトルDB + FTS全文検索
│  │ chunks_vec (ベクトル)  ││     ハイブリッド検索
│  │ chunks_fts (全文検索)  ││
│  │ embedding_cache       ││ ← 埋め込みキャッシュ
│  └──────────────────────┘│
└──────────────────────────┘
```

### 検索フロー

1. **ベクトル検索**: クエリの埋め込みベクトルとの類似度検索
2. **FTS検索**: BM25ランキングによるキーワード全文検索
3. **ハイブリッドマージ**: 両結果の統合・スコアリング
4. **ファイル変更監視**: `chokidar` でメモリファイルの変更を検知し自動再インデックス

---

## 8. スキルシステム

### 概要

スキルはマークダウンファイル（`SKILL.md`）として定義され、エージェントに特定のタスクの実行手順を教えます。

### スキルの種類

| 種類 | 配置場所 |
|---|---|
| バンドルスキル | `src/agents/skills/bundled/` |
| ワークスペーススキル | ユーザー定義（プロジェクト内） |
| プラグインスキル | 拡張機能から提供 |

### スキル定義（YAML frontmatter）

```yaml
---
name: "スキル名"
description: "説明"
command: "/my-command"
install:
  - type: brew
    package: some-tool
eligibility:
  os: [darwin, linux]
  binary: some-tool
---

# 手順

1. ...
2. ...
```

### インストーラー

- `brew`（Homebrew）
- `node`（npm/pnpm パッケージ）
- `go`（Goパッケージ）
- `uv`（Pythonパッケージ）
- `download`（バイナリダウンロード）

---

## 9. フックシステム

### イベントタイプ

| イベント | タイミング |
|---|---|
| `session_start` | セッション開始時 |
| `session_end` | セッション終了時 |
| `message_received` | メッセージ受信時 |
| `message_sent` | メッセージ送信時 |

### フック定義

- マークダウンファイルとして定義（frontmatterでイベント指定）
- イベント発火時にハンドラが実行され、返信メッセージを追加可能
- プラグインからもフック登録が可能
- Gmail連携フック（`gmail.ts`）: メール受信/送信時のフック

---

## 10. チャンネル統合

### コアチャンネル（組み込み）

| チャンネル | ライブラリ | ディレクトリ |
|---|---|---|
| **WhatsApp** | `@whiskeysockets/baileys` | `src/web/` (Baileys Web) |
| **Telegram** | `grammy` | `src/telegram/` |
| **Discord** | `@buape/carbon` | `src/discord/` |
| **Slack** | `@slack/bolt` | `src/slack/` |
| **Signal** | signal-utils | `src/signal/` |
| **iMessage** | ネイティブ連携 | `src/imessage/` |
| **LINE** | `@line/bot-sdk` | `src/line/` |

### 拡張チャンネル（プラグイン）

| チャンネル | ディレクトリ |
|---|---|
| Microsoft Teams | `extensions/msteams/` |
| Matrix | `extensions/matrix/` |
| Zalo | `extensions/zalo/` |
| Zalo Personal | `extensions/zalouser/` |
| BlueBubbles | `extensions/bluebubbles/` |
| Google Chat | `extensions/googlechat/` |
| Feishu / Lark | `extensions/feishu/` |
| Mattermost | `extensions/mattermost/` |
| Nextcloud Talk | `extensions/nextcloud-talk/` |
| Nostr | `extensions/nostr/` |
| Twitch | `extensions/twitch/` |
| Tlon | `extensions/tlon/` |
| Voice Call | `extensions/voice-call/` |

### チャンネルプラグインアダプタ

各チャンネルは以下のアダプタインターフェースを実装します：

- `ChannelMessagingAdapter` — メッセージ送受信
- `ChannelPairingAdapter` — ペアリング/QRコード
- `ChannelOutboundAdapter` — 発信メッセージ
- `ChannelStatusAdapter` — 接続状態
- `ChannelGatewayAdapter` — ゲートウェイ連携
- `ChannelConfigAdapter` — 設定管理
- `ChannelAuthAdapter` — 認証
- `ChannelStreamingAdapter` — ストリーミング返信
- `ChannelThreadingAdapter` — スレッド管理
- `ChannelGroupAdapter` — グループ管理
- `ChannelSecurityAdapter` — セキュリティ制御

---

## 11. ゲートウェイアーキテクチャ

ゲートウェイはOpenClawの中核コントロールプレーンです。

### 構成

```
┌─────────────────────────────────────────────┐
│              Gateway Server                  │
│  ┌─────────────────────────────────────────┐│
│  │ WebSocket + HTTP (hono/express)          ││
│  │ バインドモード: loopback/lan/tailnet/auto ││
│  └──────────┬──────────────────────────────┘│
│             │                                │
│  ┌──────────▼──────────────────────────────┐│
│  │ サブシステム                              ││
│  │                                          ││
│  │ • チャンネル接続管理 (server-channels)     ││
│  │ • エージェントイベント (server-node-events) ││
│  │ • ノードレジストリ (node-registry)        ││
│  │ • 実行承認管理 (exec-approval-manager)    ││
│  │ • Cronスケジューラ (server-cron)          ││
│  │ • プラグインローダー (server-plugins)      ││
│  │ • モデルカタログ (server-model-catalog)    ││
│  │ • mDNSディスカバリ (@homebridge/ciao)     ││
│  │ • Tailscale公開 (server-tailscale)        ││
│  │ • Control UI配信 (control-ui)             ││
│  │ • 設定ホットリロード (config-reload)       ││
│  │ • ヘルスチェック (probe)                   ││
│  │ • OpenAI互換HTTP (openai-http)            ││
│  │ • Open Responses HTTP (openresponses-http)││
│  └──────────────────────────────────────────┘│
└─────────────────────────────────────────────┘
```

### デーモン化

- **macOS**: launchd ユーザーサービス（メニューバーアプリ経由）
- **Linux**: systemd ユーザーサービス
- `openclaw onboard --install-daemon` で自動インストール

---

## 12. プラグイン・拡張システム

### プラグインレジストリ

`PluginRegistry`（グローバルシングルトン）が以下を管理：

| スロット | 説明 |
|---|---|
| `plugins` | 登録済みプラグイン一覧 |
| `tools` | プラグイン提供ツール |
| `hooks` | フック登録 |
| `typedHooks` | 型付きフック |
| `channels` | チャンネルプラグイン |
| `providers` | AIプロバイダープラグイン |
| `rpcHandlers` | ゲートウェイRPCハンドラ |
| `httpMiddleware` / `httpRoutes` | HTTP拡張 |
| `cliCommands` | CLI拡張コマンド |
| `services` | バックグラウンドサービス |
| `commandDefs` | コマンド定義 |
| `diagnostics` | 診断情報 |

### プラグインのロード

1. `extensions/` ディレクトリにワークスペースパッケージとして配置
2. `npm install --omit=dev` で依存をインストール
3. `jiti` で動的にTypeScript/ESMモジュールをロード
4. `openclaw/plugin-sdk` からエクスポートされたSDK APIを利用

### 主要な拡張プラグイン

| プラグイン | 機能 |
|---|---|
| `copilot-proxy` | GitHub Copilot Proxy認証 |
| `diagnostics-otel` | OpenTelemetry診断 |
| `llm-task` | LLMタスク実行 |
| `lobster` | UIテーマ・表示 |
| `memory-core` | メモリコア |
| `memory-lancedb` | LanceDBベースのメモリ |
| `open-prose` | 文章生成 |
| `google-antigravity-auth` | Google認証 |
| `google-gemini-cli-auth` | Gemini CLI認証 |
| `minimax-portal-auth` | MiniMax認証 |
| `qwen-portal-auth` | Qwen認証 |

---

## 13. サンドボックス・セキュリティ

### Dockerコンテナサンドボックス

```
┌────────────────────────────────┐
│  ホストマシン                    │
│                                 │
│  ┌────────────────────────────┐ │
│  │  Docker Container          │ │
│  │  ┌──────────────────────┐  │ │
│  │  │ エージェント実行       │  │ │
│  │  │ (隔離された環境)       │  │ │
│  │  │                       │  │ │
│  │  │ • ファイルシステム隔離  │  │ │
│  │  │ • ネットワーク制御      │  │ │
│  │  │ • ツール制限            │  │ │
│  │  └──────────────────────┘  │ │
│  └────────────────────────────┘ │
└────────────────────────────────┘
```

### セキュリティ機能

| 機能 | 説明 |
|---|---|
| **コンテナ隔離** | セッション毎にDockerコンテナを起動 |
| **スコープ制御** | `shared`（全セッション共有）/ セッション毎隔離 |
| **ワークスペースアクセス** | `ro`（読み取り専用）/ `rw`（読み書き可能） |
| **ブラウザサンドボックス** | サンドボックス内ブラウザ |
| **ツールポリシー** | サンドボックス内で許可されるツール制限 |
| **exec セキュリティ** | `LD_PRELOAD` / `DYLD_INSERT_LIBRARIES` 等の危険な環境変数をブロック |
| **実行承認制御** | 安全でないコマンドの実行前承認 |
| **安全バイナリリスト** | 承認不要のコマンドホワイトリスト |
| **コンテナプルーニング** | 古いコンテナの自動削除 |

---

## 14. ブラウザ自動化

### Playwrightベースの自動化レイヤー

```
src/browser/
├── pw-session.ts          # ブラウザセッション管理
├── pw-ai.ts / pw-ai-module.ts  # AIベースの要素認識
├── pw-tools-core.ts       # コアツール（スクリーンショット、インタラクション等）
├── pw-role-snapshot.ts    # アクセシビリティツリースナップショット
├── cdp.ts                 # Chrome DevTools Protocol直接通信
├── extension-relay.ts     # Chrome拡張リレー
├── chrome.ts              # Chrome管理（プロファイル、実行ファイル検出）
├── profiles-service.ts    # 複数ブラウザプロファイル管理
├── server.ts              # ブラウザ制御REST API (Express)
└── bridge-server.ts       # ブリッジサーバー
```

### 機能

- **ページ操作**: ナビゲーション、クリック、入力、スクロール
- **スクリーンショット**: ページ全体 / 要素指定
- **ダウンロード管理**: ファイルダウンロードの監視・保存
- **ストレージ操作**: Cookie、LocalStorage等
- **トレース**: Playwrightトレースの記録・取得
- **AIモジュール**: AIベースの要素認識・操作
- **アクセシビリティスナップショット**: ページのアクセシビリティツリー取得

---

## 15. TTS（テキスト音声変換）

### 対応プロバイダー

| プロバイダー | デフォルトモデル/音声 |
|---|---|
| **Edge TTS** | `en-US-MichelleNeural`（Microsoft Edge TTS） |
| **OpenAI** | `gpt-4o-mini-tts` / `alloy` |
| **ElevenLabs** | `eleven_multilingual_v2` / `pMsXgVXv3BLzUgSXRplE` |

### 機能

- 長文テキストの自動要約後にTTS変換
- チャンネル毎のTTSモード設定
- 音声ファイルフォーマット変換対応

---

## 16. ACP（Agent Client Protocol）

### 概要

ACPは外部クライアント（IDEプラグイン等）からOpenClawエージェントを利用するためのプロトコルです。

```
外部ACPクライアント（IDE等）
    │  stdin/stdout ndJSON
    ▼
┌──────────────────────┐
│  ACP Server           │ ← src/acp/server.ts
│  (translator.ts)      │    ACPメッセージ ⇄ ゲートウェイイベント
└──────┬───────────────┘
       │ WebSocket
       ▼
┌──────────────────────┐
│  Gateway Server       │
└──────────────────────┘
```

- `@agentclientprotocol/sdk` を使用
- stdin/stdout の ndJSON ストリームで通信
- セッション管理用のインメモリストア

---

## 17. Cronスケジューリング

- **ライブラリ**: `croner`
- **機能**:
  - 時間指定のエージェント自動実行
  - 定期的なタスクスケジューリング
  - ジョブストア（永続化・マイグレーション）
  - リスタート時のキャッチアップ実行
  - ワンショット / 繰り返しジョブ
  - 配信先チャンネル指定

---

## 18. メディアパイプライン

```
src/media/
├── audio.ts          # オーディオ処理・タグ読み取り
├── image-ops.ts      # 画像操作（sharp使用）
├── fetch.ts          # メディアファイル取得
├── mime.ts           # MIMEタイプ判定
├── parse.ts          # メディアパース
├── store.ts          # メディアストレージ
├── input-files.ts    # 入力ファイル処理
├── server.ts         # メディア配信サーバー
└── host.ts           # メディアホスト
```

- `sharp` による画像リサイズ・フォーマット変換
- `file-type` によるMIMEタイプ自動判定
- `pdfjs-dist` によるPDF解析
- オーディオタグ読み取り・音声互換性チェック

---

## 19. ネイティブアプリ（macOS / iOS / Android）

### macOS アプリ

- **言語**: Swift / SwiftUI
- **機能**: メニューバーアプリ（ゲートウェイのコントロールプレーン）
- **状態管理**: Observation フレームワーク（`@Observable`, `@Bindable`）
- **配布**: DMG / Notarization（`scripts/package-mac-app.sh`）
- **パス**: `apps/macos/`

### iOS アプリ

- **言語**: Swift / SwiftUI
- **ビルド**: XcodeGen + xcodebuild
- **Bundle ID**: `ai.openclaw.ios`
- **パス**: `apps/ios/`

### Android アプリ

- **言語**: Kotlin
- **ビルド**: Gradle
- **パス**: `apps/android/`

### 共有コード

- `apps/shared/OpenClawKit/` — iOS / macOS 共通ライブラリ

---

## 20. Web UI

- **ディレクトリ**: `ui/`
- **フレームワーク**: Vite + Lit（Web Components）
- **機能**: ゲートウェイ Control UI（ブラウザベースの管理画面）
- **ビルド**: `pnpm ui:build`

---

## 21. ビルドシステム

### tsdown（rolldownベース）

4つのエントリポイントをバンドル:

| エントリ | 出力先 | 用途 |
|---|---|---|
| `src/index.ts` | `dist/index.js` | メインエクスポート |
| `src/entry.ts` | `dist/entry.js` | CLIエントリ |
| `src/plugin-sdk/index.ts` | `dist/plugin-sdk/index.js` | プラグインSDK |
| `src/extensionAPI.ts` | `dist/extensionAPI.js` | 拡張API |

### ビルドパイプライン

```
pnpm build
    │
    ├── Canvas A2UIバンドル (bundle-a2ui.sh)
    ├── tsdown (TypeScriptバンドル)
    ├── プラグインSDK DTS生成 (tsc)
    ├── プラグインSDKエントリDTS書き込み
    ├── Canvas A2UIコピー
    ├── フックメタデータコピー
    ├── ビルド情報書き込み
    └── CLI互換性書き込み
```

---

## 22. テスト戦略

| テスト種別 | コマンド | フレームワーク |
|---|---|---|
| ユニットテスト | `pnpm test` | Vitest（並列実行） |
| E2Eテスト | `pnpm test:e2e` | Vitest E2E設定 |
| ライブテスト | `pnpm test:live` | 実APIキー使用 |
| カバレッジ | `pnpm test:coverage` | V8カバレッジ（70%閾値） |
| Dockerテスト | `pnpm test:docker:*` | Docker内E2E |
| UIテスト | `pnpm test:ui` | UI用Vitest |
| ゲートウェイテスト | vitest.gateway.config.ts | ゲートウェイ専用 |
| 拡張テスト | vitest.extensions.config.ts | プラグイン専用 |

### テストファイル命名規則

- ユニット: `*.test.ts`（ソースと同階層に配置）
- E2E: `*.e2e.test.ts`
- ライブ: `*.live.test.ts`

---

## 23. アーキテクチャ全体図

```
ユーザー ─┬─ WhatsApp (Baileys)
          ├─ Telegram (grammy)
          ├─ Discord (Carbon)
          ├─ Slack (Bolt)
          ├─ Signal
          ├─ iMessage
          ├─ LINE
          ├─ MS Teams (拡張)
          ├─ Matrix (拡張)
          ├─ Google Chat (拡張)
          ├─ その他チャンネル (拡張)
          ├─ CLI (Commander + TUI)
          ├─ ACP (IDE統合)
          ├─ Web UI (Lit + Vite)
          ├─ macOS App (SwiftUI)
          ├─ iOS App (SwiftUI)
          └─ Android App (Kotlin)
              │
        ┌─────▼──────────────────────────────────────────────┐
        │  Gateway Server (WebSocket + HTTP + mDNS + Tailscale) │
        │  ┌──────────────────────────────────────────────┐   │
        │  │ チャンネル管理 │ ノード管理 │ 設定管理 │ Cron │   │
        │  │ プラグイン管理 │ 認証 │ ヘルス │ Control UI  │   │
        │  └──────────────────────────────────────────────┘   │
        └─────┬──────────────────────────────────────────────┘
              │
     ┌────────▼─────────────────────────────────┐
     │  runEmbeddedPiAgent (Pi Embedded Agent)    │
     │  ┌─────────────────────────────────────┐  │
     │  │ コマンドキュー（レーン制御）          │  │
     │  │ モデル解決 + 認証プロファイルローテ    │  │
     │  │ システムプロンプト構築                 │  │
     │  │ フェイルオーバー + リトライ            │  │
     │  │ 使用量トラッキング                    │  │
     │  └─────────────────────────────────────┘  │
     └────────┬─────────────────────────────────┘
              │
    ┌─────────▼──────────────────────────────────┐
    │  ツールシステム（多層ポリシー制御）           │
    │  ┌────────────────────────────────────────┐ │
    │  │ コーディング: read/write/edit/patch      │ │
    │  │ シェル: exec/process (PTY + セキュリティ) │ │
    │  │ ブラウザ: Playwright自動化               │ │
    │  │ メッセージング: チャンネル送信             │ │
    │  │ メモリ: RAG検索 (SQLite + ベクトル)       │ │
    │  │ サブエージェント: 子エージェント起動        │ │
    │  │ プラグインツール: 拡張提供ツール           │ │
    │  └────────────────────────────────────────┘ │
    └─────────┬──────────────────────────────────┘
              │
    ┌─────────▼──────────────────────────────────┐
    │  LLM API (pi-ai ライブラリ経由)              │
    │  Anthropic │ OpenAI │ Google │ Bedrock │ ... │
    └──────────────────────────────────────────────┘
              │
    ┌─────────▼──────────────────────────────────┐
    │  サンドボックス（Docker隔離 - オプション）     │
    │  コンテナ内でエージェント実行                  │
    └──────────────────────────────────────────────┘
```

---

## まとめ

OpenClawは以下の特徴を持つ高度なAIエージェントプラットフォームです：

1. **Pi Embedded Agentアーキテクチャ**: `@mariozechner/pi-*` ライブラリ群をベースに、エージェントコア・AI通信・コーディングツールを構築
2. **マルチLLMプロバイダー**: Anthropic, OpenAI, Google, Bedrock等に対応し、認証ローテーション・フェイルオーバー機構を完備
3. **マルチチャンネル**: 10以上のメッセージングプラットフォームに対応（コア7 + 拡張10以上）
4. **プラグインアーキテクチャ**: `jiti`による動的ロード、SDKベースのプラグイン開発
5. **RAGメモリシステム**: SQLite + ベクトル検索によるハイブリッド検索
6. **セキュリティ**: Dockerサンドボックス、多層ツールポリシー、実行承認制御
7. **クロスプラットフォーム**: macOS/iOS/Android ネイティブアプリ + Web UI + CLI
8. **ブラウザ自動化**: Playwright + CDP + Chrome拡張リレー
9. **スキル・フック**: マークダウンベースの拡張可能なスキル・イベントフック
10. **ACP対応**: Agent Client Protocolで外部IDE等からの利用が可能
