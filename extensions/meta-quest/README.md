# @openclaw/meta-quest

Meta Quest VR/MR ヘッドセット向けの OpenClaw チャンネルプラグイン。

WebSocket 経由で Quest デバイスと接続し、VR/MR 空間内で AI エージェントとの対話を実現します。

## 機能

- **WebSocket 接続**: Quest デバイスとのリアルタイム双方向通信
- **空間通知**: 3D 空間上にフローティングパネルで通知を表示
- **ハンドトラッキング対応**: WebXR Hand Tracking API によるジェスチャー入力
- **パススルー MR**: Quest 3/3S のパススルー環境でのミックスドリアリティ対応
- **空間アンカー**: VR/MR 空間に持続的なラベル/メモを配置
- **ハプティクス**: コントローラーの振動フィードバック
- **パススルーカメラキャプチャ**: Quest のパススルーカメラ映像をエージェントツールとして取得（ビジョン AI 連携）
- **ブラウザクライアント**: Quest ブラウザで動作する WebXR チャット UI

## セットアップ

### 1. プラグインのインストール

```bash
openclaw plugin add @openclaw/meta-quest
```

### 2. 設定

```bash
openclaw config set meta-quest.enabled true
openclaw config set meta-quest.wsPort 18800        # WebSocket ポート（デフォルト: 18800）
openclaw config set meta-quest.pairingSecret "your-secret"  # 任意: ペアリング認証
```

### 3. Quest から接続

Quest ブラウザで以下の URL にアクセス:

```
http://<gateway-host>:<gateway-port>/meta-quest/client
```

これにより WebXR 対応のチャットクライアントが表示されます。「Enter VR」ボタンで没入型セッションに入ることができます。

## アーキテクチャ

```
Quest ヘッドセット (WebXR ブラウザ)
        │
        │ WebSocket (ws://gateway:18800)
        ▼
┌──────────────────────┐
│  ws-server.ts        │  デバイス接続管理・メッセージルーティング
│  (WebSocket Server)  │
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  channel.ts          │  ChannelPlugin アダプタ（受信/送信メッセージ変換）
│  (ChannelPlugin)     │
└──────┬───────────────┘
       │
       ▼
┌──────────────────────┐
│  OpenClaw Gateway    │  AI エージェント処理
│  (Pi Agent)          │
└──────────────────────┘
```

## エージェントツール

プラグインが有効になると、以下のツールが AI エージェントで使用可能になります:

| ツール名 | 説明 |
|----------|------|
| `quest_notify` | VR/MR 空間に浮かぶ通知パネルを送信 |
| `quest_devices` | 接続中の Quest デバイス一覧を取得 |
| `quest_haptic` | コントローラーに振動フィードバックを送信 |
| `quest_spatial_anchor` | 空間上に持続的なラベル/メモを配置 |
| `quest_camera_capture` | パススルーカメラ映像を JPEG キャプチャしてエージェントに送信 |

## HTTP エンドポイント

| メソッド | パス | 説明 |
|----------|------|------|
| GET | `/meta-quest/devices` | 接続デバイス一覧 (JSON) |
| POST | `/meta-quest/notify` | 指定デバイスに通知送信 |
| GET | `/meta-quest/client` | WebXR チャットクライアント HTML |

## WebSocket メッセージ形式

### クライアント → サーバー

```json
{ "type": "user_message", "text": "こんにちは" }
{ "type": "voice_transcript", "text": "音声テキスト", "confidence": 0.95 }
{ "type": "spatial_event", "event": "grab", "objectId": "obj-1", "position": {"x":0,"y":1,"z":-1} }
{ "type": "camera_frame_response", "requestId": "cam-xxx", "imageBase64": "...", "mimeType": "image/jpeg", "width": 1280, "height": 720 }
```

### サーバー → クライアント

```json
{ "type": "agent_reply", "text": "応答テキスト" }
{ "type": "spatial_notification", "text": "通知", "position": {"x":0,"y":1.5,"z":-2} }
{ "type": "haptic_feedback", "hand": "both", "intensity": 0.5, "durationMs": 200 }
{ "type": "spatial_anchor", "anchorId": "anchor-123", "label": "メモ", "position": {"x":0,"y":1.6,"z":-1.5} }
{ "type": "camera_capture_request", "requestId": "cam-xxx", "maxWidth": 1280, "quality": 0.8 }
```

## 開発

```bash
# リポジトリルートから
pnpm install

# テスト実行
pnpm test --filter @openclaw/meta-quest
```

## 要件

- Meta Quest 2 / Quest 3 / Quest 3S / Quest Pro
- Quest ブラウザ (WebXR 対応)
- OpenClaw ゲートウェイがローカルネットワーク上で動作していること

## 今後の拡張予定

- [x] パススルーカメラフレーム取得ツール
- [ ] MR 空間マッピング連携
- [ ] ハンドジェスチャーによるコマンド認識
- [ ] 空間オーディオ TTS 出力
- [ ] Quest ネイティブアプリ (Unity/Godot) クライアント
