/**
 * Key-checked `Omit` that rejects unknown or renamed keys at compile time.
 *
 * Intentionally non-distributive (`Pick<T, Exclude<keyof T, K>>`) so interfaces
 * can extend it directly (`interface Foo extends StrictOmit<Bar, "id">`) and
 * `vue-tsc` incurs zero conditional-type overhead.
 */
export type StrictOmit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
