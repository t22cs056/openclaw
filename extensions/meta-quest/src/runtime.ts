import type { PluginRuntime } from "openclaw/plugin-sdk";

let runtime: PluginRuntime | null = null;

export function setMetaQuestRuntime(r: PluginRuntime): void {
  runtime = r;
}

export function getMetaQuestRuntime(): PluginRuntime {
  if (!runtime) {
    throw new Error("Meta Quest runtime not initialized — plugin not registered");
  }
  return runtime;
}
