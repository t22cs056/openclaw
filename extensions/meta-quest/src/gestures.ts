import { broadcastToDevices, sendToDevice } from "./ws-server.js";
import { getMetaQuestRuntime } from "./runtime.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GestureEvent = {
  type: "double_clap" | "palm_up" | "fist_close" | "swipe_dismiss";
  deviceId: string;
  timestamp: number;
  data?: Record<string, unknown>;
};

export type DisplayLayout = "arc" | "grid" | "stack" | "surround";

export type VirtualDisplay = {
  id: string;
  label: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  width: number;
  height: number;
  content?: string;
};

// ---------------------------------------------------------------------------
// Display layout generators
//
// These compute positions for N virtual displays arranged around the user,
// Iron Man / JARVIS style.
// ---------------------------------------------------------------------------

/**
 * Generate an arc of displays in front of the user (like Tony Stark's lab).
 * Displays fan out in a semicircle at eye level.
 */
function generateArcLayout(count: number): VirtualDisplay[] {
  const displays: VirtualDisplay[] = [];
  const radius = 2.0; // meters from user
  const arcAngle = Math.min(count * 30, 150); // total arc in degrees
  const startAngle = -arcAngle / 2;
  const step = count > 1 ? arcAngle / (count - 1) : 0;

  for (let i = 0; i < count; i++) {
    const angleDeg = startAngle + step * i;
    const angleRad = (angleDeg * Math.PI) / 180;
    displays.push({
      id: `display-${Date.now()}-${i}`,
      label: `Display ${i + 1}`,
      position: {
        x: Math.round(Math.sin(angleRad) * radius * 100) / 100,
        y: 1.5, // eye level
        z: Math.round(-Math.cos(angleRad) * radius * 100) / 100,
      },
      rotation: {
        x: 0,
        y: Math.round(-angleDeg * 100) / 100, // face the user
        z: 0,
      },
      width: 0.8,
      height: 0.5,
    });
  }
  return displays;
}

/**
 * Generate a grid of displays (e.g. 2x2, 2x3) centered in front of the user.
 */
function generateGridLayout(count: number): VirtualDisplay[] {
  const displays: VirtualDisplay[] = [];
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const spacing = 0.9; // meters between display centers
  const startX = -((cols - 1) * spacing) / 2;
  const startY = 1.5 + ((rows - 1) * spacing) / 2;

  let idx = 0;
  for (let r = 0; r < rows && idx < count; r++) {
    for (let c = 0; c < cols && idx < count; c++) {
      displays.push({
        id: `display-${Date.now()}-${idx}`,
        label: `Display ${idx + 1}`,
        position: {
          x: Math.round((startX + c * spacing) * 100) / 100,
          y: Math.round((startY - r * spacing) * 100) / 100,
          z: -2.0,
        },
        rotation: { x: 0, y: 0, z: 0 },
        width: 0.75,
        height: 0.5,
      });
      idx++;
    }
  }
  return displays;
}

/**
 * Generate displays surrounding the user (360° around, useful for monitoring).
 */
function generateSurroundLayout(count: number): VirtualDisplay[] {
  const displays: VirtualDisplay[] = [];
  const radius = 2.5;
  const step = 360 / count;

  for (let i = 0; i < count; i++) {
    const angleDeg = step * i;
    const angleRad = (angleDeg * Math.PI) / 180;
    displays.push({
      id: `display-${Date.now()}-${i}`,
      label: `Display ${i + 1}`,
      position: {
        x: Math.round(Math.sin(angleRad) * radius * 100) / 100,
        y: 1.5,
        z: Math.round(-Math.cos(angleRad) * radius * 100) / 100,
      },
      rotation: {
        x: 0,
        y: Math.round(-angleDeg * 100) / 100,
        z: 0,
      },
      width: 0.8,
      height: 0.5,
    });
  }
  return displays;
}

/**
 * Generate a vertical stack of displays (like overlapping windows).
 */
