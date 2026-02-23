/**
 * Standalone integration test for the Meta Quest WebSocket server.
 *
 * Tests the core logic (device management, handshake, message routing,
 * camera capture request/response flow, timeouts) WITHOUT requiring the
 * full OpenClaw environment.
 *
 * Run: npx tsx src/ws-server.test.ts  (from extensions/meta-quest/)
 */

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";

// --- Mock the PluginRuntime before importing ws-server ---
import { setMetaQuestRuntime } from "./runtime.js";

const logMessages: string[] = [];

// Minimal PluginRuntime mock — only what ws-server.ts actually uses
const mockRuntime = {
  logging: {
    getChildLogger: (_opts: Record<string, string>) => ({
      info: (msg: string) => logMessages.push(`[info] ${msg}`),
      error: (msg: string) => logMessages.push(`[error] ${msg}`),
      warn: (msg: string) => logMessages.push(`[warn] ${msg}`),
      debug: (msg: string) => logMessages.push(`[debug] ${msg}`),
    }),
  },
};

// Set mock runtime so ws-server.ts can use it
setMetaQuestRuntime(mockRuntime as never);

import {
  startWsServer,
  stopWsServer,
  getConnectedDevices,
  broadcastToDevices,
  sendToDevice,
  requestCameraFrame,
  handleCameraFrameResponse,
  disconnectAllDevices,
} from "./ws-server.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TEST_PORT = 19900 + Math.floor(Math.random() * 100);

function connectClient(port: number, secret?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on("open", () => {
      // Send handshake
      ws.send(
        JSON.stringify({
          type: "handshake",
          deviceName: "Test Quest",
          secret: secret ?? "",
        }),
      );
    });
    ws.on("error", reject);

    // Wait for handshake_ok or handshake_required
    const msgs: unknown[] = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(String(data));
      msgs.push(msg);
      if (msg.type === "handshake_ok") {
        resolve(ws);
      } else if (msg.type === "auth_error") {
        reject(new Error("Auth failed"));
      }
    });

    // Timeout
    setTimeout(() => reject(new Error("Handshake timeout")), 5000);
  });
}

