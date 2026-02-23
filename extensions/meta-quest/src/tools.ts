import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import {
  getConnectedDevices,
  broadcastToDevices,
  sendToDevice,
  requestCameraFrame,
} from "./ws-server.js";
import {
  generateDisplayLayout,
  getActiveDisplays,
  clearActiveDisplays,
  type DisplayLayout,
} from "./gestures.js";

/**
 * Register Meta Quest-specific agent tools.
 *
 * These tools allow the AI agent to interact with the VR environment:
 * - Send spatial notifications (positioned in 3D space)
 * - Query connected Quest devices
 * - Capture passthrough camera frames
 */
export function registerMetaQuestTools(api: OpenClawPluginApi): void {
  const json = (payload: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    details: payload,
  });

  // --- Tool: quest_notify — Send a spatial notification to the VR user ---
  api.registerTool(
    {
      name: "quest_notify",
      label: "Quest Notify",
      description:
        "Send a spatial notification to the user's Meta Quest VR/MR headset. " +
        "The notification appears as a floating panel in 3D space.",
      parameters: {
        type: "object" as const,
        properties: {
          message: {
            type: "string" as const,
            description: "The notification text to display.",
          },
          deviceId: {
            type: "string" as const,
            description: "Target device ID. Omit to broadcast to all connected devices.",
          },
        },
        required: ["message"],
      },
      async execute(_toolCallId: string, params: Record<string, unknown>) {
        const message = String(params.message ?? "");
        const deviceId = typeof params.deviceId === "string" ? params.deviceId : undefined;

        const payload = JSON.stringify({
          type: "spatial_notification",
          text: message,
          position: { x: 0, y: 1.5, z: -2 },
          timestamp: Date.now(),
        });

        if (deviceId) {
          const ok = sendToDevice(deviceId, payload);
          return json(
            ok
              ? { sent: true, deviceId }
              : { sent: false, error: `Device ${deviceId} not found or disconnected.` },
          );
        }

        const sent = broadcastToDevices(payload);
        return json(
          sent > 0
            ? { sent: true, deviceCount: sent }
            : { sent: false, error: "No Meta Quest devices connected." },
        );
      },
    },
    { name: "quest_notify" },
  );

  // --- Tool: quest_devices — List connected Quest devices ---
  api.registerTool(
    {
      name: "quest_devices",
      label: "Quest Devices",
      description: "List all currently connected Meta Quest VR/MR headsets.",
      parameters: {
        type: "object" as const,
        properties: {},
      },
      async execute() {
        const devices = getConnectedDevices();
        return json({
          count: devices.length,
          devices: devices.map((d) => ({
            id: d.id,
            name: d.name,
            connectedAt: new Date(d.connectedAt).toISOString(),
          })),
        });
      },
    },
    { name: "quest_devices" },
  );

  // --- Tool: quest_haptic — Trigger haptic feedback on Quest controllers ---
  api.registerTool(
    {
      name: "quest_haptic",
      label: "Quest Haptic",
      description:
        "Trigger haptic feedback (vibration) on the user's Meta Quest controllers. " +
        "Use this to provide tactile confirmation of actions.",
      parameters: {
        type: "object" as const,
        properties: {
          hand: {
            type: "string" as const,
            description: "Which hand: 'left', 'right', or 'both'. Default: 'both'.",
          },
          intensity: {
            type: "number" as const,
            description: "Vibration intensity from 0.0 to 1.0. Default: 0.5.",
          },
          durationMs: {
            type: "number" as const,
            description: "Duration in milliseconds. Default: 200.",
          },
          deviceId: {
            type: "string" as const,
            description: "Target device ID. Omit to send to all devices.",
          },
        },
      },
      async execute(_toolCallId: string, params: Record<string, unknown>) {
        const hand = typeof params.hand === "string" ? params.hand : "both";
        const intensity = Math.min(1, Math.max(0, Number(params.intensity ?? 0.5)));
        const durationMs = Number(params.durationMs ?? 200);
        const deviceId = typeof params.deviceId === "string" ? params.deviceId : undefined;

        const payload = JSON.stringify({
          type: "haptic_feedback",
          hand,
          intensity,
          durationMs,
          timestamp: Date.now(),
        });

        if (deviceId) {
          const ok = sendToDevice(deviceId, payload);
          return json(ok ? { sent: true } : { sent: false, error: "Device not found." });
        }

        const sent = broadcastToDevices(payload);
        return json(
          sent > 0
            ? { sent: true, deviceCount: sent }
            : { sent: false, error: "No Meta Quest devices connected." },
        );
      },
    },
    { name: "quest_haptic" },
  );

  // --- Tool: quest_spatial_anchor — Place a spatial anchor in VR ---
  api.registerTool(
    {
      name: "quest_spatial_anchor",
      label: "Quest Spatial Anchor",
      description:
        "Place a persistent spatial anchor (a label/panel pinned to a location in VR/MR space). " +
        "Useful for leaving notes or markers in the user's environment.",
      parameters: {
        type: "object" as const,
        properties: {
          label: {
            type: "string" as const,
            description: "Text content for the spatial anchor.",
          },
          color: {
            type: "string" as const,
            description: "Hex color for the anchor panel. Default: '#3b82f6'.",
          },
          deviceId: {
            type: "string" as const,
            description: "Target device ID. Omit to broadcast.",
          },
        },
        required: ["label"],
      },
      async execute(_toolCallId: string, params: Record<string, unknown>) {
        const label = String(params.label ?? "");
        const color = typeof params.color === "string" ? params.color : "#3b82f6";
        const deviceId = typeof params.deviceId === "string" ? params.deviceId : undefined;
        const anchorId = `anchor-${Date.now()}`;

        const payload = JSON.stringify({
          type: "spatial_anchor",
          anchorId,
          label,
          position: { x: 0, y: 1.6, z: -1.5 },
          color,
          timestamp: Date.now(),
        });

        if (deviceId) {
          const ok = sendToDevice(deviceId, payload);
          return json(
            ok
              ? { placed: true, anchorId, label }
              : { placed: false, error: "Device not found." },
          );
        }

        const sent = broadcastToDevices(payload);
        return json(
          sent > 0
            ? { placed: true, anchorId, label, deviceCount: sent }
            : { placed: false, error: "No Meta Quest devices connected." },
        );
      },
    },
    { name: "quest_spatial_anchor" },
  );

  // --- Tool: quest_displays — Deploy/dismiss Iron Man-style virtual displays ---
  api.registerTool(
    {
      name: "quest_displays",
      label: "Quest Displays",
      description:
        "Deploy or dismiss multiple virtual holographic displays in the user's VR/MR space, " +
        "Iron Man / JARVIS style. Displays can be arranged in an arc, grid, surround (360°), " +
        "or stack layout. Each display can show text content. " +
        "The user can also trigger this by clapping twice (double-clap gesture). " +
        "Use action='spawn' to create displays, 'dismiss' to remove them, " +
        "'update' to change content on a specific display, or 'list' to see active displays.",
      parameters: {
        type: "object" as const,
        properties: {
          action: {
            type: "string" as const,
            description: "Action: 'spawn', 'dismiss', 'update', or 'list'.",
          },
          count: {
            type: "number" as const,
            description: "Number of displays to spawn (1-12). Default: 5.",
          },
          layout: {
            type: "string" as const,
            description: "Layout: 'arc' (semicircle), 'grid', 'surround' (360°), or 'stack'. Default: 'arc'.",
          },
          displayId: {
            type: "string" as const,
            description: "Target display ID (for 'update' action).",
          },
          content: {
            type: "string" as const,
            description: "Text content to show on a display (for 'update' action or to label 'spawn' displays).",
          },
          deviceId: {
            type: "string" as const,
            description: "Target device ID. Omit to use the first connected device.",
          },
        },
        required: ["action"],
      },
      async execute(_toolCallId: string, params: Record<string, unknown>) {
        const action = String(params.action ?? "spawn");
        const deviceId = typeof params.deviceId === "string" ? params.deviceId : undefined;

        // Resolve target device
        let targetDeviceId = deviceId;
        if (!targetDeviceId) {
          const devices = getConnectedDevices();
          if (devices.length === 0) {
            return json({ ok: false, error: "No Meta Quest devices connected." });
          }
          targetDeviceId = devices[0].id;
        }

        switch (action) {
          case "spawn": {
            const count = Math.min(12, Math.max(1, Number(params.count ?? 5)));
            const layout = (typeof params.layout === "string" ? params.layout : "arc") as DisplayLayout;
            const content = typeof params.content === "string" ? params.content : undefined;

            const displays = generateDisplayLayout(count, layout);
            if (content) {
              displays.forEach((d) => { d.content = content; });
            }

            sendToDevice(
              targetDeviceId,
              JSON.stringify({
                type: "spawn_displays",
                displays,
                animation: "iron_man_deploy",
                timestamp: Date.now(),
              }),
            );

            return json({
              ok: true,
              action: "spawn",
              count: displays.length,
              layout,
              displays: displays.map((d) => ({ id: d.id, label: d.label, position: d.position })),
            });
          }

          case "dismiss": {
            clearActiveDisplays(targetDeviceId);
            sendToDevice(
              targetDeviceId,
              JSON.stringify({
                type: "dismiss_displays",
                animation: "fade_out",
                timestamp: Date.now(),
              }),
            );
            return json({ ok: true, action: "dismiss" });
          }

          case "update": {
            const displayId = typeof params.displayId === "string" ? params.displayId : undefined;
            const content = typeof params.content === "string" ? params.content : undefined;
            if (!displayId) {
              return json({ ok: false, error: "displayId is required for update action." });
            }
            sendToDevice(
              targetDeviceId,
              JSON.stringify({
                type: "update_display",
                displayId,
                content: content ?? "",
                timestamp: Date.now(),
              }),
            );
            return json({ ok: true, action: "update", displayId });
          }

          case "list": {
            const displays = getActiveDisplays(targetDeviceId);
            return json({
              ok: true,
              action: "list",
              count: displays.length,
              displays: displays.map((d) => ({
                id: d.id,
                label: d.label,
                position: d.position,
                content: d.content,
              })),
            });
          }

          default:
            return json({ ok: false, error: `Unknown action: ${action}. Use spawn, dismiss, update, or list.` });
        }
      },
    },
    { name: "quest_displays" },
  );

  // --- Tool: quest_camera_capture — Capture passthrough/camera frame from Quest ---
  api.registerTool(
    {
      name: "quest_camera_capture",
      label: "Quest Camera Capture",
      description:
        "Capture the current passthrough camera view (or XR scene) from a connected Meta Quest headset. " +
        "Returns a base64-encoded JPEG image of what the user is currently seeing through the " +
        "Quest's passthrough cameras (mixed reality view) or the rendered VR scene. " +
        "Useful for understanding the user's physical environment, reading text on real-world objects, " +
        "identifying items, or providing context-aware assistance based on surroundings.",
      parameters: {
        type: "object" as const,
        properties: {
          deviceId: {
            type: "string" as const,
            description:
              "Target device ID. If omitted, captures from the first connected Quest device.",
          },
          maxWidth: {
            type: "number" as const,
            description:
              "Maximum image width in pixels. Default: 1280.",
          },
          quality: {
            type: "number" as const,
            description: "JPEG compression quality from 0.0 to 1.0. Default: 0.8.",
          },
          prompt: {
            type: "string" as const,
            description:
              "Optional prompt describing what to look for in the captured image.",
          },
        },
      },
      async execute(_toolCallId: string, params: Record<string, unknown>) {
        const deviceId = typeof params.deviceId === "string" ? params.deviceId : undefined;
        const maxWidth = typeof params.maxWidth === "number" ? params.maxWidth : undefined;
        const quality = typeof params.quality === "number" ? params.quality : undefined;
        const prompt = typeof params.prompt === "string" ? params.prompt : undefined;

        // Determine target device
        let targetDeviceId = deviceId;
        if (!targetDeviceId) {
          const devices = getConnectedDevices();
          if (devices.length === 0) {
            return json({ captured: false, error: "No Meta Quest devices connected." });
          }
          targetDeviceId = devices[0].id;
        }

        try {
          const frame = await requestCameraFrame(targetDeviceId, {
            maxWidth,
            quality,
            timeoutMs: 15_000,
          });

          const sizeKB = Math.round((frame.imageBase64.length * 3) / 4 / 1024);
          const lines = [
            `Camera frame captured from device ${targetDeviceId}.`,
            `Resolution: ${frame.width}\u00d7${frame.height} | Size: ~${sizeKB} KB | Format: ${frame.mimeType}`,
            prompt ? `Analysis prompt: ${prompt}` : "",
            "",
            `[Image data below as base64-encoded ${frame.mimeType}]`,
            `data:${frame.mimeType};base64,${frame.imageBase64}`,
          ]
            .filter(Boolean)
            .join("\n");

          return {
            content: [{ type: "text" as const, text: lines }],
            details: {
              captured: true,
              deviceId: targetDeviceId,
              width: frame.width,
              height: frame.height,
              sizeKB,
              mimeType: frame.mimeType,
            },
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return json({ captured: false, error: msg });
        }
      },
    },
    { name: "quest_camera_capture" },
  );
}
