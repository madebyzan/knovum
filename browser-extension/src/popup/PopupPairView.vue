<script setup lang="ts">
import { Check, ChevronRight, Copy, Link2, LoaderCircle, RefreshCw } from "@lucide/vue";
import { useClipboard } from "@vueuse/core";
import { ref } from "vue";

import { DEFAULT_GATEWAY_PORT } from "../gateway/client";
import type { BridgePairReply } from "../gateway/messages";
import { sendBridgeMessage } from "./bridge-rpc";

const props = defineProps<{
  defaultPort: number;
  desktopReachable: boolean;
}>();

const emit = defineEmits<{
  paired: [];
  refresh: [];
  error: [message?: string];
}>();

const extensionId = chrome.runtime.id;
const { copy, copied } = useClipboard({ source: extensionId, copiedDuring: 1500 });

const code = ref("");
const port = ref(props.defaultPort || DEFAULT_GATEWAY_PORT);
const connecting = ref(false);
const pairing = ref(false);
const showManualPairing = ref(false);

function handleCodeInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  const clean = input.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/gu, "")
    .slice(0, 8);
  code.value = clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

async function requestDesktopApproval(): Promise<void> {
  if (connecting.value) return;
  emit("error");
  connecting.value = true;
  try {
    const reply = await sendBridgeMessage<BridgePairReply>({
      type: "knovum-bridge-connect",
      port: Number(port.value) || DEFAULT_GATEWAY_PORT,
    });
    if (!reply?.ok) {
      emit("error", reply?.error || "Connection was not approved in Knovum.");
      return;
    }
    emit("paired");
  } catch (err) {
    emit("error", err instanceof Error ? err.message : "Could not reach Knovum Desktop.");
  } finally {
    connecting.value = false;
  }
}

async function submitPairingCode(): Promise<void> {
  emit("error");
  const trimmed = code.value.trim();
  if (!trimmed) {
    emit("error", "Enter a pairing code.");
    return;
  }
  pairing.value = true;
  try {
    const reply = await sendBridgeMessage<BridgePairReply>({
      type: "knovum-bridge-pair",
      port: Number(port.value) || DEFAULT_GATEWAY_PORT,
      code: trimmed,
    });
    if (!reply?.ok) {
      emit("error", reply?.error || "Pairing failed.");
      return;
    }
    code.value = "";
    emit("paired");
  } catch (err) {
    emit("error", err instanceof Error ? err.message : "Bridge unavailable.");
  } finally {
    pairing.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-3.5 p-4">
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <div class="inline-flex items-center gap-1.5 text-[11.5px] font-medium">
          <span
            :class="[
              'h-2 w-2 rounded-full',
              desktopReachable ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-600',
            ]"
          />
          <span class="text-zinc-800 dark:text-zinc-200">
            {{ desktopReachable ? "Knovum Desktop ready" : "Open Knovum Desktop first" }}
          </span>
        </div>
        <button
          v-if="!desktopReachable && !connecting"
          type="button"
          class="inline-flex items-center gap-1 text-[11px] text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          @click="emit('refresh')"
        >
          <RefreshCw class="h-3 w-3" />
          Check again
        </button>
      </div>
      <p class="m-0 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        {{
          connecting
            ? "Switch to Knovum Desktop and click Allow to finish connecting."
            : "Connect in one click — approve the prompt in Knovum Desktop, no pairing code needed."
        }}
      </p>
    </div>

    <button
      type="button"
      :disabled="connecting"
      class="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 text-[12.5px] font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
      @click="requestDesktopApproval()"
    >
      <LoaderCircle v-if="connecting" class="h-3.5 w-3.5 animate-spin" />
      <Link2 v-else class="h-3.5 w-3.5" />
      {{ connecting ? "Waiting for approval in Knovum…" : "Connect to Knovum" }}
    </button>

    <div class="border-t border-zinc-200/75 pt-2.5 dark:border-white/8">
      <button
        type="button"
        class="inline-flex items-center gap-1 text-[11px] text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-200"
        @click="showManualPairing = !showManualPairing"
      >
        <ChevronRight :class="['h-3 w-3 transition-transform', showManualPairing && 'rotate-90']" />
        <span>Manual pairing code &amp; port</span>
      </button>

      <form v-if="showManualPairing" class="mt-2.5 flex flex-col gap-2.5" @submit.prevent="submitPairingCode">
        <div class="flex items-center justify-between gap-2">
          <label class="text-[11px] text-zinc-500 dark:text-zinc-400" for="gatewayPort">Gateway port</label>
          <input
            id="gatewayPort"
            v-model.number="port"
            type="number"
            min="1024"
            max="65535"
            class="w-24 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-[11.5px] text-zinc-800 outline-none focus:border-zinc-500 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-200"
          />
        </div>

        <input
          id="pairCode"
          :value="code"
          autocomplete="off"
          spellcheck="false"
          placeholder="XXXX-XXXX"
          class="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-center font-mono text-[13.5px] font-medium tracking-[0.18em] text-zinc-900 transition outline-none placeholder:text-zinc-300 focus:border-zinc-900 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-300"
          @input="handleCodeInput"
        />

        <button
          type="submit"
          :disabled="pairing"
          class="inline-flex h-8 w-full items-center justify-center rounded-lg border border-zinc-200/85 bg-white text-[12px] font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          {{ pairing ? "Pairing…" : "Pair with code" }}
        </button>

        <div
          class="flex items-center justify-between gap-2 rounded-lg bg-zinc-50/80 px-2.5 py-1.5 dark:bg-white/[0.03]"
        >
          <span class="truncate font-mono text-[10.5px] text-zinc-400">{{ extensionId }}</span>
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            @click="copy()"
          >
            <Check v-if="copied" class="h-3 w-3 text-emerald-600" />
            <Copy v-else class="h-3 w-3" />
            {{ copied ? "Copied" : "ID" }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