function waitForMessage(ws: WebSocket, type?: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const handler = (data: unknown) => {
      const msg = JSON.parse(String(data)) as Record<string, unknown>;
      if (!type || msg.type === type) {
        ws.off("message", handler);
        resolve(msg);
      }
    };
    ws.on("message", handler);
    setTimeout(() => {
      ws.off("message", handler);
      reject(new Error(`Timeout waiting for message type=${type}`));
    }, 5000);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Meta Quest WebSocket Server", () => {
  let inboundMessages: Array<{ deviceId: string; message: unknown }> = [];

  before(() => {
    logMessages.length = 0;
    inboundMessages = [];
    startWsServer({
      port: TEST_PORT,
      onMessage: (device, message) => {
        inboundMessages.push({ deviceId: device.id, message });
      },
    });
  });

  after(async () => {
    disconnectAllDevices();
    stopWsServer();
    await sleep(200);
  });

  it("starts with zero connected devices", () => {
    assert.equal(getConnectedDevices().length, 0);
  });

  it("accepts client connection and handshake", async () => {
    const ws = await connectClient(TEST_PORT);
    await sleep(100);

    const devices = getConnectedDevices();
    assert.equal(devices.length, 1);
    assert.equal(devices[0].name, "Test Quest");
    assert.ok(devices[0].id.startsWith("quest-"));
    assert.ok(devices[0].connectedAt > 0);

    ws.close();
    await sleep(200);
    assert.equal(getConnectedDevices().length, 0);
  });

  it("routes inbound user messages", async () => {
    const ws = await connectClient(TEST_PORT);
    await sleep(100);

    inboundMessages = [];
    ws.send(JSON.stringify({ type: "user_message", text: "Hello from VR!" }));
    await sleep(200);

    assert.equal(inboundMessages.length, 1);
    const msg = inboundMessages[0].message as Record<string, unknown>;
    assert.equal(msg.type, "user_message");
    assert.equal(msg.text, "Hello from VR!");

    ws.close();
    await sleep(200);
  });

  it("broadcasts to all connected devices", async () => {
    const ws1 = await connectClient(TEST_PORT);
    const ws2 = await connectClient(TEST_PORT);
    await sleep(100);

    assert.equal(getConnectedDevices().length, 2);

    // Set up message receivers
    const received1 = waitForMessage(ws1, "spatial_notification");
    const received2 = waitForMessage(ws2, "spatial_notification");

    const sent = broadcastToDevices(
      JSON.stringify({ type: "spatial_notification", text: "Test broadcast" }),
    );
    assert.equal(sent, 2);

    const msg1 = await received1;
    const msg2 = await received2;
    assert.equal(msg1.text, "Test broadcast");
    assert.equal(msg2.text, "Test broadcast");

    ws1.close();
    ws2.close();
    await sleep(200);
  });

  it("sends to a specific device by ID", async () => {
    const ws = await connectClient(TEST_PORT);
    await sleep(100);

    const devices = getConnectedDevices();
    assert.equal(devices.length, 1);
    const deviceId = devices[0].id;

    const received = waitForMessage(ws, "assistant_message");

    const ok = sendToDevice(
      deviceId,
      JSON.stringify({ type: "assistant_message", text: "Direct message" }),
    );
    assert.ok(ok);

    const msg = await received;
    assert.equal(msg.text, "Direct message");

    // Non-existent device
    const notOk = sendToDevice("fake-device-id", JSON.stringify({ type: "ping" }));
    assert.equal(notOk, false);

    ws.close();
    await sleep(200);
  });

  it("rejects invalid JSON gracefully", async () => {
    const ws = await connectClient(TEST_PORT);
    await sleep(100);

    const received = waitForMessage(ws, "error");
    ws.send("this is not JSON {{{{");

    const msg = await received;
    assert.equal(msg.type, "error");
    assert.equal(msg.message, "Invalid JSON");

    ws.close();
    await sleep(200);
  });

  it("logs connection and disconnection", async () => {
    logMessages.length = 0;
    const ws = await connectClient(TEST_PORT);
    await sleep(200);

    assert.ok(
      logMessages.some((m) => m.includes("Meta Quest device connected")),
      `Expected 'connected' log, got: ${logMessages.join(", ")}`,
    );

    ws.close();
    await sleep(300);

    assert.ok(
      logMessages.some((m) => m.includes("Meta Quest device disconnected")),
      `Expected 'disconnected' log, got: ${logMessages.join(", ")}`,
    );
  });
});

