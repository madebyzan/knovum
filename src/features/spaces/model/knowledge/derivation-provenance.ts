import { z } from "zod";

import type { GroundedDocumentProvenance as WireProvenance } from "../../../../shared/contracts/generated/spaces/GroundedDocumentProvenance";
import type { StrictOmit } from "../../../../shared/contracts/strict-omit";
import { groundedCitationSchema, type GroundedCitation } from "./schema/grounded-citation";

export type GroundedDocumentProvenance = StrictOmit<WireProvenance, "citations"> & {
  citations: GroundedCitation[];
};

export function parseGroundedDocumentProvenance(
  value: WireProvenance | null,
): GroundedDocumentProvenance | null {
  return value ? { ...value, citations: z.array(groundedCitationSchema).parse(value.citations) } : null;
}
