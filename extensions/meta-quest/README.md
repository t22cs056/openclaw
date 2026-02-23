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
- **ダブルクラップジェスチャー**: 拍手2回でアイアンマン風バーチャルディスプレイを展開
- **バーチャルディスプレイ**: 半円弧・グリッド・360°囲み・スタック配置で複数ホログラフィックパネルを生成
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
| `quest_displays` | アイアンマン風バーチャルディスプレイの展開/解除/更新/一覧 |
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
{ "type": "gesture_event", "gesture": "double_clap", "data": { "displayCount": 5, "layout": "arc" } }
```

### サーバー → クライアント

```json
{ "type": "agent_reply", "text": "応答テキスト" }
{ "type": "spatial_notification", "text": "通知", "position": {"x":0,"y":1.5,"z":-2} }
{ "type": "haptic_feedback", "hand": "both", "intensity": 0.5, "durationMs": 200 }
{ "type": "spatial_anchor", "anchorId": "anchor-123", "label": "メモ", "position": {"x":0,"y":1.6,"z":-1.5} }
{ "type": "camera_capture_request", "requestId": "cam-xxx", "maxWidth": 1280, "quality": 0.8 }
{ "type": "spawn_displays", "displays": [...], "animation": "iron_man_deploy" }
{ "type": "dismiss_displays", "animation": "fade_out" }
{ "type": "update_display", "displayId": "display-xxx", "content": "テキスト" }
{ "type": "palm_display", "text": "15:30:00" }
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

## ジェスチャー操作

### ダブルクラップ（拍手2回）→ バーチャルディスプレイ展開

XR セッション中に両手を2回素早く合わせると、アイアンマンの JARVIS のように
複数のホログラフィックディスプレイが空間上に展開されます。

**検出の仕組み:**
1. WebXR Hand Tracking API で両手の掌(中指中手骨関節)の距離を毎フレーム計測
2. 8cm 以内に近づく → 20cm 以上に離れる = 1回の拍手
3. 800ms 以内に2回目の拍手 → ダブルクラップ成立
4. サーバーに `gesture_event` を送信 → `spawn_displays` コマンドを返信
5. クライアントが3D空間にディスプレイパネルを順次展開（150ms間隔アニメーション）

**ディスプレイレイアウト:**
| レイアウト | 説明 |
|---|---|
| `arc` | ユーザー前方に半円弧状（デフォルト） |
| `grid` | ユーザー前方にグリッド配置 |
| `surround` | ユーザーを360°囲む |
| `stack` | 重なりながらずれて配置 |

### その他のジェスチャー
| ジェスチャー | アクション |
|---|---|
| スワイプ/ディスミス | 全ディスプレイを解除 |
| 手のひらを上に | 掌にミニ情報パネル表示 |

## 今後の拡張予定

- [x] パススルーカメラフレーム取得ツール
- [x] ハンドジェスチャーによるコマンド認識（ダブルクラップ）
- [x] バーチャルディスプレイ展開（Iron Man / JARVIS スタイル）
- [ ] MR 空間マッピング連携
- [ ] 空間オーディオ TTS 出力
- [ ] Quest ネイティブアプリ (Unity/Godot) クライアント
