import { defineStore } from "pinia";
import { shallowRef } from "vue";

import {
  REFERENCE_READER_WIDTH_DEFAULT_PERCENT,
  SOURCE_READER_SPLIT_WIDTH_DEFAULT,
  SOURCE_READER_WIDTH_DEFAULT,
  type ReferenceLoopCue,
  type SourceReadingTarget,
  type SourceReadingVisit,
} from "./source-reader-target";

export function createSpaceReaderState() {
  return {
    readingTarget: shallowRef<SourceReadingTarget>(),
    readingHistory: shallowRef<readonly SourceReadingVisit[]>([]),
    readingHistoryIndex: shallowRef(-1),
    referenceTarget: shallowRef<SourceReadingTarget>(),
    referenceHistory: shallowRef<readonly SourceReadingVisit[]>([]),
    referenceHistoryIndex: shallowRef(-1),
    referenceLoopCue: shallowRef<ReferenceLoopCue>(),
    readingFollowsSelection: shallowRef(false),
    readerWidth: shallowRef(SOURCE_READER_WIDTH_DEFAULT),
    splitReaderWidth: shallowRef(SOURCE_READER_SPLIT_WIDTH_DEFAULT),
    referenceWidth: shallowRef(REFERENCE_READER_WIDTH_DEFAULT_PERCENT),
    readerFocusMode: shallowRef(false),
  };
}

export const useSpaceReaderStore = defineStore("spaces-reader", () => createSpaceReaderState());
