import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "node:http";
import { getMetaQuestRuntime } from "./runtime.js";
import { handleGestureEvent, type GestureEvent } from "./gestures.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type QuestDevice = {
  id: string;
  name: string;
  ws: WebSocket;
  connectedAt: number;
};

export type QuestInboundMessage = {
  type: "user_message" | "voice_transcript" | "spatial_event" | "camera_frame" | "gesture_event";
  text?: string;
  data?: unknown;
};

/** Response payload from a camera capture request. */
export type CameraFrameResponse = {
  requestId: string;
  imageBase64: string;
  mimeType: string;
  width: number;
  height: number;
  timestamp: number;
};

type WsServerOptions = {
  port: number;
  pairingSecret?: string;
  onMessage: (device: QuestDevice, message: QuestInboundMessage) => void;
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const connectedDevices = new Map<string, QuestDevice>();
let wss: WebSocketServer | null = null;

/** Pending camera capture requests keyed by requestId. */
const pendingCameraRequests = new Map<
  string,
  {
    resolve: (frame: CameraFrameResponse) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getConnectedDevices(): QuestDevice[] {
  return [...connectedDevices.values()];
}

export function broadcastToDevices(payload: string): number {
  let sent = 0;
  for (const device of connectedDevices.values()) {
    if (device.ws.readyState === WebSocket.OPEN) {
      device.ws.send(payload);
      sent++;
    }
  }
  return sent;
}

export function sendToDevice(deviceId: string, payload: string): boolean {
  const device = connectedDevices.get(deviceId);
  if (!device || device.ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  device.ws.send(payload);
  return true;
}

export function disconnectAllDevices(): void {
  for (const device of connectedDevices.values()) {
    device.ws.close(1000, "Server shutting down");
  }
  connectedDevices.clear();
  // Reject all pending camera requests
  for (const [id, pending] of pendingCameraRequests) {
    clearTimeout(pending.timer);
    pending.reject(new Error("All devices disconnected"));
    pendingCameraRequests.delete(id);
  }
}

/**
 * Request a camera/passthrough frame from a specific Quest device.
 *
 * Sends a capture request over WebSocket and returns a Promise that resolves
 * when the device sends back the captured frame (base64-encoded image).
 *
 * @param deviceId - Target device
 * @param options  - Optional parameters (maxWidth, quality, timeoutMs)
 * @returns CameraFrameResponse with base64 image data
 */
export function requestCameraFrame(
  deviceId: string,
  options?: { maxWidth?: number; quality?: number; timeoutMs?: number },
): Promise<CameraFrameResponse> {
  const device = connectedDevices.get(deviceId);
  if (!device || device.ws.readyState !== WebSocket.OPEN) {
    return Promise.reject(new Error(`Device ${deviceId} not found or disconnected`));
  }

  const requestId = `cam-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const timeoutMs = options?.timeoutMs ?? 15_000;

  return new Promise<CameraFrameResponse>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCameraRequests.delete(requestId);
      reject(new Error(`Camera capture timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    pendingCameraRequests.set(requestId, { resolve, reject, timer });

    device.ws.send(
      JSON.stringify({
        type: "camera_capture_request",
        requestId,
        maxWidth: options?.maxWidth ?? 1280,
        quality: options?.quality ?? 0.8,
      }),
    );
  });
}

/**
 * Called internally when a camera_frame_response arrives from a device.
 * Resolves the matching pending Promise.
 */
export function handleCameraFrameResponse(msg: Record<string, unknown>): boolean {
  const requestId = msg.requestId as string | undefined;
  if (!requestId) return false;

  const pending = pendingCameraRequests.get(requestId);
  if (!pending) return false;

  clearTimeout(pending.timer);
  pendingCameraRequests.delete(requestId);

  if (msg.error) {
    pending.reject(new Error(String(msg.error)));
    return true;
  }

  pending.resolve({
    requestId,
    imageBase64: String(msg.imageBase64 ?? ""),
    mimeType: String(msg.mimeType ?? "image/jpeg"),
    width: Number(msg.width ?? 0),
    height: Number(msg.height ?? 0),
    timestamp: Number(msg.timestamp ?? Date.now()),
  });
  return true;
}

// ---------------------------------------------------------------------------
// Server lifecycle
// ---------------------------------------------------------------------------

export function startWsServer(options: WsServerOptions): void {
  if (wss) {
    return; // Already running
  }

  wss = new WebSocketServer({ port: options.port });

  wss.on("connection", (ws: WebSocket, _req: IncomingMessage) => {
    const deviceId = `quest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let authenticated = !options.pairingSecret; // Skip auth if no secret configured
    let deviceName = "Unknown Quest";

    ws.on("message", (raw: Buffer | string) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        ws.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
        return;
      }

      // --- Handshake / authentication ---
      if (msg.type === "handshake") {
        if (options.pairingSecret && msg.secret !== options.pairingSecret) {
          ws.send(JSON.stringify({ type: "auth_error", message: "Invalid pairing secret" }));
          ws.close(4001, "auth_failed");
          return;
        }
        authenticated = true;
        deviceName = (typeof msg.deviceName === "string" ? msg.deviceName : undefined) ?? "Meta Quest";
        const device: QuestDevice = {
          id: deviceId,
          name: deviceName,
          ws,
          connectedAt: Date.now(),
        };
        connectedDevices.set(deviceId, device);

        ws.send(JSON.stringify({
          type: "handshake_ok",
          deviceId,
          serverVersion: "1.0.0",
          capabilities: ["text", "media", "tts", "spatial_events", "camera"],
        }));

        const runtime = getMetaQuestRuntime();
        runtime.logging.getChildLogger({ plugin: "meta-quest" }).info(`Meta Quest device connected: ${deviceName} (${deviceId})`);
        return;
      }

      // Reject unauthenticated messages
      if (!authenticated) {
        ws.send(JSON.stringify({ type: "error", message: "Handshake required" }));
        return;
      }

      // --- Camera frame response (resolve pending capture request) ---
      if (msg.type === "camera_frame_response") {
        handleCameraFrameResponse(msg);
        return;
      }

      // --- Gesture events (hand tracking clap, swipe, etc.) ---
      if (msg.type === "gesture_event") {
        const gesture: GestureEvent = {
          type: typeof msg.gesture === "string" ? msg.gesture as GestureEvent["type"] : "double_clap",
          deviceId,
          timestamp: Date.now(),
          data: typeof msg.data === "object" && msg.data !== null ? msg.data as Record<string, unknown> : undefined,
        };
        handleGestureEvent(deviceId, gesture);
        return;
      }

      // --- Inbound messages ---
      const device = connectedDevices.get(deviceId);
      if (!device) {
        return;
      }

      const inbound: QuestInboundMessage = {
        type: (msg.type as QuestInboundMessage["type"]) ?? "user_message",
        text: typeof msg.text === "string" ? msg.text : undefined,
        data: msg.data,
      };
      options.onMessage(device, inbound);
    });

    ws.on("close", () => {
      connectedDevices.delete(deviceId);
      try {
        const runtime = getMetaQuestRuntime();
        runtime.logging.getChildLogger({ plugin: "meta-quest" }).info(`Meta Quest device disconnected: ${deviceName} (${deviceId})`);
      } catch {
        // Runtime may not be available during shutdown
      }
    });

    ws.on("error", (err: Error) => {
      try {
        const runtime = getMetaQuestRuntime();
        runtime.logging.getChildLogger({ plugin: "meta-quest" }).error(`Meta Quest WebSocket error for ${deviceName}: ${err.message}`);
      } catch {
        // Ignore
      }
    });

    // Prompt handshake
    ws.send(JSON.stringify({
      type: "handshake_required",
      message: "Send a handshake message with your device name and pairing secret.",
    }));
  });
}

export function stopWsServer(): void {
  if (!wss) {
    return;
  }
  wss.close();
  wss = null;
}
