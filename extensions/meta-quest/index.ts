import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { emptyPluginConfigSchema } from "openclaw/plugin-sdk";
import { metaQuestPlugin } from "./src/channel.js";
import { registerMetaQuestHttpRoutes } from "./src/http.js";
import { setMetaQuestRuntime } from "./src/runtime.js";
import { registerMetaQuestTools } from "./src/tools.js";

const plugin = {
  id: "meta-quest",
  name: "Meta Quest",
  description: "Meta Quest VR/MR channel plugin for immersive AI assistant interaction",
  configSchema: emptyPluginConfigSchema(),
  register(api: OpenClawPluginApi) {
    setMetaQuestRuntime(api.runtime);
    api.registerChannel({ plugin: metaQuestPlugin });
    registerMetaQuestHttpRoutes(api);
    registerMetaQuestTools(api);
  },
};

export default plugin;
