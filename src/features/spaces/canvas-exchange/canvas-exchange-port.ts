import type { JsonCanvasDocumentV1 } from "../../../shared/contracts/generated/spaces/JsonCanvasDocumentV1";

export interface CanvasExchangeResource {
  sourcePath: string;
  relativePath: string;
}

export interface CanvasExchangeExport {
  document: JsonCanvasDocumentV1;
  resources: readonly CanvasExchangeResource[];
}

export interface CanvasExchangePort {
  readonly spaceId: string;
  /** Imports into this port's Space and returns the ids of the nodes it added. */
  importJsonCanvas(sourcePath: string): Promise<string[]>;
  exportJsonCanvas(): Promise<CanvasExchangeExport>;
}
