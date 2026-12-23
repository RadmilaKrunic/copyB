import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { HeaderUserData } from "api/services/header/action";
import { OptionsSourceProps } from "../../generics/Field/GenericField.types";
import { DropdownOption } from "./DynamicDropdown.types";
import {
  getOptionsSourceQueryKey,
  mapSourceOptions,
  readPath,
  withSelectedValue,
} from "./optionsSource";

interface UseSourceOptionsParams {
  name: string;
  optionsSource: OptionsSourceProps | undefined;
  selectedValue: string;
  multiSelect: boolean;
}

/** Options read from an object already in the query cache (see `OptionsSourceProps`). */
export const useSourceOptions = ({
  name,
  optionsSource,
  selectedValue,
  multiSelect,
}: UseSourceOptionsParams): DropdownOption[] => {
  const queryClient = useQueryClient();
  const countryCode = queryClient.getQueryData<HeaderUserData>(["user"])?.countryCode;
  const queryKey = optionsSource
    ? getOptionsSourceQueryKey(optionsSource.source, countryCode)
    : null;
  const sourceData = queryKey === null ? undefined : queryClient.getQueryData(queryKey);

  return useMemo(() => {
    if (!optionsSource || sourceData === undefined) return [];
    const mapped = mapSourceOptions(name, readPath(sourceData, optionsSource.path), optionsSource);
    return multiSelect ? mapped : withSelectedValue(name, mapped, selectedValue);
  }, [optionsSource, sourceData, name, multiSelect, selectedValue]);
};
