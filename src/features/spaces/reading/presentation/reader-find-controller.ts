import type { Ref } from "vue";

export interface ReaderFindController {
  open: Ref<boolean>;
  query: Ref<string>;
  matchIndex: Ref<number>;
  matched: Ref<readonly unknown[]>;
  toggle(): void;
  next(): void;
  prev(): void;
  reset(): void;
}
