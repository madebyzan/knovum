import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { McpConnection } from "../../../shared/contracts/generated/extensions/McpConnection";
import type { McpResourceContent } from "../../../shared/contracts/generated/extensions/McpResourceContent";
import type { McpResourceSelection } from "../../../shared/contracts/generated/extensions/McpResourceSelection";
import type { PreparedMcpResourceImport } from "../../../shared/contracts/generated/spaces/PreparedMcpResourceImport";
import type { SpaceImportSessionLabels } from "../assets/import-contract";
import { spaceImportContext } from "../session/import/import-context";
import { importSpaceSource } from "../session/import/import-session";
import { useSpaceStore } from "../session/space-store";

interface McpResourceImportInput {
  connection: McpConnection;
  selection: McpResourceSelection;
  content: McpResourceContent;
  contentIndex: number;
  labels: SpaceImportSessionLabels;
}
export async function importMcpResource(input: McpResourceImportInput) {
  const store = useSpaceStore();
  const context = spaceImportContext();
  const { connection, selection, content, contentIndex, labels } = input;
  const spaceId = store.activeSpaceId;
  if (!spaceId) throw new Error("Space is required for a resource import");
  const position = store.nextInsertionPoint();
  const staged = await invokeCommand<PreparedMcpResourceImport>("plugin:spaces|stage_mcp_resource_import", {
    connectionId: connection.id,
    revision: connection.revision,
    catalogDigest: content.catalogDigest,
    selection,
    contentDigest: content.digest,
    contentIndex,
  });
  return importSpaceSource({
    context,
    spaceId,
    position,
    labels,
    source: {
      externalSource: staged.externalSource,
      prepare: async () => staged.prepared,
      dispose: () =>
        invokeCommand("plugin:spaces|discard_mcp_resource_import", { stagingId: staged.stagingId }),
    },
  });
}
