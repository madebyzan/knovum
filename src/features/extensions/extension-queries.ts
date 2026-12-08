import { queryOptions } from "@tanstack/vue-query";

import { listMcpConnections } from "../../foundation/extensions/connection-operations";
import { EXTENSION_QUERY_KEY } from "../../foundation/extensions/extension-availability-query";
import { listConnectorAccounts, listConnectorDefinitions } from "./integrations/connector-operations";
import { listPluginInstallations, searchPlugins } from "./plugins/plugin-operations";
import { listSkills, readSkill } from "./skills/skill-operations";

export const pluginQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "plugins"],
  queryFn: listPluginInstallations,
});
export const skillQuery = queryOptions({ queryKey: [...EXTENSION_QUERY_KEY, "skills"], queryFn: listSkills });
export const connectionQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "connections"],
  queryFn: listMcpConnections,
});
export const accountQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "accounts"],
  queryFn: listConnectorAccounts,
});
export const connectorQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "connectors"],
  queryFn: listConnectorDefinitions,
});
export const marketplaceQuery = queryOptions({
  queryKey: [...EXTENSION_QUERY_KEY, "marketplaces"],
  queryFn: () => searchPlugins(""),
});

export function skillContentQuery(skillId: string, digest: string) {
  return queryOptions({
    queryKey: [...EXTENSION_QUERY_KEY, "skill-content", skillId, digest],
    queryFn: () => readSkill(skillId),
  });
}
