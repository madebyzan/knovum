import { shallowRef } from "vue";

interface TextStatistics {
  clientId: number;
  revision: number;
  wordCount: number;
  characterCount: number;
}

let sharedWorker: Worker | undefined;
let nextClientId = 0;
const listeners = new Map<number, (stats: TextStatistics) => void>();

function acquireWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL("./tiptap-text-statistics-worker.ts", import.meta.url), {
      type: "module",
    });
    sharedWorker.addEventListener("message", (event: MessageEvent<TextStatistics>) => {
      listeners.get(event.data.clientId)?.(event.data);
    });
  }
  return sharedWorker;
}

function releaseClient(clientId: number) {
  listeners.delete(clientId);
  if (listeners.size === 0 && sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = undefined;
  }
}

export function createTiptapTextStatistics() {
  const wordCount = shallowRef(0);
  const characterCount = shallowRef(0);
  const clientId = ++nextClientId;
  const worker = acquireWorker();
  let revision = 0;
  listeners.set(clientId, (data) => {
    if (data.revision !== revision) return;
    wordCount.value = data.wordCount;
    characterCount.value = data.characterCount;
  });
  const update = (text: string) => {
    revision += 1;
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage has no targetOrigin parameter.
    worker.postMessage({ clientId, revision, text });
  };
  const dispose = () => releaseClient(clientId);
  return { wordCount, characterCount, update, dispose };
}
