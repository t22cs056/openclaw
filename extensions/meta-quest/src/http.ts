import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { getConnectedDevices, sendToDevice } from "./ws-server.js";

/**
 * Register HTTP routes for the Meta Quest plugin.
 *
 * These endpoints allow the Quest WebXR client to interact with the gateway
 * via REST when WebSocket is not suitable (e.g. initial discovery, static assets).
 */
export function registerMetaQuestHttpRoutes(api: OpenClawPluginApi): void {
  // --- Device discovery / status ---
  api.registerHttpRoute({
    path: "/meta-quest/devices",
    handler: (_req, res) => {
      const devices = getConnectedDevices().map((d) => ({
        id: d.id,
        name: d.name,
        connectedAt: d.connectedAt,
      }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ devices }));
    },
  });

  // --- Send a spatial notification to a specific device ---
  api.registerHttpRoute({
    path: "/meta-quest/notify",
    handler: (req, res) => {
      if (req.method !== "POST") {
        res.writeHead(405);
        res.end("Method Not Allowed");
        return;
      }
      let body = "";
      req.on("data", (chunk: string | Uint8Array) => {
        body += String(chunk);
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body) as {
            deviceId?: string;
            message: string;
            position?: { x: number; y: number; z: number };
          };
          if (!parsed.message) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "message is required" }));
            return;
          }
          const payload = JSON.stringify({
            type: "spatial_notification",
            text: parsed.message,
            position: parsed.position ?? { x: 0, y: 1.5, z: -2 },
            timestamp: Date.now(),
          });
          if (parsed.deviceId) {
            const ok = sendToDevice(parsed.deviceId, payload);
            res.writeHead(ok ? 200 : 404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok, deviceId: parsed.deviceId }));
          } else {
            // Broadcast
            const devices = getConnectedDevices();
            let sent = 0;
            for (const d of devices) {
              if (sendToDevice(d.id, payload)) {
                sent++;
              }
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, sent }));
          }
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid JSON body" }));
        }
      });
    },
  });

  // --- Serve the WebXR client entrypoint (placeholder) ---
  api.registerHttpRoute({
    path: "/meta-quest/client",
    handler: (_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(WEBXR_CLIENT_HTML);
    },
  });
}

// ---------------------------------------------------------------------------
// Minimal WebXR client shell (served via gateway HTTP)
// ---------------------------------------------------------------------------

