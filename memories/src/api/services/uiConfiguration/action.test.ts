import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("api/axios-client/axiosClient", () => ({
  default: { get: vi.fn() },
}));

// Force non-DEV mode so the local file branch is skipped
vi.stubEnv("DEV", false);

import axiosClient from "api/axios-client/axiosClient";
import { getUIConfiguration } from "./action";
import { checkActionCondition } from "components/generics/Action/actionDependency";

const mockGet = vi.mocked(axiosClient.get);

describe("getUIConfiguration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DEV", false);
  });

  it("calls API with correct country code", async () => {
    mockGet.mockResolvedValueOnce({ data: { forms: [] } });
    const result = await getUIConfiguration("ZA");
    expect(mockGet).toHaveBeenCalledWith("/v1/countries/ZA/ui-configuration");
    expect(result).toEqual({ forms: [] });
  });

  it("throws on API error", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    await expect(getUIConfiguration("ZA")).rejects.toThrow("Network Error");
  });

  it.each(["CN", "IN", "TR", "ZA"])(
    "renders the special-material action between diagnostic actions for %s",
    async (countryCode) => {
      vi.stubEnv("DEV", true);
      const config = await getUIConfiguration(countryCode);
      const actions = config.forms
        .flatMap((form) => form.sections)
        .find((section) =>
          section.actions?.some((action) => action.onAction === "onAddSparePart"),
        )?.actions;
      expect(actions).toBeDefined();
      const specialIndex =
        actions?.findIndex((action) => action.name === "addSpecialMaterials") ?? -1;
      expect(specialIndex).toBeGreaterThan(0);
      expect(actions?.[specialIndex - 1].name).toBe("addRow");
      expect(actions?.[specialIndex + 1].name).toBe("productDetails");
      const action = actions?.[specialIndex];
      expect(action?.onAction).toBe("onAddSpecialMaterials");
      const ctx = {
        currentStatus: "IN_DIAGNOSTICS",
        formValues: {
          actionType: "REPAIR",
          jobType: "CHARGEABLE",
          typeOfUse: "PROFESSIONAL",
          faultCodeDropdown: ["FAULT"],
        },
        user: undefined,
        actionCallbacks: {
          showAddRow: () => true,
          enableAddingSpecialMaterials: () => true,
        },
      };
      expect(checkActionCondition(action?.dependency?.showAction, ctx)).toBe(true);
      expect(checkActionCondition(action?.dependency?.enableAction, ctx)).toBe(true);
      expect(
        checkActionCondition(action?.dependency?.enableAction, {
          ...ctx,
          actionCallbacks: { ...ctx.actionCallbacks, enableAddingSpecialMaterials: () => false },
        }),
      ).toBe(false);
      expect(
        checkActionCondition(action?.dependency?.showAction, {
          ...ctx,
          actionCallbacks: { ...ctx.actionCallbacks, showAddRow: () => false },
        }),
      ).toBe(false);
    },
  );

  it.each(["CN", "IN", "TR", "ZA"])(
    "includes ASC special-material sections in both forms for %s",
    async (countryCode) => {
      vi.stubEnv("DEV", true);
      const config = await getUIConfiguration(countryCode);
      const addAscForm = config.forms.find((form) => form.name === "AddASC");
      const overviewForm = config.forms.find((form) => form.name === "ASCOverview");
      const createSection = addAscForm?.sections.find(
        (section) => section.name === "specialMaterialsConfiguration",
      );
      const overviewSection = overviewForm?.sections.find(
        (section) => section.name === "specialMaterialsConfiguration",
      );

      expect(
        createSection?.areas.some((area) =>
          area.fields.some((field) => field.name === "toggleSpecialMaterials"),
        ),
      ).toBe(true);
      expect(createSection?.actions.map((action) => action.onAction)).toEqual([
        "saveDraft",
        "onNextSectionSpecialMaterials",
      ]);
      expect(overviewSection?.isTab).toBe(true);
      expect(
        overviewSection?.areas.some((area) =>
          area.fields.some((field) => field.name === "toggleSpecialMaterials" && field.isDisabled),
        ),
      ).toBe(true);
      expect(overviewSection?.actions.map((action) => action.onAction)).toEqual([
        "onCancelUpdate",
        "onSaveUpdate",
      ]);
    },
  );
});
