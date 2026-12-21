import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("api/axios-client/axiosClient", () => ({
  default: { get: vi.fn() },
}));

import axiosClient from "api/axios-client/axiosClient";
import { getUIConfiguration } from "./action";
import { checkActionCondition } from "components/generics/Action/actionDependency";

const mockGet = vi.mocked(axiosClient.get);

const SPECIAL_MATERIAL_COUNTRIES = ["CN", "IN", "TR", "ZA"];

describe("getUIConfiguration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: non-DEV, so the local file branch is skipped and the API is used.
    vi.stubEnv("DEV", false);
  });

  afterEach(() => {
    // Do not leak the DEV stub into other tests/files.
    vi.unstubAllEnvs();
  });

  describe("API mode (non-DEV)", () => {
    it("calls API with correct country code", async () => {
      mockGet.mockResolvedValueOnce({ data: { forms: [] } });
      const result = await getUIConfiguration("ZA");
      expect(mockGet).toHaveBeenCalledTimes(1);
      expect(mockGet).toHaveBeenCalledWith("/v1/countries/ZA/ui-configuration");
      expect(result).toEqual({ forms: [] });
    });

    it.each(SPECIAL_MATERIAL_COUNTRIES)("requests the endpoint for %s", async (countryCode) => {
      mockGet.mockResolvedValueOnce({ data: { forms: [] } });
      await getUIConfiguration(countryCode);
      expect(mockGet).toHaveBeenCalledWith(`/v1/countries/${countryCode}/ui-configuration`);
    });

    it("returns only the response data, not the axios response", async () => {
      const data = { forms: [{ name: "JobOverview", sections: [], actions: [] }] };
      mockGet.mockResolvedValueOnce({ data, status: 200 });
      await expect(getUIConfiguration("IN")).resolves.toBe(data);
    });

    it("throws on API error", async () => {
      mockGet.mockRejectedValueOnce(new Error("Network Error"));
      await expect(getUIConfiguration("ZA")).rejects.toThrow("Network Error");
    });
  });

  describe("local configuration (DEV)", () => {
    beforeEach(() => {
      vi.stubEnv("DEV", true);
    });

    it.each(SPECIAL_MATERIAL_COUNTRIES)("does not call the API for %s", async (countryCode) => {
      await getUIConfiguration(countryCode);
      expect(mockGet).not.toHaveBeenCalled();
    });

    it.each(SPECIAL_MATERIAL_COUNTRIES)(
      "renders the special-material action between diagnostic actions for %s",
      async (countryCode) => {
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
            showAddSpecialMaterials: () => true,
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
            actionCallbacks: { ...ctx.actionCallbacks, showAddSpecialMaterials: () => false },
          }),
        ).toBe(false);

        // Visible only in the configured statuses.
        for (const currentStatus of [
          "IN_DIAGNOSTICS",
          "WAITING_FOR_APPROVAL",
          "REVISED",
          "REJECTED",
        ]) {
          expect(
            checkActionCondition(action?.dependency?.showAction, { ...ctx, currentStatus }),
          ).toBe(true);
        }
        expect(
          checkActionCondition(action?.dependency?.showAction, {
            ...ctx,
            currentStatus: "READY_FOR_DIAGNOSTIC",
          }),
        ).toBe(false);

        // Hidden while any required form value is empty.
        for (const field of ["actionType", "jobType", "typeOfUse", "faultCodeDropdown"]) {
          expect(
            checkActionCondition(action?.dependency?.showAction, {
              ...ctx,
              formValues: { ...ctx.formValues, [field]: field === "faultCodeDropdown" ? [] : "" },
            }),
          ).toBe(false);
        }
      },
    );

    it.each(SPECIAL_MATERIAL_COUNTRIES)(
      "includes ASC special-material sections in both forms for %s",
      async (countryCode) => {
        const config = await getUIConfiguration(countryCode);
        const addAscForm = config.forms.find((form) => form.name === "AddASC");
        const overviewForm = config.forms.find((form) => form.name === "ASCOverview");
        const createSection = addAscForm?.sections.find(
          (section) => section.name === "specialMaterialsConfiguration",
        );
        const overviewSection = overviewForm?.sections.find(
          (section) => section.name === "specialMaterialsConfiguration",
        );

        expect(createSection).toBeDefined();
        expect(overviewSection).toBeDefined();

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
            area.fields.some(
              (field) => field.name === "toggleSpecialMaterials" && field.isDisabled,
            ),
          ),
        ).toBe(true);
        expect(overviewSection?.actions.map((action) => action.onAction)).toEqual([
          "onCancelUpdate",
          "onSaveUpdate",
        ]);
      },
    );
  });
});
