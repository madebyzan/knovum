import { queryOptions } from "@tanstack/vue-query";

import type { AgentExtensionAvailability } from "../../shared/contracts/generated/extensions/AgentExtensionAvailability";
import { invokeCommand } from "../ipc/invoke-command";

export const EXTENSION_QUERY_KEY = ["agent-extensions"] as const;

export const extensionAvailabilityQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "availability"],
  queryFn: () =>
    invokeCommand<AgentExtensionAvailability>("plugin:extensions|get_agent_extension_availability"),
});
