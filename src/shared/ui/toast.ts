import { toast as sonnerToast } from "vue-sonner";

export type ToastId = string | number;

interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface ToastOptions {
  readonly id?: ToastId | undefined;
  readonly description?: string | undefined;
  readonly duration?: number | undefined;
  readonly action?: ToastAction | undefined;
  readonly cancel?: ToastAction | undefined;
}

type ToastKind = "success" | "info" | "warning" | "error" | "loading";

const DEFAULT_DURATION_MS: Readonly<Record<ToastKind, number>> = {
  success: 2800,
  info: 4200,
  warning: 5500,
  error: 6000,
  loading: Number.POSITIVE_INFINITY,
};

const ACTION_FLOOR_MS: Readonly<Partial<Record<ToastKind, number>>> = {
  success: 7000,
  info: 6000,
  warning: 7500,
  error: 8000,
};

function resolveDuration(kind: ToastKind, options?: ToastOptions): number {
  if (options?.duration !== undefined) return options.duration;
  const base = DEFAULT_DURATION_MS[kind];
  const needsExtendedDwell = Boolean(options?.action) || (kind === "error" && Boolean(options?.description));
  return needsExtendedDwell ? Math.max(base, ACTION_FLOOR_MS[kind] ?? base) : base;
}

function resolveDedupeId(kind: ToastKind, message: string, options?: ToastOptions): ToastId | undefined {
  if (options?.id !== undefined) return options.id;
  if (kind !== "error" && kind !== "warning") return undefined;
  return `${kind}:${message}:${options?.description ?? ""}`;
}

function toSonnerOptions(kind: ToastKind, message: string, options?: ToastOptions) {
  const id = resolveDedupeId(kind, message, options);
  const duration = resolveDuration(kind, options);
  return {
    ...(id !== undefined ? { id } : {}),
    ...(options?.description !== undefined ? { description: options.description } : {}),
    ...(options?.action !== undefined ? { action: options.action } : {}),
    ...(options?.cancel !== undefined ? { cancel: options.cancel } : {}),
    duration,
  };
}

/**
 * Canonical desktop notification API.
 * Enforces Knovum's semantic dwell durations and deduplicates repeated error/warning toasts.
 */
export const toast = {
  success(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.success(message, toSonnerOptions("success", message, options));
  },
  info(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.info(message, toSonnerOptions("info", message, options));
  },
  warning(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.warning(message, toSonnerOptions("warning", message, options));
  },
  error(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.error(message, toSonnerOptions("error", message, options));
  },
  loading(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.loading(message, toSonnerOptions("loading", message, options));
  },
  dismiss(id?: ToastId): ToastId | undefined {
    return sonnerToast.dismiss(id);
  },
};
