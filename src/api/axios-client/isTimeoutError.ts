const TIMEOUT_ERROR_CODES: ReadonlySet<string> = new Set(["ECONNABORTED", "ETIMEDOUT"]);
const TIMEOUT_HTTP_STATUSES: ReadonlySet<number> = new Set([408, 504]);

const readProperty = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

/**
 * True when a request failed because it timed out: the client gave up (axios code
 * ECONNABORTED / ETIMEDOUT) or a gateway/server answered 504 / 408.
 */
export const isTimeoutError = (error: unknown): boolean => {
  const code = readProperty(error, "code");
  if (typeof code === "string" && TIMEOUT_ERROR_CODES.has(code)) {
    return true;
  }
  const status = readProperty(readProperty(error, "response"), "status");
  return typeof status === "number" && TIMEOUT_HTTP_STATUSES.has(status);
};
