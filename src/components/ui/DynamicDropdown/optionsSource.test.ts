import { describe, it, expect } from "vitest";
import {
  getOptionsSourceQueryKey,
  mapSourceOptions,
  readPath,
  withSelectedValue,
} from "./optionsSource";
import { DropdownOption } from "./DynamicDropdown.types";

describe("getOptionsSourceQueryKey", () => {
  it("builds the country configuration cache key for the user's country", () => {
    expect(getOptionsSourceQueryKey("countryConfiguration", "TR")).toEqual([
      "countryConfiguration",
      "TR",
    ]);
  });

  it("returns null for an unknown source", () => {
    expect(getOptionsSourceQueryKey("unknownSource", "TR")).toBeNull();
  });
});

describe("readPath", () => {
  interface Case {
    title: string;
    data: unknown;
    path: string;
    expected: unknown;
  }

  it.each<Case>([
    { title: "top-level key", data: { a: [1] }, path: "a", expected: [1] },
    { title: "nested key", data: { a: { b: "x" } }, path: "a.b", expected: "x" },
    { title: "missing key", data: { a: {} }, path: "a.b", expected: undefined },
    { title: "null on the way", data: { a: null }, path: "a.b", expected: undefined },
    { title: "empty path", data: { a: 1 }, path: "", expected: { a: 1 } },
  ])("reads $title", ({ data, path, expected }) => {
    expect(readPath(data, path)).toEqual(expected);
  });
});

describe("mapSourceOptions", () => {
  interface Case {
    title: string;
    items: unknown;
    valueKey?: string;
    labelKey?: string;
    expected: DropdownOption[];
  }

  it.each<Case>([
    {
      title: "plain strings, duplicates and empties dropped",
      items: ["Adalar", "", "Adalar", "Kadıköy"],
      expected: [
        { value: "Adalar", name: "Adalar", key: "district-Adalar" },
        { value: "Kadıköy", name: "Kadıköy", key: "district-Kadıköy" },
      ],
    },
    {
      title: "objects with default code/name keys",
      items: [{ code: "Z1", name: "Zone 1" }, { code: "Z2" }, { other: true }, null],
      expected: [
        { value: "Z1", name: "Zone 1", key: "district-Z1" },
        { value: "Z2", name: "Z2", key: "district-Z2" },
      ],
    },
    {
      title: "objects with configured keys",
      items: [{ zoneId: 7, zoneName: "Seven" }],
      valueKey: "zoneId",
      labelKey: "zoneName",
      expected: [{ value: "7", name: "Seven", key: "district-7" }],
    },
    { title: "non-list value", items: { a: 1 }, expected: [] },
    { title: "missing value", items: undefined, expected: [] },
  ])("maps $title", ({ items, valueKey, labelKey, expected }) => {
    expect(mapSourceOptions("district", items, { valueKey, labelKey })).toEqual(expected);
  });
});

describe("withSelectedValue", () => {
  const options: DropdownOption[] = [{ value: "A", name: "A", key: "district-A" }];

  it("adds a saved value missing from the list", () => {
    expect(withSelectedValue("district", options, "B")).toEqual([
      ...options,
      { value: "B", name: "B", key: "district-B" },
    ]);
  });

  it.each<{ title: string; selected: string }>([
    { title: "value already listed", selected: "A" },
    { title: "empty value", selected: "" },
  ])("keeps the list for $title", ({ selected }) => {
    expect(withSelectedValue("district", options, selected)).toBe(options);
  });
});
