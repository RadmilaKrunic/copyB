import { useMutation, useQueryClient, type UseMutationOptions } from "@tanstack/react-query";
import { editSpecialMaterials } from "./action";
import type { SpecialMaterialsPricePayload } from "./systemConfiguration.types";

export const useEditSpecialMaterials = (
  options?: UseMutationOptions<unknown, Error, SpecialMaterialsPricePayload>,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SpecialMaterialsPricePayload) => editSpecialMaterials(payload),
    ...options,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({
        queryKey: ["specialMaterialsList", args[1].country],
      });
      options?.onSuccess?.(...args);
    },
  });
};