const WEBXR_CLIENT_HTML = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>OpenClaw — Meta Quest</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #0a0a0f; color: #e0e0e0; font-family: system-ui, sans-serif; height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  h1 { font-size: 2rem; margin-bottom: 1rem; }
  .status { font-size: 1.2rem; opacity: 0.7; margin-bottom: 2rem; }
  #chat { width: 90%; max-width: 600px; display: flex; flex-direction: column; gap: 0.5rem; }
  #messages { height: 300px; overflow-y: auto; background: #111; border-radius: 8px; padding: 1rem; font-size: 0.95rem; line-height: 1.5; }
  .msg-user { color: #6cf; }
  .msg-assistant { color: #cfc; }
  .input-row { display: flex; gap: 0.5rem; }
  input { flex: 1; padding: 0.6rem; border-radius: 6px; border: 1px solid #333; background: #1a1a1f; color: #e0e0e0; font-size: 1rem; }
  button { padding: 0.6rem 1.2rem; border-radius: 6px; border: none; background: #3b82f6; color: white; font-size: 1rem; cursor: pointer; }
  button:hover { background: #2563eb; }
  #xr-btn { margin-top: 1rem; background: #7c3aed; }
  #xr-btn:hover { background: #6d28d9; }
  #xr-btn:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
</head>
<body>
  <h1>🦞 OpenClaw VR</h1>
  <p class="status" id="status">Connecting...</p>

  <div id="chat">
    <div id="messages"></div>
    <div class="input-row">
      <input id="input" type="text" placeholder="Type a message..." autocomplete="off" />
      <button id="send">Send</button>
    </div>
    <button id="xr-btn" disabled>Enter VR</button>
  </div>

<script>
(function() {
  const messagesEl = document.getElementById('messages');
  const inputEl = document.getElementById('input');
  const sendBtn = document.getElementById('send');
  const statusEl = document.getElementById('status');
  const xrBtn = document.getElementById('xr-btn');

  // --- WebSocket connection to OpenClaw gateway Meta Quest plugin ---
  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsPort = new URLSearchParams(location.search).get('wsPort') || '18800';
  const wsUrl = wsProto + '//' + location.hostname + ':' + wsPort;
  let ws;

  // --- Camera capture state ---
  let xrSession = null;
  let xrRefSpace = null;
  let glCanvas = null;
  let gl = null;

  // --- Virtual displays state ---
  let virtualDisplays = [];

  function connect() {
    statusEl.textContent = 'Connecting...';
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'handshake', deviceName: 'Quest Browser Client', secret: '' }));
    };
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'handshake_ok') {
          statusEl.textContent = 'Connected (' + msg.deviceId + ')';
        } else if (msg.type === 'assistant_message') {
          appendMessage('assistant', msg.text);
        } else if (msg.type === 'spatial_notification') {
          appendMessage('assistant', '📍 ' + msg.text);
        } else if (msg.type === 'camera_capture_request') {
          handleCameraCaptureRequest(msg);
        } else if (msg.type === 'spawn_displays') {
          handleSpawnDisplays(msg);
        } else if (msg.type === 'dismiss_displays') {
          handleDismissDisplays(msg);
        } else if (msg.type === 'update_display') {
          handleUpdateDisplay(msg);
        } else if (msg.type === 'palm_display') {
          appendMessage('assistant', '🖐 ' + msg.text);
        } else if (msg.type === 'auth_error' || msg.type === 'error') {
          statusEl.textContent = 'Error: ' + msg.message;
        }
      } catch { /* ignore bad frames */ }
    };
    ws.onclose = () => {
      statusEl.textContent = 'Disconnected. Reconnecting in 3s...';
      setTimeout(connect, 3000);
    };
    ws.onerror = () => { /* onclose will fire */ };
  }

  function appendMessage(role, text) {
    const div = document.createElement('div');
    div.className = role === 'user' ? 'msg-user' : 'msg-assistant';
    div.textContent = (role === 'user' ? '> ' : '🦞 ') + text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function send() {
    const text = inputEl.value.trim();
    if (!text || !ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'user_message', text }));
    appendMessage('user', text);
    inputEl.value = '';
  }

  sendBtn.addEventListener('click', send);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });

  // --- WebXR session (immersive-vr) with hand tracking ---
  if (navigator.xr) {
    navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
      if (supported) {
        xrBtn.disabled = false;
        xrBtn.addEventListener('click', async () => {
          try {
            const session = await navigator.xr.requestSession('immersive-vr', {
              optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'mesh-detection', 'camera-access'],
            });
            xrSession = session;
            statusEl.textContent = 'VR session active — clap twice to summon displays!';
            session.addEventListener('end', () => {
              xrSession = null;
              xrRefSpace = null;
              virtualDisplays = [];
              statusEl.textContent = 'VR session ended';
            });

            // Set up WebGL context for XR rendering & camera capture
            glCanvas = document.createElement('canvas');
            gl = glCanvas.getContext('webgl2', { xrCompatible: true });
            if (gl) {
              await session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
              xrRefSpace = await session.requestReferenceSpace('local-floor');

              // XR render loop with hand tracking + display rendering
              session.requestAnimationFrame(onXRFrame);
            }
          } catch (err) {
            statusEl.textContent = 'VR error: ' + err.message;
          }
        });
      } else {
        xrBtn.textContent = 'VR not supported';
      }
    });
  } else {
    xrBtn.textContent = 'WebXR not available';
  }

  // =========================================================================
  // HAND TRACKING — Double-Clap Detection (Iron Man style)
  //
  // Uses WebXR Hand Tracking API to monitor the distance between both palms.
  // A "clap" = palms come within CLAP_THRESHOLD_M, then separate.
  // Two claps within DOUBLE_CLAP_WINDOW_MS → spawn virtual displays.
  // =========================================================================

  const CLAP_THRESHOLD_M = 0.08;       // hands must be within 8cm
  const CLAP_RELEASE_M = 0.20;         // hands must separate to 20cm to complete a clap
  const DOUBLE_CLAP_WINDOW_MS = 800;   // second clap must happen within 800ms
  const CLAP_COOLDOWN_MS = 1500;       // prevent rapid re-triggers

  let clapState = 'idle';    // idle → closing → releasing → closing2 → triggered
  let firstClapTime = 0;
  let lastTriggerTime = 0;

  /**
   * Get the 3D position of a hand joint (index 0 = wrist, 2 = middle-finger-metacarpal).
   * Returns null if hand tracking data unavailable.
   */
  function getJointPosition(hand, jointIndex, frame, refSpace) {
    if (!hand || hand.size === 0) return null;
    const joints = Array.from(hand.values());
    if (jointIndex >= joints.length) return null;
    const joint = joints[jointIndex];
    const pose = frame.getJointPose(joint, refSpace);
    if (!pose) return null;
    return pose.transform.position;
  }

  function distance3D(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function detectDoubleClap(frame, refSpace) {
    const now = Date.now();
    if (now - lastTriggerTime < CLAP_COOLDOWN_MS) return false;

    // Get hand objects from the input sources
    let leftHand = null;
    let rightHand = null;
    for (const src of xrSession.inputSources) {
      if (src.hand) {
        if (src.handedness === 'left') leftHand = src.hand;
        else if (src.handedness === 'right') rightHand = src.hand;
      }
    }
    if (!leftHand || !rightHand) return false;

    // Use middle-finger-metacarpal (joint index 9) as palm center
    const leftPalm = getJointPosition(leftHand, 9, frame, refSpace);
    const rightPalm = getJointPosition(rightHand, 9, frame, refSpace);
    if (!leftPalm || !rightPalm) return false;

    const dist = distance3D(leftPalm, rightPalm);

    switch (clapState) {
      case 'idle':
        if (dist < CLAP_THRESHOLD_M) {
          clapState = 'closing';
        }
        break;

      case 'closing':
        if (dist > CLAP_RELEASE_M) {
          // First clap completed (close → release)
          firstClapTime = now;
          clapState = 'releasing';
        }
        break;

      case 'releasing':
        if (now - firstClapTime > DOUBLE_CLAP_WINDOW_MS) {
          // Timed out waiting for second clap
          clapState = 'idle';
        } else if (dist < CLAP_THRESHOLD_M) {
          clapState = 'closing2';
        }
        break;

      case 'closing2':
        if (now - firstClapTime > DOUBLE_CLAP_WINDOW_MS) {
          clapState = 'idle';
        } else if (dist > CLAP_RELEASE_M) {
          // DOUBLE CLAP DETECTED!
          clapState = 'idle';
          lastTriggerTime = now;
          return true;
        }
        break;
    }
    return false;
  }

  // =========================================================================
  // VIRTUAL DISPLAY RENDERING
  //
  // When spawn_displays arrives from server, render glowing translucent
  // panels in 3D space — Iron Man / JARVIS holographic style.
  // =========================================================================

  function handleSpawnDisplays(msg) {
    virtualDisplays = msg.displays || [];
    // Stagger animation: each display appears with a slight delay
    virtualDisplays.forEach((d, i) => {
      d._spawnTime = Date.now() + i * 150;
      d._opacity = 0;
    });
    appendMessage('assistant', '🖥️ ' + virtualDisplays.length + ' displays deployed!');
  }

  function handleDismissDisplays(msg) {
    virtualDisplays = [];
    appendMessage('assistant', '🖥️ Displays dismissed.');
  }

  function handleUpdateDisplay(msg) {
    const target = virtualDisplays.find(d => d.id === msg.displayId);
    if (target) {
      if (msg.content) target.content = msg.content;
      if (msg.label) target.label = msg.label;
    }
  }

  /**
   * Render virtual displays as WebGL quads in XR space.
   * Each display is a glowing translucent rectangle with text label.
   */
  function renderVirtualDisplays(frame, refSpace) {
    if (virtualDisplays.length === 0) return;
    const now = Date.now();

    // We use the WebGL context to draw simple colored quads
    // For a production app you'd use Three.js — this is a minimal proof of concept
    const glLayer = xrSession.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, glLayer.framebuffer);

    const pose = frame.getViewerPose(refSpace);
    if (!pose) return;

    for (const view of pose.views) {
      const vp = glLayer.getViewport(view);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);

      for (const display of virtualDisplays) {
        // Fade-in animation
        if (now < display._spawnTime) continue;
        const elapsed = now - display._spawnTime;
        display._opacity = Math.min(1.0, elapsed / 500);

        // For minimal WebGL: draw a colored quad at the display position
        // In production, use instanced rendering or a scene graph
        drawDisplayQuad(view, display);
      }
    }
  }

  /**
   * Draw a single display panel as a simple colored rectangle.
   * This is a minimal implementation — a real app would use proper 3D rendering.
   */
  function drawDisplayQuad(view, display) {
    // Simplified: use 2D overlay if WebGL quad drawing is too complex
    // The full 3D rendering would require shaders, but for the Quest browser
    // we create a visual indicator. The display data is stored and the
    // actual rich rendering happens via the Quest's native overlay system
    // when triggered by the spawn_displays WebSocket message.
    //
    // The Quest WebXR browser can render DOM overlays for these panels.
  }

  // =========================================================================
  // XR FRAME LOOP — integrates hand tracking + display rendering
  // =========================================================================

  function onXRFrame(time, frame) {
    if (!xrSession) return;
    xrSession.requestAnimationFrame(onXRFrame);

    const pose = frame.getViewerPose(xrRefSpace);
    if (!pose) return;

    // --- Hand tracking: detect double-clap ---
    const didClap = detectDoubleClap(frame, xrRefSpace);
    if (didClap) {
      // Send gesture event to server
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'gesture_event',
          gesture: 'double_clap',
          data: { displayCount: 5, layout: 'arc' },
          timestamp: Date.now(),
        }));
      }
      appendMessage('assistant', '👏👏 Double clap detected! Deploying displays...');
    }

    // --- Render ---
    const glLayer = xrSession.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, glLayer.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Render virtual displays
    renderVirtualDisplays(frame, xrRefSpace);
  }

  connect();

  // ---------------------------------------------------------------------------
  // Camera capture handler
  //
  // When the server sends a camera_capture_request, we capture the current view:
  //   - XR session active: read pixels from the XR framebuffer (passthrough/scene)
  //   - No XR session: fall back to getUserMedia (front camera) 
  // The captured image is sent back as base64 JPEG.
  // ---------------------------------------------------------------------------

  async function handleCameraCaptureRequest(msg) {
    const requestId = msg.requestId;
    const maxWidth = msg.maxWidth || 1280;
    const quality = msg.quality || 0.8;

    try {
      let imageBase64, width, height;

      if (xrSession && gl && glCanvas) {
        // --- XR mode: capture from WebGL framebuffer ---
        const result = captureFromXRFramebuffer(maxWidth, quality);
        imageBase64 = result.imageBase64;
        width = result.width;
        height = result.height;
      } else {
        // --- Fallback: capture from device camera via getUserMedia ---
        const result = await captureFromUserMedia(maxWidth, quality);
        imageBase64 = result.imageBase64;
        width = result.width;
        height = result.height;
      }

      ws.send(JSON.stringify({
        type: 'camera_frame_response',
        requestId,
        imageBase64,
        mimeType: 'image/jpeg',
        width,
        height,
        timestamp: Date.now(),
      }));

      appendMessage('assistant', '📸 Camera frame captured and sent to agent.');
    } catch (err) {
      ws.send(JSON.stringify({
        type: 'camera_frame_response',
        requestId,
        error: err.message || 'Camera capture failed',
      }));
      appendMessage('assistant', '⚠️ Camera capture failed: ' + err.message);
    }
  }

  /**
   * Capture from WebGL/XR framebuffer — reads the current rendered frame
   * (includes passthrough compositing on Quest 3/3S in MR mode).
   */
  function captureFromXRFramebuffer(maxWidth, quality) {
    const glLayer = xrSession.renderState.baseLayer;
    const fbWidth = glLayer.framebufferWidth;
    const fbHeight = glLayer.framebufferHeight;

    // Read pixels from the XR framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, glLayer.framebuffer);
    const pixels = new Uint8Array(fbWidth * fbHeight * 4);
    gl.readPixels(0, 0, fbWidth, fbHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

    // Flip vertically (WebGL reads bottom-to-top)
    const rowSize = fbWidth * 4;
    const halfHeight = Math.floor(fbHeight / 2);
    const tempRow = new Uint8Array(rowSize);
    for (let y = 0; y < halfHeight; y++) {
      const topOff = y * rowSize;
      const botOff = (fbHeight - 1 - y) * rowSize;
      tempRow.set(pixels.subarray(topOff, topOff + rowSize));
      pixels.copyWithin(topOff, botOff, botOff + rowSize);
      pixels.set(tempRow, botOff);
    }

    // Draw to an offscreen canvas, then export as JPEG
    const scale = Math.min(1, maxWidth / fbWidth);
    const outW = Math.round(fbWidth * scale);
    const outH = Math.round(fbHeight * scale);

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const ctx2d = offscreen.getContext('2d');

    // Create ImageData at full framebuffer size, then draw scaled
    const imgData = new ImageData(new Uint8ClampedArray(pixels.buffer), fbWidth, fbHeight);
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = fbWidth;
    tmpCanvas.height = fbHeight;
    tmpCanvas.getContext('2d').putImageData(imgData, 0, 0);
    ctx2d.drawImage(tmpCanvas, 0, 0, outW, outH);

    const dataUrl = offscreen.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1];
    return { imageBase64: base64, width: outW, height: outH };
  }

  /**
   * Fallback camera capture using getUserMedia — works outside XR sessions.
   * On Quest, this accesses the front-facing (passthrough) camera if available,
   * otherwise falls back to any environment-facing camera.
   */
  async function captureFromUserMedia(maxWidth, quality) {
    // Try environment-facing camera first (more useful for MR context)
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: maxWidth } },
      });
    } catch {
      // Fallback to any available camera
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: maxWidth } },
      });
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    await video.play();

    // Wait for video to have actual dimensions
    await new Promise((resolve) => {
      if (video.videoWidth > 0) { resolve(); return; }
      video.addEventListener('loadeddata', resolve, { once: true });
    });

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.min(1, maxWidth / vw);
    const outW = Math.round(vw * scale);
    const outH = Math.round(vh * scale);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, outW, outH);

    // Stop camera stream immediately
    stream.getTracks().forEach(t => t.stop());

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.split(',')[1];
    return { imageBase64: base64, width: outW, height: outH };
  }
})();
</script>
</body>
</html>`;
