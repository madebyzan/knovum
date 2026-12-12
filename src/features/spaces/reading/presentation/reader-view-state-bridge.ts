import type { InjectionKey } from "vue";

import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";

export type ReaderViewStateCapture = () => ReaderViewState | undefined;

export interface ReaderViewStateBridge {
  registerCapture: (capture: ReaderViewStateCapture) => () => void;
  capture: () => ReaderViewState | undefined;
}

export function createReaderViewStateBridge(): ReaderViewStateBridge {
  let activeCapture: ReaderViewStateCapture | undefined;
  return {
    registerCapture(capture) {
      activeCapture = capture;
      return () => {
        if (activeCapture === capture) activeCapture = undefined;
      };
    },
    capture: () => activeCapture?.(),
  };
}

export const READER_VIEW_STATE_BRIDGE_KEY: InjectionKey<ReaderViewStateBridge> = Symbol(
  "knovum.readerViewStateBridge",
);

export type ReaderCitationOpenHandler = (citation: GroundedCitation) => void;

export const READER_CITATION_OPEN_KEY: InjectionKey<ReaderCitationOpenHandler> = Symbol(
  "knovum.readerCitationOpen",
);
