const ERROR_MATCHERS: ReadonlyArray<{
  readonly patterns: readonly string[];
  readonly key: string;
}> = [
  {
    patterns: ["no tab with given id", "target closed"],
    key: "spaces.publishing.center.errors.tabClosed",
  },
  {
    patterns: ["did not become ready", "timed out", "timeout"],
    key: "spaces.publishing.center.errors.editorTimeout",
  },
  {
    patterns: ["not logged in", "login", "unauthorized"],
    key: "spaces.publishing.center.errors.loginRequired",
  },
  {
    patterns: ["extension is not connected"],
    key: "spaces.publishing.delivery.errors.extensionNotConnected",
  },
  {
    patterns: ["no chromium browser"],
    key: "spaces.publishing.delivery.errors.managedChromeMissing",
  },
];

export function describePublishError(
  rawMessage: string | null | undefined,
  t: (key: string) => string,
): string | null {
  const message = rawMessage?.trim();
  if (!message) return null;
  const lower = message.toLowerCase();
  const matched = ERROR_MATCHERS.find(({ patterns }) => patterns.some((pattern) => lower.includes(pattern)));
  return matched ? t(matched.key) : message;
}
