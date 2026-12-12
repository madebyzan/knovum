/**
 * Compile-time exhaustiveness guard for closed discriminated and literal unions.
 *
 * Place in the `default:` branch of a `switch` over a closed union so adding a
 * new variant produces a compile error instead of silently falling through.
 */
export function assertNever(value: never, context?: string): never {
  const message = context
    ? `Unhandled discriminated union member (${context}): ${String(value)}`
    : `Unhandled discriminated union member: ${String(value)}`;
  throw new Error(message);
}
