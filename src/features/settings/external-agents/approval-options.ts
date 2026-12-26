export function buildApprovalModeOptions(t: (key: string) => string) {
  return [
    {
      value: "read_only",
      label: t("settings.agents.policy.permissions.readOnly"),
      description: t("settings.agents.policy.permissions.readOnlyDesc"),
    },
    {
      value: "workspace_auto",
      label: t("settings.agents.policy.permissions.workspaceAuto"),
      description: t("settings.agents.policy.permissions.workspaceAutoDesc"),
    },
    {
      value: "full_access",
      label: t("settings.agents.policy.permissions.fullAccess"),
      description: t("settings.agents.policy.permissions.fullAccessDesc"),
    },
  ] as const;
}
