import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { computed, shallowRef } from "vue";

import type { McpClientConsent } from "../contracts/generated/McpClientConsent";
import type { McpClientConsentDecision } from "../contracts/generated/McpClientConsentDecision";
import {
  CONSENT_CLOSED_EVENT,
  CONSENT_EVENT,
  decideMcpClientConsent,
  listMcpClientConsents,
} from "./mcp-access-operations";

export function useMcpClientConsents() {
  const consents = shallowRef<readonly McpClientConsent[]>([]);
  const current = computed(() => consents.value[0]);
  let unlisteners: UnlistenFn[] = [];

  function add(consent: McpClientConsent) {
    if (consents.value.some((pending) => pending.id === consent.id)) return;
    consents.value = consents.value.concat(consent);
  }

  function remove(consentId: string) {
    consents.value = consents.value.filter((pending) => pending.id !== consentId);
  }

  async function start() {
    unlisteners = await Promise.all([
      listen<McpClientConsent>(CONSENT_EVENT, ({ payload }) => add(payload)),
      listen<string>(CONSENT_CLOSED_EVENT, ({ payload }) => remove(payload)),
    ]);
    for (const consent of await listMcpClientConsents()) add(consent);
  }

  function stop() {
    for (const unlisten of unlisteners) unlisten();
    unlisteners = [];
  }

  async function decide(consentId: string, decision: McpClientConsentDecision) {
    try {
      await decideMcpClientConsent(consentId, decision);
    } finally {
      remove(consentId);
    }
  }

  return { current, start, stop, decide };
}
