import { describe, it, expect } from "vitest";
import { AxiosError } from "axios";
import { isTimeoutError } from "./isTimeoutError";

describe("isTimeoutError", () => {
  it.each(["ECONNABORTED", "ETIMEDOUT"])("returns true for axios code %s", (code) => {
    expect(isTimeoutError(new AxiosError("timeout of 300000ms exceeded", code))).toBe(true);
  });

  it.each([408, 504])("returns true for HTTP status %i", (status) => {
    expect(isTimeoutError({ response: { status } })).toBe(true);
  });

  it.each([
    ["server error", { response: { status: 500 } }],
    ["bad request", { code: "ERR_BAD_REQUEST", response: { status: 400 } }],
    ["network error", new AxiosError("Network Error", "ERR_NETWORK")],
    ["plain error", new Error("request failed")],
    ["null", null],
    ["string", "timeout"],
  ])("returns false for %s", (_label, error) => {
    expect(isTimeoutError(error)).toBe(false);
  });
});
