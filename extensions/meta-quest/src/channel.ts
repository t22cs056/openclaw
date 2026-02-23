import type {
  ChannelPlugin,
  ChannelAccountSnapshot,
  ChannelStatusIssue,
  OpenClawConfig,
} from "openclaw/plugin-sdk";
import {
  getConnectedDevices,
  broadcastToDevices,
  disconnectAllDevices,
} from "./ws-server.js";

// ---------------------------------------------------------------------------
// Config types
// ---------------------------------------------------------------------------

export type MetaQuestConfig = {
  enabled?: boolean;
  /** WebSocket port for Quest client connections (default: 18800). */
  wsPort?: number;
  /** Shared secret for device handshake. */
  pairingSecret?: string;
};

export type ResolvedMetaQuestAccount = {
  accountId: string;
  enabled: boolean;
  wsPort: number;
  pairingSecret: string | undefined;
};

const DEFAULT_ACCOUNT_ID = "default";
const DEFAULT_WS_PORT = 18800;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readQuestConfig(cfg: OpenClawConfig): MetaQuestConfig {
  const channels = cfg.channels as Record<string, unknown> | undefined;
  const raw = channels?.["meta-quest"];
  if (!raw || typeof raw !== "object") {
    return {};
  }
  return raw as MetaQuestConfig;
}

function resolveAccount(cfg: OpenClawConfig, _accountId?: string): ResolvedMetaQuestAccount {
  const qc = readQuestConfig(cfg);
  return {
    accountId: DEFAULT_ACCOUNT_ID,
    enabled: qc.enabled !== false,
    wsPort: qc.wsPort ?? DEFAULT_WS_PORT,
    pairingSecret: qc.pairingSecret,
  };
}

// ---------------------------------------------------------------------------
// Channel metadata
// ---------------------------------------------------------------------------

const meta = {
  id: "meta-quest" as const,
  label: "Meta Quest",
  selectionLabel: "Meta Quest (VR/MR)",
  detailLabel: "Meta Quest VR/MR",
  docsPath: "/channels/meta-quest",
  docsLabel: "meta-quest",
  blurb: "Interact with your AI assistant in VR/MR via Meta Quest headset.",
  systemImage: "visionpro",
};

// ---------------------------------------------------------------------------
// Channel plugin
// ---------------------------------------------------------------------------

export const metaQuestPlugin: ChannelPlugin<ResolvedMetaQuestAccount> = {
  id: "meta-quest",
  meta: {
    ...meta,
    quickstartAllowFrom: false,
  },
  capabilities: {
    chatTypes: ["direct"],
    reactions: false,
    threads: false,
    media: true,
    nativeCommands: false,
    blockStreaming: true,
  },
  reload: { configPrefixes: ["channels.meta-quest"] },

  // -- Config adapter -------------------------------------------------------
  config: {
    listAccountIds: () => [DEFAULT_ACCOUNT_ID],
    resolveAccount: (cfg, accountId) => resolveAccount(cfg, accountId ?? undefined),
    defaultAccountId: () => DEFAULT_ACCOUNT_ID,
    isConfigured: (account) => account.enabled,
    describeAccount: (account): ChannelAccountSnapshot => ({
      accountId: account.accountId,
      enabled: account.enabled,
      configured: account.enabled,
    }),
  },

  // -- Status adapter -------------------------------------------------------
  status: {
    defaultRuntime: {
      accountId: DEFAULT_ACCOUNT_ID,
      running: false,
      lastStartAt: null,
      lastStopAt: null,
      lastError: null,
    },
    collectStatusIssues: (accounts) => {
      const issues: ChannelStatusIssue[] = [];
      for (const account of accounts) {
        if (!account.enabled) {
          issues.push({
            channel: "meta-quest",
            accountId: account.accountId ?? DEFAULT_ACCOUNT_ID,
            kind: "config",
            message: "Meta Quest channel is disabled.",
          });
        }
      }
      return issues;
    },
    probeAccount: async ({ account }) => {
      const devices = getConnectedDevices();
      return {
        ok: devices.length > 0,
        deviceCount: devices.length,
        devices: devices.map((d) => ({
          id: d.id,
          name: d.name,
          connectedAt: d.connectedAt,
        })),
      };
    },
    buildAccountSnapshot: ({ account, runtime, probe }) => ({
      accountId: account.accountId,
      enabled: account.enabled,
      configured: true,
      running: runtime?.running ?? false,
      lastStartAt: runtime?.lastStartAt ?? null,
      lastStopAt: runtime?.lastStopAt ?? null,
      lastError: runtime?.lastError ?? null,
      mode: "websocket",
      probe,
    }),
  },

  // -- Gateway adapter (start/stop) -----------------------------------------
  gateway: {
    startAccount: async (ctx) => {
      const account = ctx.account;
      if (!account.enabled) {
        return;
      }
      const { startWsServer } = await import("./ws-server.js");
      startWsServer({
        port: account.wsPort,
        pairingSecret: account.pairingSecret,
        onMessage: (device, message) => {
          ctx.log?.info(
            `Meta Quest message from ${device.name}: ${message.text ?? "(media)"}`,
          );
        },
      });
      ctx.log?.info(`Meta Quest WebSocket server started on port ${account.wsPort}`);
    },
    stopAccount: async () => {
      const { stopWsServer } = await import("./ws-server.js");
      stopWsServer();
      disconnectAllDevices();
    },
  },

  // -- Outbound adapter (send to Quest) -------------------------------------
  outbound: {
    deliveryMode: "direct",
    sendText: async (ctx) => {
      const payload = {
        type: "assistant_message" as const,
        text: ctx.text,
        timestamp: Date.now(),
      };
      broadcastToDevices(JSON.stringify(payload));
      return {
        channel: "meta-quest" as const,
        messageId: `quest-${Date.now()}`,
      };
    },
    sendMedia: async (ctx) => {
      const payload = {
        type: "assistant_media" as const,
        mediaUrl: ctx.mediaUrl,
        text: ctx.text,
        timestamp: Date.now(),
      };
      broadcastToDevices(JSON.stringify(payload));
      return {
        channel: "meta-quest" as const,
        messageId: `quest-media-${Date.now()}`,
      };
    },
  },
};
