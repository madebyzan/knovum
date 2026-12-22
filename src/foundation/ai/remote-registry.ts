import { z } from "zod";

import type { RemoteRegistrySyncOutcome } from "../../shared/contracts/generated/ai/RemoteRegistrySyncOutcome";
import { invokeCommand } from "../ipc/invoke-command";

const remoteRegistrySyncOutcomeSchema: z.ZodType<RemoteRegistrySyncOutcome> = z
  .object({
    status: z.enum(["updated", "up_to_date", "disabled", "failed"]),
    version: z.coerce.number().int().min(0),
    providerCount: z.number().int().min(0),
    modelCount: z.number().int().min(0),
    agentCount: z.number().int().min(0),
    error: z.string().min(1).optional(),
  })
  .strict()
  .transform(({ error, ...rest }): RemoteRegistrySyncOutcome =>
    error !== undefined ? { ...rest, error } : rest,
  );

export async function syncRemoteRegistry(): Promise<RemoteRegistrySyncOutcome> {
  return remoteRegistrySyncOutcomeSchema.parse(
    await invokeCommand<RemoteRegistrySyncOutcome>("plugin:ai|sync_remote_registry"),
  );
}
