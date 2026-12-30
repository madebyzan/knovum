import { createSharedComposable } from "@vueuse/core";
import { onScopeDispose } from "vue";

import type { ImageRenderRequest, ImageRenderResponse } from "./image-render-worker";

interface RenderJob {
  owner: object;
  priority: boolean;
  prepare: () => Promise<ImageRenderRequest>;
  resolve: (bitmap: ImageBitmap | undefined) => void;
  reject: (error: unknown) => void;
  cancelled: boolean;
}

export const useImageRenderWorker = createSharedComposable(() => {
  const queuedJobByOwner = new Map<object, RenderJob>();
  let worker: Worker | undefined;
  let running: RenderJob | undefined;
  let stopped = false;

  function teardownWorker(target: Worker | undefined) {
    if (!target) return;
    if (worker === target) worker = undefined;
    target.terminate();
  }

  function ensureWorker(): Worker {
    if (worker) return worker;
    const spawned = new Worker(new URL("./image-render-worker.ts", import.meta.url), { type: "module" });
    spawned.addEventListener("message", (event: MessageEvent<ImageRenderResponse>) => {
      if (worker !== spawned) return;
      const response = event.data;
      if ("error" in response) running?.reject(new Error(response.error));
      else if (!running || running.cancelled) response.bitmap.close();
      else running.resolve(response.bitmap);
      finish();
    });
    spawned.addEventListener("error", (event) => {
      if (worker !== spawned) return;
      const error = new Error(event.message || "Image preview worker failed");
      const current = running;
      running = undefined;
      const queued = [...queuedJobByOwner.values()];
      queuedJobByOwner.clear();
      teardownWorker(spawned);
      current?.reject(error);
      for (const job of queued) job.reject(error);
    });
    worker = spawned;
    return spawned;
  }

  function cancel(owner: object) {
    const pending = queuedJobByOwner.get(owner);
    if (pending) {
      pending.resolve(undefined);
      queuedJobByOwner.delete(owner);
    }
    if (running?.owner === owner) {
      running.cancelled = true;
      running.resolve(undefined);
    }
  }

  function dispatch() {
    if (running || stopped || queuedJobByOwner.size === 0) return;
    const jobs = [...queuedJobByOwner.values()];
    const job = jobs.find((candidate) => candidate.priority) ?? jobs[0]!;
    queuedJobByOwner.delete(job.owner);
    running = job;
    let activeWorker: Worker;
    try {
      activeWorker = ensureWorker();
    } catch (error) {
      job.reject(error);
      finish();
      return;
    }
    void job
      .prepare()
      .then((request) => {
        if (stopped || job.cancelled || running !== job || worker !== activeWorker) {
          request.image.close();
          if (running === job) finish();
          return undefined;
        }
        try {
          activeWorker.postMessage(request, [request.image]);
        } catch (error) {
          request.image.close();
          job.reject(error);
          finish();
        }
        return undefined;
      })
      .catch((error) => {
        if (running === job) {
          job.reject(error);
          finish();
        }
      });
  }

  function finish() {
    running = undefined;
    dispatch();
  }

  onScopeDispose(() => {
    stopped = true;
    running?.resolve(undefined);
    running = undefined;
    for (const job of queuedJobByOwner.values()) job.resolve(undefined);
    queuedJobByOwner.clear();
    teardownWorker(worker);
  });

  return {
    cancel,
    render(owner: object, prepare: RenderJob["prepare"], priority: boolean) {
      cancel(owner);
      if (stopped) return Promise.resolve(undefined);
      return new Promise<ImageBitmap | undefined>((resolve, reject) => {
        queuedJobByOwner.set(owner, { owner, prepare, priority, resolve, reject, cancelled: false });
        dispatch();
      });
    },
  };
});
