import { describe, it, expect, vi } from "vitest";
import { getApiErrorMessage } from "./getApiErrorMessage";

const t = vi.fn((key: string) => {
  if (key === "errorDetail") return "Translated detail";
  if (key === "genericError") return "Generic Error";
  if (key === "errorProServiceItemsNotEligible") {
    return "PRO Service is not eligible for: ";
  }
  return key; // returns key unchanged for unknown keys
});

describe("getApiErrorMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns fallback when no response data", () => {
    const result = getApiErrorMessage(new Error("fail"), t as never, "genericError");
    expect(result).toBe("Generic Error");
  });

  it("returns fallback when no detail in body", () => {
    const error = { response: { data: {} } };
    const result = getApiErrorMessage(error, t as never, "genericError");
    expect(result).toBe("Generic Error");
  });

  it("returns translated detail when translation differs from key", () => {
    const error = { response: { data: { detail: "errorDetail" } } };
    const result = getApiErrorMessage(error, t as never, "genericError");
    expect(result).toBe("Translated detail");
  });

  it("returns fallback when translation equals detail key (untranslated)", () => {
    const error = { response: { data: { detail: "unknownKey" } } };
    const result = getApiErrorMessage(error, t as never, "genericError");
    expect(result).toBe("Generic Error");
  });

  it("returns dedicated PRO Service message when violated part numbers are provided as an array", () => {
    const error = {
      response: {
        data: {
          detail: "errorDiagnosticProServiceItemsNotEligibleForValidation",
          params: { violatedPartNumbers: ["06010000", "06010001"] },
        },
      },
    };

    const result = getApiErrorMessage(error, t as never, "genericError");

    expect(result).toBe("PRO Service is not eligible for: 06010000, 06010001");
    expect(t).toHaveBeenCalledWith("errorProServiceItemsNotEligible");
  });

  it("passes interpolation params to translation", () => {
    const error = { response: { data: { detail: "errorDetail", params: { name: "Bosch" } } } };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith("errorDetail", expect.objectContaining({ name: "Bosch" }));
  });

  it("joins array params with comma", () => {
    const error = { response: { data: { detail: "errorDetail", params: { items: ["a", "b"] } } } };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith("errorDetail", expect.objectContaining({ items: "a, b" }));
  });

  it("formats object params as key:value", () => {
    const error = {
      response: { data: { detail: "errorDetail", params: { item: { "06010000": 2 } } } },
    };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith("errorDetail", expect.objectContaining({ item: "06010000:2" }));
  });

  it("formats nested object params as JSON instead of [object Object]", () => {
    const error = {
      response: { data: { detail: "errorDetail", params: { item: { part: { qty: 2 } } } } },
    };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith(
      "errorDetail",
      expect.objectContaining({ item: 'part:{"qty":2}' }),
    );
  });

  it("parses JSON array string params", () => {
    const error = {
      response: {
        data: { detail: "errorDetail", params: { violatedPartNumbers: '["06010000","06010001"]' } },
      },
    };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith(
      "errorDetail",
      expect.objectContaining({ violatedPartNumbers: "06010000, 06010001" }),
    );
  });

  it("parses simple JSON array string with single element", () => {
    const error = {
      response: { data: { detail: "errorDetail", params: { violatedPartNumbers: "[06010000]" } } },
    };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith(
      "errorDetail",
      expect.objectContaining({ violatedPartNumbers: "06010000" }),
    );
  });

  it("keeps valid non-array JSON params unchanged", () => {
    const error = {
      response: { data: { detail: "errorDetail", params: { metadata: '{"code":"06010000"}' } } },
    };

    getApiErrorMessage(error, t as never, "genericError");

    expect(t).toHaveBeenCalledWith(
      "errorDetail",
      expect.objectContaining({ metadata: '{"code":"06010000"}' }),
    );
  });

  describe("with a key-prefixed t (real i18next behavior)", () => {
    const known: Record<string, string> = {
      errorDetail: "Translated {{name}}",
      genericError: "Generic Error",
    };
    const prefixedT = vi.fn((key: string, options?: Record<string, unknown>) => {
      const text = known[key];
      if (text) return text.replace("{{name}}", String(options?.name ?? ""));
      if (options && "defaultValue" in options) return options.defaultValue as string;
      return `app.${key}`;
    });

    it("falls back when t is key-prefixed and the detail is unknown", () => {
      const error = { response: { data: { detail: "Unexpected error" } } };
      const result = getApiErrorMessage(error, prefixedT as never, "genericError");
      expect(result).toBe("Generic Error");
    });

    it("still translates a known detail with params under keyPrefix", () => {
      const error = { response: { data: { detail: "errorDetail", params: { name: "Bosch" } } } };
      const result = getApiErrorMessage(error, prefixedT as never, "genericError");
      expect(result).toBe("Translated Bosch");
    });
  });

  it("formats number, boolean and null params as text", () => {
    const error = {
      response: {
        data: { detail: "errorDetail", params: { qty: 2, flag: true, missing: null } },
      },
    };
    getApiErrorMessage(error, t as never, "genericError");
    expect(t).toHaveBeenCalledWith(
      "errorDetail",
      expect.objectContaining({ qty: "2", flag: "true", missing: "" }),
    );
  });
});
