import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import type { SpecialMaterialsPricePayload } from "./systemConfiguration.types";

const editSpecialMaterialsMock = vi.hoisted(() => vi.fn());

vi.mock("./action", () => ({
  editSpecialMaterials: editSpecialMaterialsMock,
}));

import { useEditSpecialMaterials } from "./hooks";

const payload: SpecialMaterialsPricePayload = {
  country: "TR",
  data: [],
  deleted: [],
};

const createWrapper =
  (queryClient: QueryClient) =>
  ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

describe("useEditSpecialMaterials", () => {
  it("invalidates the selected country materials and calls onSuccess", async () => {
    const queryClient = new QueryClient();
    const queryKey = ["specialMaterialsList", "TR"];
    queryClient.setQueryData(queryKey, []);
    editSpecialMaterialsMock.mockResolvedValueOnce({});
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useEditSpecialMaterials({ onSuccess }), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync(payload);
    });

    expect(editSpecialMaterialsMock).toHaveBeenCalledWith(payload);
    expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    expect(onSuccess).toHaveBeenCalled();
  });

  it("forwards mutation errors to onError", async () => {
    const queryClient = new QueryClient();
    const error = new Error("save failed");
    editSpecialMaterialsMock.mockRejectedValueOnce(error);
    const onError = vi.fn();
    const { result } = renderHook(() => useEditSpecialMaterials({ onError }), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(payload)).rejects.toBe(error);
    });

    expect(onError).toHaveBeenCalled();
  });
});
