import { authHeaders, extractHost, gatewayBase, readGatewayError, type StoredGatewayConfig } from "./client";

export interface GatewaySpaceItem {
  readonly id: string;
  readonly title: string;
  readonly kind?: string;
}

export interface GatewaySectionItem {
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

export interface CaptureResult {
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

function omitEmpty<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== "") out[k] = v;
  }
  return out;
}

function buildCaptureContent(input: CapturePayloadInput): Record<string, unknown> {
  if (input.kind === "webpage") {
    return omitEmpty({
      type: "webpage",
      url: input.url,
      canonicalUrl: input.canonicalUrl,
      pageTitle: input.pageTitle,
      siteName: extractHost(input.url) || undefined,
      description: input.description,
      contentPreview: input.contentPreview,
      sections: input.sections?.length ? input.sections : undefined,
    });
  }
  if (input.kind === "selection") {
    return omitEmpty({
      type: "selection",
      text: input.text,
      sourceUrl: input.sourceUrl,
      sourceTitle: input.sourceTitle,
      note: input.note,
    });
  }
  if (input.kind === "image") {
    return omitEmpty({
      type: "image",
      imageUrl: input.imageUrl,
      fileName: input.fileName,
    });
  }
  return { type: "note", text: input.text, markdown: true };
}

export function buildCaptureRequestBody(input: CapturePayloadInput): Record<string, unknown> {
  const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);
  return {
    ...omitEmpty({
      spaceId: input.spaceId,
      sectionId: input.sectionId,
      title: input.title?.trim(),
      tags: tags.length > 0 ? tags : undefined,
    }),
    deduplicate: true,
    content: buildCaptureContent(input),
  };
}

export async function listGatewaySpaces(config: StoredGatewayConfig): Promise<GatewaySpaceItem[]> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/spaces`, {
      headers: authHeaders(config.token),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { spaces?: GatewaySpaceItem[] };
    return Array.isArray(data.spaces) ? data.spaces : [];
  } catch {
    return [];
  }
}

export async function getSpaceStructure(
  config: StoredGatewayConfig,
  spaceId: string,
): Promise<GatewaySectionItem[]> {
  try {
    const res = await fetch(
      `${gatewayBase(config.gatewayPort)}/spaces/${encodeURIComponent(spaceId)}/structure`,
      { headers: authHeaders(config.token), signal: AbortSignal.timeout(5_000) },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { sections?: GatewaySectionItem[] };
    return Array.isArray(data.sections) ? data.sections.toSorted((a, b) => a.order - b.order) : [];
  } catch {
    return [];
  }
}

async function parseCaptureResponse(res: Response): Promise<CaptureResult> {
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
): Promise<CaptureResult> {
  try {
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/captures`, {
      method: "POST",
      headers: authHeaders(config.token, true),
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
): Promise<CaptureResult> {
  try {
    const params = new URLSearchParams(omitEmpty(meta) as Record<string, string>);
    const qs = params.toString();
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/captures${qs ? `?${qs}` : ""}`, {
      method: "POST",
      headers: { ...authHeaders(config.token), "Content-Type": blob.type || "image/png" },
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
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/open`, {
      method: "POST",
      headers: authHeaders(config.token, true),
      body: JSON.stringify(omitEmpty({ spaceId: target.spaceId, nodeId: target.nodeId })),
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
    const res = await fetch(`${gatewayBase(config.gatewayPort)}/search`, {
      method: "POST",
      headers: authHeaders(config.token, true),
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
