import { OptionsSourceProps } from "../../generics/Field/GenericField.types";
import { DropdownOption } from "./DynamicDropdown.types";

type QueryKeyBuilder = (countryCode: string | undefined) => readonly unknown[];

/**
 * Objects already held in the React Query cache that a dropdown can read its options from.
 * UI configuration names the source (`optionsSource.source`); add new sources here.
 */
export const OPTIONS_SOURCE_QUERY_KEYS: Readonly<Record<string, QueryKeyBuilder>> = {
  countryConfiguration: (countryCode) => ["countryConfiguration", countryCode],
};

const DEFAULT_VALUE_KEYS = ["value", "code", "id", "name"];
const DEFAULT_LABEL_KEYS = ["name", "label", "value", "code"];

export const getOptionsSourceQueryKey = (
  source: string,
  countryCode: string | undefined,
): readonly unknown[] | null => {
  const builder = OPTIONS_SOURCE_QUERY_KEYS[source];
  return builder ? builder(countryCode) : null;
};

export const readPath = (data: unknown, path: string): unknown => {
  if (!path) return data;
  let current: unknown = data;
  for (const key of path.split(".")) {
    if (current === null || typeof current !== "object" || !(key in current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
};

const toOptionText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return `${value}`;
  return "";
};

const pickText = (item: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const text = toOptionText(item[key]);
    if (text) return text;
  }
  return "";
};

const toDropdownOption = (
  fieldName: string,
  item: unknown,
  valueKeys: string[],
  labelKeys: string[],
): DropdownOption | null => {
  const scalar = toOptionText(item);
  if (scalar) return { value: scalar, name: scalar, key: `${fieldName}-${scalar}` };
  if (item === null || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  const value = pickText(record, valueKeys);
  if (!value) return null;
  return { value, name: pickText(record, labelKeys) || value, key: `${fieldName}-${value}` };
};

/**
 * Maps the list found at `optionsSource.path` to dropdown options. Accepts a list of plain
 * values (`["Adalar", "Kadıköy"]`) or of objects (`valueKey` / `labelKey`, defaulting to
 * value|code|id|name and name|label|value|code). Anything else gives no options.
 */
export const mapSourceOptions = (
  fieldName: string,
  items: unknown,
  optionsSource: Pick<OptionsSourceProps, "valueKey" | "labelKey">,
): DropdownOption[] => {
  if (!Array.isArray(items)) return [];
  const valueKeys = optionsSource.valueKey ? [optionsSource.valueKey] : DEFAULT_VALUE_KEYS;
  const labelKeys = optionsSource.labelKey ? [optionsSource.labelKey] : DEFAULT_LABEL_KEYS;
  const seen = new Set<string>();
  const options: DropdownOption[] = [];
  for (const item of items) {
    const option = toDropdownOption(fieldName, item, valueKeys, labelKeys);
    if (option && !seen.has(option.value)) {
      seen.add(option.value);
      options.push(option);
    }
  }
  return options;
};

/**
 * Keeps a saved value visible when it is no longer in the source list (e.g. a zone removed
 * from country configuration after the address was saved).
 */
export const withSelectedValue = (
  fieldName: string,
  options: DropdownOption[],
  selectedValue: string,
): DropdownOption[] => {
  if (!selectedValue || options.some((option) => option.value === selectedValue)) return options;
  return [
    ...options,
    { value: selectedValue, name: selectedValue, key: `${fieldName}-${selectedValue}` },
  ];
};
