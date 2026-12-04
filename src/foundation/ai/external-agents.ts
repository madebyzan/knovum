import { z } from "zod";

import type { ExternalAgentDescriptor } from "../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../shared/contracts/generated/ai/ExternalAgentInstallation";
import { invokeCommand } from "../ipc/invoke-command";
import { externalAgentDescriptorSchema, externalAgentInstallationSchema } from "./schema/external-agents";

export async function loadExternalAgentDescriptors(): Promise<ExternalAgentDescriptor[]> {
  const descriptors = await invokeCommand<ExternalAgentDescriptor[]>(
    "plugin:ai|list_external_agent_descriptors",
  );
  return z.array(externalAgentDescriptorSchema).parse(descriptors);
}

export async function detectExternalAgentInstallations(): Promise<ExternalAgentInstallation[]> {
  const runtimes = await invokeCommand<ExternalAgentInstallation[]>(
    "plugin:ai|detect_external_agent_installations",
  );
  return z.array(externalAgentInstallationSchema).parse(runtimes);
}
