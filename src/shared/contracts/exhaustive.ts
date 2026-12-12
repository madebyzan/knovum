/**
 * Compile-time exhaustiveness guard for closed discriminated and literal unions.
 *
 * Place in the `default:` branch of a `switch` over a closed union so adding a
 * new variant produces a compile error instead of silently falling through.
 */
export function assertNever(value: never, context?: string): never {
  const detail = context ? ` (${context})` : "";
  throw new Error(`Unhandled discriminated union member${detail}: ${String(value)}`);
}
