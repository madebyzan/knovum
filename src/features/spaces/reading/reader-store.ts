import { defineStore } from "pinia";
import { shallowRef } from "vue";

import {
  SOURCE_READER_WIDTH_DEFAULT,
  type SourceReadingHistoryEntry,
  type SourceReadingTarget,
} from "./source-reader-target";

export function createSpaceReaderState() {
  return {
    readingTarget: shallowRef<SourceReadingTarget>(),
    readingHistory: shallowRef<readonly SourceReadingHistoryEntry[]>([]),
    readingHistoryIndex: shallowRef(-1),
    readingFollowsSelection: shallowRef(false),
    readerWidth: shallowRef(SOURCE_READER_WIDTH_DEFAULT),
    readerFocusMode: shallowRef(false),
  };
}

export const useSpaceReaderStore = defineStore("spaces-reader", () => createSpaceReaderState());
