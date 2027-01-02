import { omitBy } from "es-toolkit";
import { withQuery } from "ufo";

import {
  buildAuthHeaders,
  buildGatewayBaseUrl,
  buildJsonAuthHeaders,
  extractHost,
  readGatewayError,
  type StoredGatewayConfig,
} from "./client";

export interface GatewaySpace {
  readonly id: string;
  readonly title: string;
  readonly kind?: string;
}

export interface GatewaySection {
  readonly sectionId: string;
  readonly title: string;
  readonly order: number;
}

export interface ExtractedWebSection {
  readonly heading?: string | undefined;
  readonly text: string;
}

interface CaptureBase {
  readonly spaceId?: string | undefined;
  readonly sectionId?: string | undefined;
  readonly title?: string | undefined;
  readonly tags?: readonly string[] | undefined;
}

export type CapturePayloadInput =
  | (CaptureBase & {
      readonly kind: "webpage";
      readonly url: string;
      readonly canonicalUrl?: string | undefined;
      readonly pageTitle?: string | undefined;
      readonly description?: string | undefined;
      readonly contentPreview?: string | undefined;
      readonly sections?: readonly ExtractedWebSection[] | undefined;
    })
  | (CaptureBase & {
      readonly kind: "selection";
      readonly text: string;
      readonly sourceUrl?: string | undefined;
      readonly sourceTitle?: string | undefined;
      readonly note?: string | undefined;
    })
  | (CaptureBase & {
      readonly kind: "note";
      readonly text: string;
    })
  | (CaptureBase & {
      readonly kind: "image";
      readonly imageUrl: string;
      readonly fileName?: string | undefined;
    });

export interface CaptureOutcome {
  readonly ok: boolean;
  readonly alreadyExists?: boolean;
  readonly nodeId?: string;
  readonly spaceId?: string;
  readonly title?: string;
  readonly error?: string;
}

export interface DuplicateNodeMatch {
  readonly nodeId: string;
  readonly spaceId: string;
  readonly spaceTitle: string;
  readonly title: string;
  readonly url: string;
  readonly updatedAt: number;
}

const isEmptyValue = (value: unknown): boolean => value === undefined || value === null || value === "";

function buildCaptureContent(input: CapturePayloadInput): Record<string, unknown> {
  if (input.kind === "webpage") {
    return omitBy(
      {
        type: "webpage",
        url: input.url,
        canonicalUrl: input.canonicalUrl,
        pageTitle: input.pageTitle,
        siteName: extractHost(input.url) || undefined,
        description: input.description,
        contentPreview: input.contentPreview,
        sections: input.sections?.length ? input.sections : undefined,
      },
      isEmptyValue,
    );
  }
  if (input.kind === "selection") {
    return omitBy(
      {
        type: "selection",
        text: input.text,
        sourceUrl: input.sourceUrl,
        sourceTitle: input.sourceTitle,
        note: input.note,
      },
      isEmptyValue,
    );
  }
  if (input.kind === "image") {
    return omitBy(
      {
        type: "image",
        imageUrl: input.imageUrl,
        fileName: input.fileName,
      },
      isEmptyValue,
    );
  }
  return { type: "note", text: input.text, markdown: true };
}

export function buildCaptureRequestBody(input: CapturePayloadInput): Record<string, unknown> {
  const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
  return {
    ...omitBy(
      {
        spaceId: input.spaceId,
        sectionId: input.sectionId,
        title: input.title?.trim(),
        tags: tags.length > 0 ? tags : undefined,
      },
      isEmptyValue,
    ),
    deduplicate: true,
    content: buildCaptureContent(input),
  };
}

export async function listGatewaySpaces(config: StoredGatewayConfig): Promise<GatewaySpace[]> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/spaces`, {
      headers: buildAuthHeaders(config.token),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { spaces?: GatewaySpace[] };
    return Array.isArray(data.spaces) ? data.spaces : [];
  } catch {
    return [];
  }
}

export async function getSpaceStructure(
  config: StoredGatewayConfig,
  spaceId: string,
): Promise<GatewaySection[]> {
  try {
    const res = await fetch(
      `${buildGatewayBaseUrl(config.gatewayPort)}/spaces/${encodeURIComponent(spaceId)}/structure`,
      { headers: buildAuthHeaders(config.token), signal: AbortSignal.timeout(5_000) },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { sections?: GatewaySection[] };
    return Array.isArray(data.sections) ? data.sections.toSorted((a, b) => a.order - b.order) : [];
  } catch {
    return [];
  }
}

async function parseCaptureResponse(res: Response): Promise<CaptureOutcome> {
  if (!res.ok) {
    return { ok: false, error: await readGatewayError(res, `Save failed (${res.status})`) };
  }
  const body = (await res.json().catch(() => ({}))) as {
    alreadyExists?: boolean;
    nodeId?: string;
    spaceId?: string;
    title?: string;
  };
  return {
    ok: true,
    alreadyExists: Boolean(body.alreadyExists),
    ...(body.nodeId ? { nodeId: body.nodeId } : {}),
    ...(body.spaceId ? { spaceId: body.spaceId } : {}),
    ...(body.title ? { title: body.title } : {}),
  };
}

export async function captureToGateway(
  config: StoredGatewayConfig,
  input: CapturePayloadInput,
): Promise<CaptureOutcome> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/captures`, {
      method: "POST",
      headers: buildJsonAuthHeaders(config.token),
      body: JSON.stringify(buildCaptureRequestBody(input)),
      signal: AbortSignal.timeout(15_000),
    });
    return await parseCaptureResponse(res);
  } catch {
    return { ok: false, error: "Knovum Desktop is unreachable" };
  }
}

export async function captureBinaryImageToGateway(
  config: StoredGatewayConfig,
  blob: Blob,
  meta: { spaceId?: string | undefined; title?: string | undefined; fileName?: string | undefined },
): Promise<CaptureOutcome> {
  try {
    const url = withQuery(`${buildGatewayBaseUrl(config.gatewayPort)}/captures`, omitBy(meta, isEmptyValue));
    const res = await fetch(url, {
      method: "POST",
      headers: { ...buildAuthHeaders(config.token), "Content-Type": blob.type || "image/png" },
      body: blob,
      signal: AbortSignal.timeout(15_000),
    });
    return await parseCaptureResponse(res);
  } catch {
    return { ok: false, error: "Knovum Desktop is unreachable" };
  }
}

export async function openInKnovumDesktop(
  config: StoredGatewayConfig,
  target: { spaceId: string; nodeId?: string | undefined },
): Promise<boolean> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/open`, {
      method: "POST",
      headers: buildJsonAuthHeaders(config.token),
      body: JSON.stringify(omitBy({ spaceId: target.spaceId, nodeId: target.nodeId }, isEmptyValue)),
      signal: AbortSignal.timeout(4_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function findDuplicateWebpages(
  config: StoredGatewayConfig,
  url: string,
): Promise<DuplicateNodeMatch[]> {
  try {
    const res = await fetch(`${buildGatewayBaseUrl(config.gatewayPort)}/search`, {
      method: "POST",
      headers: buildJsonAuthHeaders(config.token),
      body: JSON.stringify({ url: url.trim(), limit: 2 }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { duplicates?: DuplicateNodeMatch[] };
    return Array.isArray(data.duplicates) ? data.duplicates : [];
  } catch {
    return [];
  }
}
