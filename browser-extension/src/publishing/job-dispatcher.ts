import type { StoredGatewayConfig } from "../gateway/client";
import type { AdapterJob } from "./composer/adapter-contract";
import type { QueuedMetricsSyncJob } from "./metrics/metrics-contract";

export interface BridgeJobDispatcherOptions {
  readonly runPublish: (config: StoredGatewayConfig, job: AdapterJob) => Promise<void>;
  readonly runMetrics: (config: StoredGatewayConfig, job: QueuedMetricsSyncJob) => Promise<void>;
  readonly onPublishError?: (job: AdapterJob, error: unknown) => void;
  readonly onMetricsError?: (job: QueuedMetricsSyncJob, error: unknown) => void;
  readonly onIdle?: () => void;
}

export interface BridgeJobDispatcher {
  enqueuePublish(config: StoredGatewayConfig, job: AdapterJob): boolean;
  enqueueMetrics(config: StoredGatewayConfig, job: QueuedMetricsSyncJob): boolean;
  isBusy(): boolean;
  whenIdle(): Promise<void>;
}

/**
 * Serializes publish job execution in a strict FIFO queue so concurrent jobs never contend on
 * the single OS host clipboard, and deduplicates in-flight publish & metrics jobs across polls.
 */
export function createBridgeJobDispatcher(options: BridgeJobDispatcherOptions): BridgeJobDispatcher {
  const inFlightPublishIds = new Set<string>();
  const inFlightMetricsIds = new Set<string>();
  let publishChain: Promise<void> = Promise.resolve();
  let metricsChain: Promise<void> = Promise.resolve();

  function isBusy(): boolean {
    return inFlightPublishIds.size > 0 || inFlightMetricsIds.size > 0;
  }

  function notifyIfIdle(): void {
    if (!isBusy()) options.onIdle?.();
  }

  function enqueuePublish(config: StoredGatewayConfig, job: AdapterJob): boolean {
    if (inFlightPublishIds.has(job.recordId)) return false;
    inFlightPublishIds.add(job.recordId);
    const execute = async (): Promise<void> => {
      try {
        await options.runPublish(config, job);
      } catch (error) {
        options.onPublishError?.(job, error);
      } finally {
        inFlightPublishIds.delete(job.recordId);
        notifyIfIdle();
      }
    };
    publishChain = publishChain.then(execute, execute);
    return true;
  }

  function enqueueMetrics(config: StoredGatewayConfig, job: QueuedMetricsSyncJob): boolean {
    if (inFlightMetricsIds.has(job.syncId)) return false;
    inFlightMetricsIds.add(job.syncId);
    const execute = async (): Promise<void> => {
      try {
        await options.runMetrics(config, job);
      } catch (error) {
        options.onMetricsError?.(job, error);
      } finally {
        inFlightMetricsIds.delete(job.syncId);
        notifyIfIdle();
      }
    };
    metricsChain = metricsChain.then(execute, execute);
    return true;
  }

  async function whenIdle(): Promise<void> {
    await Promise.all([publishChain, metricsChain]);
  }

  return { enqueuePublish, enqueueMetrics, isBusy, whenIdle };
}

export function respondAsync<T>(
  promise: Promise<T>,
  sendResponse: (value: T | { readonly ok: false; readonly error: string }) => void,
): true {
  void promise
    .then((reply) => {
      sendResponse(reply);
      return reply;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      sendResponse({ ok: false, error: message });
    });
  return true;
}