describe("Camera Capture: request/response flow", () => {
  before(() => {
    logMessages.length = 0;
    startWsServer({
      port: TEST_PORT + 1,
      onMessage: () => {},
    });
  });

  after(async () => {
    disconnectAllDevices();
    stopWsServer();
    await sleep(200);
  });

  it("sends capture request and resolves on response", async () => {
    const ws = await connectClient(TEST_PORT + 1);
    await sleep(100);

    const devices = getConnectedDevices();
    const deviceId = devices[0].id;

    // Start camera capture request (returns a promise)
    const capturePromise = requestCameraFrame(deviceId, {
      maxWidth: 640,
      quality: 0.7,
      timeoutMs: 5000,
    });

    // Client receives the capture request
    const captureReq = await waitForMessage(ws, "camera_capture_request");
    assert.equal(captureReq.type, "camera_capture_request");
    assert.equal(captureReq.maxWidth, 640);
    assert.equal(captureReq.quality, 0.7);
    assert.ok(typeof captureReq.requestId === "string");

    // Client sends back the captured frame
    ws.send(
      JSON.stringify({
        type: "camera_frame_response",
        requestId: captureReq.requestId,
        imageBase64: "iVBORw0KGgoAAAANSUhEUg==",
        mimeType: "image/jpeg",
        width: 640,
        height: 480,
        timestamp: Date.now(),
      }),
    );

    // The promise resolves with the frame data
    const frame = await capturePromise;
    assert.equal(frame.requestId, captureReq.requestId);
    assert.equal(frame.imageBase64, "iVBORw0KGgoAAAANSUhEUg==");
    assert.equal(frame.mimeType, "image/jpeg");
    assert.equal(frame.width, 640);
    assert.equal(frame.height, 480);
    assert.ok(frame.timestamp > 0);

    ws.close();
    await sleep(200);
  });

  it("times out if device does not respond", async () => {
    const ws = await connectClient(TEST_PORT + 1);
    await sleep(100);

    const devices = getConnectedDevices();
    const deviceId = devices[0].id;

    // Request with very short timeout
    const start = Date.now();
    await assert.rejects(
      () => requestCameraFrame(deviceId, { timeoutMs: 500 }),
      (err: Error) => {
        assert.match(err.message, /timed out/i);
        return true;
      },
    );
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 400, `Timeout should be ~500ms, was ${elapsed}ms`);

    ws.close();
    await sleep(200);
  });

  it("rejects if device not found", async () => {
    await assert.rejects(
      () => requestCameraFrame("nonexistent-device"),
      (err: Error) => {
        assert.match(err.message, /not found/i);
        return true;
      },
    );
  });

  it("handles error response from device", async () => {
    const ws = await connectClient(TEST_PORT + 1);
    await sleep(100);

    const devices = getConnectedDevices();
    const deviceId = devices[0].id;

    const capturePromise = requestCameraFrame(deviceId, { timeoutMs: 5000 });

    const captureReq = await waitForMessage(ws, "camera_capture_request");

    // Device sends error response
    ws.send(
      JSON.stringify({
        type: "camera_frame_response",
        requestId: captureReq.requestId,
        error: "Camera access denied by user",
      }),
    );

    await assert.rejects(capturePromise, (err: Error) => {
      assert.match(err.message, /Camera access denied/i);
      return true;
    });

    ws.close();
    await sleep(200);
  });
});

describe("handleCameraFrameResponse (direct)", () => {
  it("returns false for unknown requestId", () => {
    const handled = handleCameraFrameResponse({
      requestId: "unknown-id",
      imageBase64: "abc",
    });
    assert.equal(handled, false);
  });

  it("returns false if requestId is missing", () => {
    const handled = handleCameraFrameResponse({ imageBase64: "abc" });
    assert.equal(handled, false);
  });
});

describe("disconnectAllDevices", () => {
  before(() => {
    startWsServer({
      port: TEST_PORT + 2,
      onMessage: () => {},
    });
  });

  after(async () => {
    stopWsServer();
    await sleep(200);
  });

  it("disconnects all devices and rejects pending camera requests", async () => {
    const ws1 = await connectClient(TEST_PORT + 2);
    const ws2 = await connectClient(TEST_PORT + 2);
    await sleep(100);

    assert.equal(getConnectedDevices().length, 2);

    // Start a camera capture that will never be answered
    const devices = getConnectedDevices();
    const capturePromise = requestCameraFrame(devices[0].id, { timeoutMs: 10_000 });

    await sleep(50);

    // Disconnect all — should reject the pending capture
    disconnectAllDevices();

    assert.equal(getConnectedDevices().length, 0);

    await assert.rejects(capturePromise, (err: Error) => {
      assert.match(err.message, /disconnected/i);
      return true;
    });

    // Give time for WebSocket close events
    await sleep(300);
  });
});

describe("Pairing secret enforcement", () => {
  before(() => {
    startWsServer({
      port: TEST_PORT + 3,
      pairingSecret: "my-secret-123",
      onMessage: () => {},
    });
  });

  after(async () => {
    disconnectAllDevices();
    stopWsServer();
    await sleep(200);
  });

  it("accepts connection with correct secret", async () => {
    const ws = await connectClient(TEST_PORT + 3, "my-secret-123");
    await sleep(100);

    assert.equal(getConnectedDevices().length, 1);
    ws.close();
    await sleep(200);
  });

  it("rejects connection with wrong secret", async () => {
    await assert.rejects(
      () => connectClient(TEST_PORT + 3, "wrong-secret"),
      (err: Error) => {
        assert.match(err.message, /auth/i);
        return true;
      },
    );
    await sleep(200);
  });
});
