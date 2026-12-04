import { useQuery, useQueryClient } from "@tanstack/vue-query";

import { getMcpClientAccess, revokeMcpClient, updateMcpClientAccess } from "./mcp-access-operations";

const MCP_CLIENT_ACCESS_KEY = ["settings", "mcp-client-access"] as const;
const REFRESH_INTERVAL_MS = 10_000;

export function useMcpClientAccess() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: MCP_CLIENT_ACCESS_KEY,
    queryFn: getMcpClientAccess,
    refetchInterval: REFRESH_INTERVAL_MS,
  });

  async function update(enabled: boolean, port: number) {
    const access = await updateMcpClientAccess(enabled, port);
    queryClient.setQueryData(MCP_CLIENT_ACCESS_KEY, access);
  }

  async function revoke(authorizationId: string) {
    await revokeMcpClient(authorizationId);
    await queryClient.invalidateQueries({ queryKey: MCP_CLIENT_ACCESS_KEY });
  }

  return { query, update, revoke };
}