function generateStackLayout(count: number): VirtualDisplay[] {
  const displays: VirtualDisplay[] = [];
  const baseY = 1.2;
  const offsetY = 0.15; // slight vertical offset per layer
  const offsetX = 0.1; // slight horizontal offset per layer

  for (let i = 0; i < count; i++) {
    displays.push({
      id: `display-${Date.now()}-${i}`,
      label: `Display ${i + 1}`,
      position: {
        x: Math.round((-0.3 + i * offsetX) * 100) / 100,
        y: Math.round((baseY + i * offsetY) * 100) / 100,
        z: Math.round((-1.8 + i * 0.05) * 100) / 100,
      },
      rotation: { x: 0, y: 0, z: 0 },
      width: 0.9,
      height: 0.6,
    });
  }
  return displays;
}

// ---------------------------------------------------------------------------
// Layout selector
// ---------------------------------------------------------------------------

export function generateDisplayLayout(
  count: number,
  layout: DisplayLayout = "arc",
): VirtualDisplay[] {
  switch (layout) {
    case "arc":
      return generateArcLayout(count);
    case "grid":
      return generateGridLayout(count);
    case "surround":
      return generateSurroundLayout(count);
    case "stack":
      return generateStackLayout(count);
    default:
      return generateArcLayout(count);
  }
}

// ---------------------------------------------------------------------------
// Gesture → Action handler
//
// When the client detects a gesture (e.g. double-clap) it sends a
// { type: "gesture_event", gesture: "double_clap", ... } message.
// This handler maps gestures to actions.
// ---------------------------------------------------------------------------

/** Active displays per device */
const activeDisplays = new Map<string, VirtualDisplay[]>();

export function getActiveDisplays(deviceId?: string): VirtualDisplay[] {
  if (deviceId) {
    return activeDisplays.get(deviceId) ?? [];
  }
  const all: VirtualDisplay[] = [];
  for (const displays of activeDisplays.values()) {
    all.push(...displays);
  }
  return all;
}

export function clearActiveDisplays(deviceId: string): void {
  activeDisplays.delete(deviceId);
}

/**
 * Handle an inbound gesture event from a Quest device.
 * Returns true if the gesture was recognized and acted upon.
 */
export function handleGestureEvent(
  deviceId: string,
  gesture: GestureEvent,
): boolean {
  const log = getMetaQuestRuntime().logging.getChildLogger({ plugin: "meta-quest" });

  switch (gesture.type) {
    case "double_clap": {
      // Iron Man style: spawn virtual displays around the user
      const count = typeof gesture.data?.displayCount === "number"
        ? Math.min(Math.max(gesture.data.displayCount, 1), 12)
        : 5;
      const layout = (typeof gesture.data?.layout === "string"
        ? gesture.data.layout
        : "arc") as DisplayLayout;

      const displays = generateDisplayLayout(count, layout);
      activeDisplays.set(deviceId, displays);

      log.info(`Double-clap detected from ${deviceId}: spawning ${count} displays (${layout})`);

      // Send display spawn command to the device
      sendToDevice(
        deviceId,
        JSON.stringify({
          type: "spawn_displays",
          displays,
          animation: "iron_man_deploy",
          timestamp: Date.now(),
        }),
      );

      // Also notify the agent about the gesture
      return true;
    }

    case "swipe_dismiss": {
      // Dismiss all virtual displays
      const hadDisplays = activeDisplays.has(deviceId);
      activeDisplays.delete(deviceId);

      if (hadDisplays) {
        log.info(`Swipe-dismiss from ${deviceId}: clearing all displays`);
        sendToDevice(
          deviceId,
          JSON.stringify({
            type: "dismiss_displays",
            animation: "fade_out",
            timestamp: Date.now(),
          }),
        );
      }
      return hadDisplays;
    }

    case "palm_up": {
      // Show a quick info panel on the palm — send current time / status
      sendToDevice(
        deviceId,
        JSON.stringify({
          type: "palm_display",
          text: new Date().toLocaleTimeString(),
          timestamp: Date.now(),
        }),
      );
      log.info(`Palm-up gesture from ${deviceId}: showing palm display`);
      return true;
    }

    default:
      return false;
  }
}
