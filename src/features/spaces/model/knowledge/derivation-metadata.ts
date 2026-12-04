import { z } from "zod";

import type { GroundedDocumentMetadata as WireMetadata } from "../../../../shared/contracts/generated/spaces/GroundedDocumentMetadata";
import { groundedCitationSchema, type GroundedCitation } from "./schema/grounded-citation";

export type GroundedDocumentMetadata = Omit<WireMetadata, "citations"> & { citations: GroundedCitation[] };

export function parseGroundedDocumentMetadata(value: WireMetadata | null): GroundedDocumentMetadata | null {
  return value ? { ...value, citations: z.array(groundedCitationSchema).parse(value.citations) } : null;
}
