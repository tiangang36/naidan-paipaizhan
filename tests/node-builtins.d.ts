declare module 'node:assert/strict' {
  function ok(value: unknown, message?: string): asserts value;
  function equal<T>(actual: T, expected: T, message?: string): void;
  function deepEqual<T>(actual: T, expected: T, message?: string): void;
  const assert: {
    ok: typeof ok;
    equal: typeof equal;
    deepEqual: typeof deepEqual;
  };
  export default assert;
  export { ok, equal, deepEqual };
}

declare module 'node:test' {
  function test(name: string, fn: () => void | Promise<void>): void;
  export default test;
}
