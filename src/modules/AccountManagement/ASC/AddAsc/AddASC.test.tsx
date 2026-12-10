import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  useQueryClientMock,
  useMutationMock,
  useQueryMock,
  useParamsMock,
  setTouchedMock,
  setErrorsMock,
  setFieldValueMock,
  validateByActionMock,
  startValidationMock,
  stopValidationMock,
  setCurrentActionMock,
  scrollToFirstErrorMock,
  scrollToTopMock,
  mapAccountRolesToAPIFormatMock,
  resetMock,
  setMessagesMock,
  navigateMock,
  mutateMock,
  invalidateQueriesMock,
  setInitialFormValuesMock,
  formToInitializeRef,
  mapLaborCostDetailsToApiPayloadMock,
  mapExchangeLaborCostTableDataFromFormValuesMock,
  formikValuesRef,
  formInitStateRef,
  mutationModeRef,
  queryDataRef,
  ascQueryDataRef,
} = vi.hoisted(() => ({
  useQueryClientMock: vi.fn(),
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
  useParamsMock: vi.fn(() => ({})),
  setTouchedMock: vi.fn(async () => undefined),
  setErrorsMock: vi.fn(),
  setFieldValueMock: vi.fn(),
  validateByActionMock: vi.fn(),
  startValidationMock: vi.fn(),
  stopValidationMock: vi.fn(),
  setCurrentActionMock: vi.fn(),
  scrollToFirstErrorMock: vi.fn(),
  scrollToTopMock: vi.fn(),
  mapAccountRolesToAPIFormatMock: vi.fn((roles: string[]) => roles),
  resetMock: vi.fn(),
  setMessagesMock: vi.fn(),
  navigateMock: vi.fn(),
  mutateMock: vi.fn(),
  invalidateQueriesMock: vi.fn(),
  setInitialFormValuesMock: vi.fn(),
  formToInitializeRef: { current: undefined as unknown },
  mapLaborCostDetailsToApiPayloadMock: vi.fn(),
  mapExchangeLaborCostTableDataFromFormValuesMock: vi.fn(),
  formikValuesRef: {
    current: {
      name: "ASC Name",
      gst: "GST-1",
      email: "asc@mail.com",
      phoneNumber: "111222",
      companyVATNumber: "VAT-1",
      logo: [{ attachmentId: "logo-1", name: "logo.png", type: "image/png" }],
      isActive: true,
      houseNumber: "42",
      street: "Main",
      city: "Istanbul",
      state: "TR-34",
      postalCode: "34000",
      countryCode: "TR",
      laPriceChargeable: "10",
      frPriceChargeable: "11",
      pkPriceChargeable: "12",
      biqicName: "BIQIC",
      customerCode: "C1",
      serviceCenterType: "TYPE",
      laPrice: "20",
      frPrice: "21",
      pkPrice: "22",
      defaultCountry: "TR",
      reimbursementPeriodType: "WEEKLY",
      reimbursementCreateOn: "1",
      sparePartsDiscount: "1",
      accessoriesDiscount: "2",
      sparePartsIncentive: "3",
      accessoriesIncentive: "4",
      packagingCost: "5",
      accountRoles: ["ASC_TECHNICIAN"],
      firstName: "John",
      lastName: "Doe",
      userEmail: "user@mail.com",
      userPhoneNumber: "999",
      employeeCode: "E-1",
      reimbursementMethod_CAT1_repair: "FIXED",
      reimbursementMethod_CAT1_exchange: "DYNAMIC",
      sparePartLaborUnits_0: "39",
      newToolExchangeLaborUnits_1: "17",
      accessoryLaborUnits_2: "28",
    } as Record<string, unknown>,
  },
  formInitStateRef: {
    current: {
      sections: [
        {
          name: "generalInfo",
          index: 0,
          areas: [{ name: "generalInfo_area", fields: [{ name: "name" }, { name: "email" }] }],
        },
        {
          name: "pricing",
          index: 1,
          areas: [{ name: "pricing_area", fields: [{ name: "laPrice" }] }],
        },
      ],
      initialFormValues: {
        name: "",
        email: "",
        reimbursementCreateOn: "1",
      },
      allFields: [{ name: "name" }, { name: "email" }],
      mandatoryFields: {
        submit: { fieldList: ["name"] },
        save: { fieldList: ["name"] },
      },
      isInitialized: true,
    },
  },
  mutationModeRef: { current: "idle" as "idle" | "success" | "userCreationFailed" | "error" },
  queryDataRef: {
    current: {
      user: { countryCode: "TR", language: "en" },
      countryConfiguration: {
        isFreightAllowed: true,
        isPackagingAllowed: true,
        diagnosticsConfiguration: { addSpecialMaterialsAllowed: true },
        laborCostMethod: {
          repairCostConfiguration: {
            repairCosts: [
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L1",
                ranges: [],
                value: 100,
              },
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L2",
                ranges: [],
                value: 200,
              },
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L3",
                ranges: [],
                value: 300,
              },
            ],
          },
          newToolExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_A",
                matrix: [
                  { level: "L1", labourUnit: 7 },
                  { level: "L2", labourUnit: 8 },
                  { level: "L3", labourUnit: 9 },
                ],
              },
            ],
          },
          accessoryExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_B",
                matrix: [
                  { level: "L1", labourUnit: 6 },
                  { level: "L2", labourUnit: 8 },
                  { level: "L3", labourUnit: 10 },
                ],
              },
            ],
          },
          sparePartsExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_C",
                matrix: [
                  { level: "L1", labourUnit: 5 },
                  { level: "L2", labourUnit: 7 },
                  { level: "L3", labourUnit: 9 },
                ],
              },
            ],
          },
        },
        reimbursementConfig: [
          {
            category: "CAT1",
            reimbursementMethods: { REPAIR: "FIXED", EXCHANGE: "DYNAMIC" },
          },
        ],
        reimbursementPeriodType: "MONTHLY",
        reimbursementCreateOn: "7",
        currency: "TRY",
        currencySymbol: "₺",
      },
      uiConfiguration: {
        forms: [
          {
            name: "AddASC",
            sections: [
              { name: "generalInfo", index: 0 },
              { name: "pricing", index: 1 },
              { name: "boschInternalConfiguration", index: 2 },
              { name: "reimbursement", index: 3 },
              { name: "addAdmin", index: 4 },
            ],
            actions: [
              { onAction: "onSubmit" },
              { onAction: "onCancel" },
              { onAction: "saveDraft" },
            ],
          },
        ],
      },
    },
  },
  ascQueryDataRef: { current: undefined as unknown },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useParams: () => useParamsMock(),
  };
});

vi.mock("../../../../hooks/useBreadcrumbs", () => ({
  useBreadcrumbs: vi.fn(),
}));

vi.mock("../../../../contexts/messagescontext", () => ({
  MessagesContext: React.createContext({ setMessages: setMessagesMock }),
}));

vi.mock("@tanstack/react-query", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  return {
    ...actual,
    useQueryClient: () => useQueryClientMock(),
    useMutation: (...args: unknown[]) => useMutationMock(...args),
    useQuery: (...args: unknown[]) => useQueryMock(...args),
  };
});

vi.mock("../../../../hooks/useFormInitialization", () => ({
  useFormInitialization: (form: unknown) => {
    formToInitializeRef.current = form;
    return {
      ...formInitStateRef.current,
      setAllFields: vi.fn(),
      reset: resetMock,
      setInitialFormValues: setInitialFormValuesMock,
    };
  },
}));

vi.mock("../ASC.utils", async () => {
  const actual = await vi.importActual<typeof import("../ASC.utils")>("../ASC.utils");

  return {
    ...actual,
    mapLaborCostDetailsToApiPayload: (...args: unknown[]) => {
      mapLaborCostDetailsToApiPayloadMock(...args);
      return actual.mapLaborCostDetailsToApiPayload(
        args[0] as Parameters<typeof actual.mapLaborCostDetailsToApiPayload>[0],
        args[1] as Parameters<typeof actual.mapLaborCostDetailsToApiPayload>[1],
        args[2] as Parameters<typeof actual.mapLaborCostDetailsToApiPayload>[2],
        args[3] as Parameters<typeof actual.mapLaborCostDetailsToApiPayload>[3],
      );
    },
    mapExchangeLaborCostTableDataFromFormValues: (...args: unknown[]) => {
      mapExchangeLaborCostTableDataFromFormValuesMock(...args);
      return actual.mapExchangeLaborCostTableDataFromFormValues(
        args[0] as Parameters<typeof actual.mapExchangeLaborCostTableDataFromFormValues>[0],
        args[1] as Parameters<typeof actual.mapExchangeLaborCostTableDataFromFormValues>[1],
      );
    },
  };
});

vi.mock("../../../../components/generics/Form/useFormValidation", () => ({
  useFormValidation: () => ({
    validate: vi.fn(() => ({})),
    validateByAction: validateByActionMock,
    startValidation: startValidationMock,
    stopValidation: stopValidationMock,
    setCurrentAction: setCurrentActionMock,
  }),
}));

vi.mock("../../../../components/generics/Form/formValidation", () => ({
  getVisibleFieldsWithErrors: (_fields: unknown, errors: Record<string, string>) =>
    Object.keys(errors),
}));

vi.mock("../../../../utils/scrollToError", () => ({
  scrollToFirstError: (...args: unknown[]) => scrollToFirstErrorMock(...args),
  scrollToTop: (...args: unknown[]) => scrollToTopMock(...args),
}));

vi.mock("../../Employees/EmployeeOverview/EmployeeOverview.utils", () => ({
  mapAccountRolesToAPIFormat: (roles: string[]) => mapAccountRolesToAPIFormatMock(roles),
}));

vi.mock("@bosch/react-frok", () => ({
  ActivityIndicator: () => <div data-testid="loading" />,
}));

vi.mock("../../../../components/generics/Section/GenericSection", async () => {
  const { GenericFormContext } = await import(
    "../../../../components/generics/Form/GenericForm.context"
  );

  return {
    default: ({ section, onHeaderClick, isCollapsed }: any) => {
      const { actionCallbacks } = React.useContext(GenericFormContext);
      return (
        <>
          <button
            type="button"
            data-testid={`section-${section.name}`}
            data-collapsed={String(isCollapsed)}
            onClick={onHeaderClick}
          >
            {section.name}
          </button>
          {section.name === "freightAndPackagingConfiguration" && (
            <button
              type="button"
              data-testid="next-freight-and-packaging"
              onClick={() =>
                actionCallbacks.onNextSectionFreightAndPackagingConfiguration?.(
                  formikValuesRef.current,
                  {
                    setErrors: setErrorsMock,
                    setTouched: setTouchedMock,
                    setFieldValue: setFieldValueMock,
                  },
                )
              }
            >
              Next
            </button>
          )}
          {section.name === "specialMaterialsConfiguration" && (
            <button
              type="button"
              data-testid="next-special-materials"
              onClick={() =>
                actionCallbacks.onNextSectionSpecialMaterials?.(formikValuesRef.current, {
                  setErrors: setErrorsMock,
                  setTouched: setTouchedMock,
                  setFieldValue: setFieldValueMock,
                })
              }
            >
              Next
            </button>
          )}
        </>
      );
    },
  };
});

vi.mock("../../../../components/generics/Action/GenericAction", () => ({
  default: ({ onActionClick }: { onActionClick: (actionName?: string) => void }) => (
    <div>
      <button type="button" data-testid="action-submit" onClick={() => onActionClick("onSubmit")}>
        submit
      </button>
      <button type="button" data-testid="action-cancel" onClick={() => onActionClick("onCancel")}>
        cancel
      </button>
      <button
        type="button"
        data-testid="action-save-draft"
        onClick={() => onActionClick("saveDraft")}
      >
        saveDraft
      </button>
    </div>
  ),
}));

vi.mock("../../../../components/ui/ExchangeLaborCostModal/ExchangeLaborCostModal", () => ({
  default: () => <div data-testid="exchange-labor-cost-modal" />,
}));

vi.mock("../../../../components/ui/RepairLaborCostMatrixModal/RepairLaborCostMatrixModal", () => ({
  default: () => <div data-testid="repair-labor-cost-matrix-modal" />,
}));

vi.mock("formik", async () => {
  const actual = await vi.importActual<typeof import("formik")>("formik");
  return {
    ...actual,
    Formik: ({ children }: any) =>
      children({
        values: formikValuesRef.current,
        setErrors: setErrorsMock,
        setTouched: setTouchedMock,
        setFieldValue: setFieldValueMock,
      }),
    Form: ({ children }: { children: React.ReactNode }) => <form>{children}</form>,
  };
});

import AddASC from "./AddASC";

describe("AddASC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutationModeRef.current = "idle";
    ascQueryDataRef.current = undefined;
    useParamsMock.mockReturnValue({});

    formInitStateRef.current = {
      sections: [
        {
          name: "generalInfo",
          index: 0,
          areas: [{ name: "generalInfo_area", fields: [{ name: "name" }, { name: "email" }] }],
        },
        {
          name: "pricing",
          index: 1,
          areas: [{ name: "pricing_area", fields: [{ name: "laPrice" }] }],
        },
      ],
      initialFormValues: {
        name: "",
        email: "",
        reimbursementCreateOn: "1",
      },
      allFields: [{ name: "name" }, { name: "email" }],
      mandatoryFields: {
        submit: { fieldList: ["name"] },
        save: { fieldList: ["name"] },
      },
      isInitialized: true,
    };

    formikValuesRef.current = {
      name: "ASC Name",
      gst: "GST-1",
      email: "asc@mail.com",
      phoneNumber: "111222",
      companyVATNumber: "VAT-1",
      logo: [{ attachmentId: "logo-1", name: "logo.png", type: "image/png" }],
      isActive: true,
      houseNumber: "42",
      street: "Main",
      city: "Istanbul",
      state: "TR-34",
      postalCode: "34000",
      countryCode: "TR",
      laPriceChargeable: "10",
      frPriceChargeable: "11",
      pkPriceChargeable: "12",
      biqicName: "BIQIC",
      customerCode: "C1",
      serviceCenterType: "TYPE",
      laPrice: "20",
      frPrice: "21",
      pkPrice: "22",
      defaultCountry: "TR",
      reimbursementPeriodType: "WEEKLY",
      reimbursementCreateOn: "1",
      sparePartsDiscount: "1",
      accessoriesDiscount: "2",
      sparePartsIncentive: "3",
      accessoriesIncentive: "4",
      packagingCost: "5",
      accountRoles: ["ASC_TECHNICIAN"],
      firstName: "John",
      lastName: "Doe",
      userEmail: "user@mail.com",
      userPhoneNumber: "999",
      employeeCode: "E-1",
      reimbursementMethod_CAT1_repair: "FIXED",
      reimbursementMethod_CAT1_exchange: "DYNAMIC",
      sparePartLaborUnits_0: "39",
      newToolExchangeLaborUnits_1: "17",
      accessoryLaborUnits_2: "28",
      toggleFreightCost: true,
      toggleSpecialMaterials: false,
      typeOfCostFreightLevel1: "NO_LIMIT",
      typeOfCostFreightLevel2: "MAXIMUM_COST",
      typeOfCostFreightLevel3: "FIXED_COST",
      freightCostType_defaultCostNoLimitLevel1: "11",
      freightCostType_maximumCostMaximumLevel2: "120",
      freightCostType_defaultCostMaximumLevel2: "60",
      freightCostType_defaultCostFixedLevel3: "33",
      togglePackagingCost: false,
      typeOfCostPackagingLevel1: "FIXED_COST",
      typeOfCostPackagingLevel2: "NO_LIMIT",
      typeOfCostPackagingLevel3: "MAXIMUM_COST",
      packagingCostType_defaultCostFixedLevel1: "8",
      packagingCostType_defaultCostNoLimitLevel2: "16",
      packagingCostType_maximumCostMaximumLevel3: "90",
      packagingCostType_defaultCostMaximumLevel3: "45",
    };

    queryDataRef.current = {
      user: { countryCode: "TR", language: "en" },
      countryConfiguration: {
        isFreightAllowed: true,
        isPackagingAllowed: true,
        diagnosticsConfiguration: { addSpecialMaterialsAllowed: true },
        laborCostMethod: {
          repairCostConfiguration: {
            repairCosts: [
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L1",
                ranges: [],
                value: 100,
              },
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L2",
                ranges: [],
                value: 200,
              },
              {
                method: "LABOR_UNIT_X_COST_FROM_ASC",
                level: "L3",
                ranges: [],
                value: 300,
              },
            ],
          },
          newToolExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_A",
                matrix: [
                  { level: "L1", labourUnit: 7 },
                  { level: "L2", labourUnit: 8 },
                  { level: "L3", labourUnit: 9 },
                ],
              },
            ],
          },
          accessoryExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_B",
                matrix: [
                  { level: "L1", labourUnit: 6 },
                  { level: "L2", labourUnit: 8 },
                  { level: "L3", labourUnit: 10 },
                ],
              },
            ],
          },
          sparePartsExchange: {
            prices: [
              { level: "L1", source: "SAP", unitPrice: 10 },
              { level: "L2", source: "SAP", unitPrice: 20 },
              { level: "L3", source: "SAP", unitPrice: 30 },
            ],
            reasonMapping: [
              {
                reasonType: "REASON_C",
                matrix: [
                  { level: "L1", labourUnit: 5 },
                  { level: "L2", labourUnit: 7 },
                  { level: "L3", labourUnit: 9 },
                ],
              },
            ],
          },
        },
        reimbursementConfig: [
          {
            category: "CAT1",
            reimbursementMethods: { REPAIR: "FIXED", EXCHANGE: "DYNAMIC" },
          },
        ],
        reimbursementPeriodType: "MONTHLY",
        reimbursementCreateOn: "7",
        currency: "TRY",
        currencySymbol: "₺",
      },
      uiConfiguration: {
        forms: [
          {
            name: "AddASC",
            sections: [
              { name: "generalInfo", index: 0 },
              { name: "pricing", index: 1 },
              { name: "boschInternalConfiguration", index: 2 },
              { name: "reimbursement", index: 3 },
              { name: "addAdmin", index: 4 },
            ],
            actions: [
              { onAction: "onSubmit" },
              { onAction: "onCancel" },
              { onAction: "saveDraft" },
            ],
          },
        ],
      },
    };

    useQueryClientMock.mockReturnValue({
      getQueryData: (key: unknown[]) => {
        if (key[0] === "user") return queryDataRef.current.user;
        if (key[0] === "countryConfiguration") return queryDataRef.current.countryConfiguration;
        if (key[0] === "UIConfiguration") return queryDataRef.current.uiConfiguration;
        return undefined;
      },
      invalidateQueries: invalidateQueriesMock,
    });

    useQueryMock.mockImplementation(({ queryKey }: { queryKey?: unknown[] }) => {
      if (queryKey?.[0] === "laborCostConfig") {
        return {
          data: {
            laborCostMethod: queryDataRef.current.countryConfiguration.laborCostMethod,
            freightCostDetails: {
              isAllowed: true,
              limits: [{ types: ["REPAIR"], l1: null, l2: null, l3: null }],
            },
            packagingCostDetails: {
              isAllowed: true,
              limits: [{ types: ["PACKAGING"], l1: null, l2: null, l3: null }],
            },
          },
          isLoading: !formInitStateRef.current.isInitialized,
        };
      }

      if (queryKey?.[0] === "ASC") {
        return { data: ascQueryDataRef.current, isLoading: false };
      }

      return { data: undefined, isLoading: false };
    });

    useMutationMock.mockImplementation(({ onSuccess, onError }: any) => {
      mutateMock.mockImplementation((variables: unknown) => {
        if (mutationModeRef.current === "success") {
          onSuccess?.(undefined, variables);
          return;
        }
        if (mutationModeRef.current === "userCreationFailed") {
          onError?.({ response: { data: { detail: "userCreationFailed" } } }, variables);
          return;
        }
        if (mutationModeRef.current === "error") {
          onError?.({ response: { data: { detail: "somethingElse" } } }, variables);
        }
      });
      return { mutate: mutateMock };
    });
  });

  it("renders loading state when form initialization is not ready", () => {
    formInitStateRef.current.isInitialized = false;

    render(<AddASC />);

    expect(screen.getByTestId("loading")).toBeInTheDocument();
  });

  it("renders loading state while labor cost config is loading even when form is initialized", () => {
    formInitStateRef.current.isInitialized = true;

    useQueryMock.mockImplementation(({ queryKey }: { queryKey?: unknown[] }) => {
      if (queryKey?.[0] === "laborCostConfig") {
        return {
          data: undefined,
          isLoading: true,
        };
      }

      if (queryKey?.[0] === "ASC") {
        return { data: ascQueryDataRef.current, isLoading: false };
      }

      return { data: undefined, isLoading: false };
    });

    render(<AddASC />);

    expect(screen.getByTestId("loading")).toBeInTheDocument();
  });

  it("renders sections and generic actions when initialized", () => {
    render(<AddASC />);

    expect(screen.getByTestId("section-generalInfo")).toBeInTheDocument();
    expect(screen.getByTestId("action-submit")).toBeInTheDocument();
    expect(screen.getByTestId("action-save-draft")).toBeInTheDocument();
  });

  it.each([
    { addSpecialMaterialsAllowed: false, sectionVisible: false },
    { addSpecialMaterialsAllowed: true, sectionVisible: true },
  ])(
    "passes the special-material section to form initialization only when allowed: $addSpecialMaterialsAllowed",
    ({ addSpecialMaterialsAllowed, sectionVisible }) => {
      queryDataRef.current.countryConfiguration.diagnosticsConfiguration.addSpecialMaterialsAllowed =
        addSpecialMaterialsAllowed;
      queryDataRef.current.uiConfiguration.forms[0].sections.push({
        name: "specialMaterialsConfiguration",
        index: 5,
      });

      render(<AddASC />);

      const form = formToInitializeRef.current as { sections: { name: string }[] };
      expect(
        form.sections.some((section) => section.name === "specialMaterialsConfiguration"),
      ).toBe(sectionVisible);
    },
  );

  it("keeps form initialization unchanged when AddASC UI configuration is missing", () => {
    queryDataRef.current.uiConfiguration.forms = [];

    render(<AddASC />);

    expect(formToInitializeRef.current).toBeNull();
  });

  it("filters Freight & Packaging when both cost configurations are disallowed", () => {
    queryDataRef.current.countryConfiguration.isFreightAllowed = false;
    queryDataRef.current.countryConfiguration.isPackagingAllowed = false;
    queryDataRef.current.uiConfiguration.forms[0].sections.push(
      { name: "freightAndPackagingConfiguration", index: 5 },
      { name: "specialMaterialsConfiguration", index: 6 },
    );

    render(<AddASC />);

    const form = formToInitializeRef.current as { sections: { name: string }[] };
    expect(
      form.sections.some((section) => section.name === "freightAndPackagingConfiguration"),
    ).toBe(false);
    expect(form.sections.some((section) => section.name === "specialMaterialsConfiguration")).toBe(
      true,
    );
  });

  it.each([
    { addSpecialMaterialsAllowed: false, nextSection: "reimbursement" },
    { addSpecialMaterialsAllowed: true, nextSection: "specialMaterialsConfiguration" },
  ])(
    "opens $nextSection after Freight & Packaging when special materials are allowed: $addSpecialMaterialsAllowed",
    async ({ addSpecialMaterialsAllowed, nextSection }) => {
      validateByActionMock.mockReturnValue({});
      queryDataRef.current.countryConfiguration.diagnosticsConfiguration.addSpecialMaterialsAllowed =
        addSpecialMaterialsAllowed;
      queryDataRef.current.uiConfiguration.forms[0].sections.push(
        { name: "freightAndPackagingConfiguration", index: 5 },
        { name: "specialMaterialsConfiguration", index: 6 },
        { name: "reimbursement", index: 7 },
      );
      formInitStateRef.current.sections = [
        { name: "freightAndPackagingConfiguration", index: 5, areas: [] },
        { name: "specialMaterialsConfiguration", index: 6, areas: [] },
        { name: "reimbursement", index: 7, areas: [] },
      ];

      render(<AddASC />);
      fireEvent.click(screen.getByTestId("next-freight-and-packaging"));

      await waitFor(() => {
        expect(screen.getByTestId(`section-${nextSection}`)).toHaveAttribute(
          "data-collapsed",
          "false",
        );
      });
    },
  );

  it("opens Reimbursement after Special Materials and validates the transition", async () => {
    validateByActionMock.mockReturnValue({});
    queryDataRef.current.uiConfiguration.forms[0].sections.push(
      { name: "specialMaterialsConfiguration", index: 5 },
      { name: "reimbursement", index: 6 },
    );
    formInitStateRef.current.sections = [
      { name: "specialMaterialsConfiguration", index: 5, areas: [] },
      { name: "reimbursement", index: 6, areas: [] },
    ];

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("next-special-materials"));

    await waitFor(() => {
      expect(screen.getByTestId("section-specialMaterialsConfiguration")).toHaveAttribute(
        "data-collapsed",
        "true",
      );
      expect(screen.getByTestId("section-reimbursement")).toHaveAttribute(
        "data-collapsed",
        "false",
      );
      expect(setCurrentActionMock).toHaveBeenCalledWith("nextSectionSpecialMaterials");
      expect(startValidationMock).toHaveBeenCalledWith("nextSectionSpecialMaterials");
    });
  });

  it("submits mapped payload and runs success side effects", async () => {
    validateByActionMock.mockReturnValue({});
    mutationModeRef.current = "success";

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(setCurrentActionMock).toHaveBeenCalledWith("submit");
      expect(startValidationMock).toHaveBeenCalledWith("submit");
      expect(stopValidationMock).toHaveBeenCalled();
      expect(mapAccountRolesToAPIFormatMock).toHaveBeenCalledWith(["ASC_TECHNICIAN"]);
      expect(mutateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          isDraft: false,
          payload: expect.objectContaining({
            serviceCenter: expect.objectContaining({
              isSpecialMaterialsAllowed: false,
              freightCostDetails: {
                isAllowed: true,
                limits: [
                  {
                    types: ["REPAIR"],
                    l1: {
                      limitType: "ACTUAL_AMOUNT",
                      lowestLimit: 0,
                      highestLimit: 99999999,
                      defaultValue: 11,
                    },
                    l2: {
                      limitType: "CAPPED_AMOUNT",
                      lowestLimit: 0,
                      highestLimit: 120,
                      defaultValue: 60,
                    },
                    l3: {
                      limitType: "FIXED_AMOUNT",
                      lowestLimit: 33,
                      highestLimit: 33,
                      defaultValue: 33,
                    },
                  },
                ],
              },
              packagingCostDetails: {
                isAllowed: false,
                limits: [
                  {
                    types: ["PACKAGING"],
                    l1: {
                      limitType: "FIXED_AMOUNT",
                      lowestLimit: 8,
                      highestLimit: 8,
                      defaultValue: 8,
                    },
                    l2: {
                      limitType: "ACTUAL_AMOUNT",
                      lowestLimit: 0,
                      highestLimit: 99999999,
                      defaultValue: 16,
                    },
                    l3: {
                      limitType: "CAPPED_AMOUNT",
                      lowestLimit: 0,
                      highestLimit: 90,
                      defaultValue: 45,
                    },
                  },
                ],
              },
            }),
          }),
        }),
      );
      expect(mapLaborCostDetailsToApiPayloadMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          level1Exchange: expect.arrayContaining([
            expect.objectContaining({
              reasonType: "REASON_C",
              sparePartLaborUnit: 39,
            }),
            expect.objectContaining({
              reasonType: "REASON_A",
              newToolExchangeLaborUnit: 17,
            }),
            expect.objectContaining({
              reasonType: "REASON_B",
              accessoryLaborUnit: 28,
            }),
          ]),
        }),
        expect.anything(),
      );
      expect(setMessagesMock).toHaveBeenCalledWith([
        { type: "success", duration: 5000, text: "ASCCreatedSuccessfully" },
      ]);
      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["ascProfiles"] });
      expect(navigateMock).toHaveBeenCalledWith("/asc-profiles");
      expect(scrollToTopMock).toHaveBeenCalled();
    });
  });

  it("blocks submit and marks fields when validation fails", async () => {
    validateByActionMock.mockReturnValue({ laPrice: "required" });

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(setErrorsMock).toHaveBeenCalledWith({ laPrice: "required" });
      expect(setTouchedMock).toHaveBeenCalledWith({ laPrice: true });
      expect(scrollToFirstErrorMock).toHaveBeenCalledWith(["laPrice"]);
      expect(screen.getByTestId("section-pricing")).toHaveAttribute("data-collapsed", "false");
      expect(mutateMock).not.toHaveBeenCalled();
      expect(stopValidationMock).not.toHaveBeenCalled();
    });
  });

  it("runs saveDraft validation and submits draft payload", async () => {
    validateByActionMock.mockReturnValue({});

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-save-draft"));

    await waitFor(() => {
      expect(setCurrentActionMock).toHaveBeenCalledWith("save");
      expect(startValidationMock).toHaveBeenCalledWith("save");
      expect(stopValidationMock).toHaveBeenCalled();
      expect(mutateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          isDraft: true,
          payload: expect.objectContaining({
            serviceCenter: expect.objectContaining({
              isSpecialMaterialsAllowed: false,
              freightCostDetails: expect.objectContaining({
                isAllowed: true,
                limits: [
                  expect.objectContaining({
                    l1: expect.objectContaining({ limitType: "ACTUAL_AMOUNT", defaultValue: 11 }),
                    l2: expect.objectContaining({
                      limitType: "CAPPED_AMOUNT",
                      highestLimit: 120,
                      defaultValue: 60,
                    }),
                    l3: expect.objectContaining({ limitType: "FIXED_AMOUNT", defaultValue: 33 }),
                  }),
                ],
              }),
              packagingCostDetails: expect.objectContaining({
                isAllowed: false,
                limits: [
                  expect.objectContaining({
                    l1: expect.objectContaining({ limitType: "FIXED_AMOUNT", defaultValue: 8 }),
                    l2: expect.objectContaining({
                      limitType: "ACTUAL_AMOUNT",
                      defaultValue: 16,
                    }),
                    l3: expect.objectContaining({
                      limitType: "CAPPED_AMOUNT",
                      highestLimit: 90,
                      defaultValue: 45,
                    }),
                  }),
                ],
              }),
              laborCostMethod: expect.objectContaining({
                newToolExchange: expect.objectContaining({
                  reasonMapping: expect.arrayContaining([
                    expect.objectContaining({
                      reasonType: "REASON_A",
                      matrix: expect.arrayContaining([
                        expect.objectContaining({ level: "L1", labourUnit: 17 }),
                      ]),
                    }),
                  ]),
                }),
                accessoryExchange: expect.objectContaining({
                  reasonMapping: expect.arrayContaining([
                    expect.objectContaining({
                      reasonType: "REASON_B",
                      matrix: expect.arrayContaining([
                        expect.objectContaining({ level: "L1", labourUnit: 28 }),
                      ]),
                    }),
                  ]),
                }),
                sparePartsExchange: expect.objectContaining({
                  reasonMapping: expect.arrayContaining([
                    expect.objectContaining({
                      reasonType: "REASON_C",
                      matrix: expect.arrayContaining([
                        expect.objectContaining({ level: "L1", labourUnit: 39 }),
                      ]),
                    }),
                  ]),
                }),
              }),
            }),
          }),
        }),
      );
    });
  });

  it("preserves draft labor tables when submitting without editing them", async () => {
    useParamsMock.mockReturnValue({ ascId: "ASC-DRAFT" });
    formikValuesRef.current = {
      ...formikValuesRef.current,
      sparePartLaborUnits_0: undefined,
      sparePartLaborUnits_1: undefined,
      sparePartLaborUnits_2: undefined,
      newToolExchangeLaborUnits_0: undefined,
      newToolExchangeLaborUnits_1: undefined,
      newToolExchangeLaborUnits_2: undefined,
      accessoryLaborUnits_0: undefined,
      accessoryLaborUnits_1: undefined,
      accessoryLaborUnits_2: undefined,
    };
    queryDataRef.current.countryConfiguration.laborCostMethod.repairCostConfiguration.repairCosts[0] =
      {
        method: "MATRIX",
        level: "L1",
        ranges: [],
        value: null,
      };
    ascQueryDataRef.current = {
      serviceCenter: {
        ascId: "ASC-DRAFT",
        address: {
          street: "Street",
          houseNumber: "1",
          city: "City",
          stateProvinceRegion: "TR",
          postalCode: "1000",
          countryCode: "TR",
        },
        laborCostMethod: {
          repairCosts: [
            {
              method: "MATRIX",
              level: "L1",
              ranges: [{ labourUnitRange: [0, 10], value: 987 }],
              value: null,
            },
          ],
          newToolExchange: {
            prices: [],
            reasonMapping: [{ reasonType: "REASON_A", matrix: [{ level: "L1", labourUnit: 777 }] }],
          },
          accessoryExchange: {
            prices: [],
            reasonMapping: [{ reasonType: "REASON_B", matrix: [{ level: "L1", labourUnit: 666 }] }],
          },
          sparePartsExchange: {
            prices: [],
            reasonMapping: [{ reasonType: "REASON_C", matrix: [{ level: "L1", labourUnit: 555 }] }],
          },
        },
        reimbursementConfig: [],
      },
      firstUser: {},
    };
    validateByActionMock.mockReturnValue({});

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(mutateMock).toHaveBeenCalled();
    });

    const submittedPayload = mutateMock.mock.calls[0][0].payload.serviceCenter.laborCostMethod;
    expect(submittedPayload.repairCosts[0].ranges).toEqual([
      { labourUnitRange: [0, 10], value: 987 },
    ]);
    expect(submittedPayload.newToolExchange.reasonMapping[0].matrix).toContainEqual({
      level: "L1",
      labourUnit: 777,
    });
    expect(submittedPayload.accessoryExchange.reasonMapping[0].matrix).toContainEqual({
      level: "L1",
      labourUnit: 666,
    });
    expect(submittedPayload.sparePartsExchange.reasonMapping[0].matrix).toContainEqual({
      level: "L1",
      labourUnit: 555,
    });
  });

  it("blocks saveDraft and scrolls when draft validation fails", async () => {
    validateByActionMock.mockReturnValue({ email: "required" });

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-save-draft"));

    await waitFor(() => {
      expect(setCurrentActionMock).toHaveBeenCalledWith("save");
      expect(setErrorsMock).toHaveBeenCalledWith({ email: "required" });
      expect(setTouchedMock).toHaveBeenCalledWith({ email: true });
      expect(scrollToFirstErrorMock).toHaveBeenCalledWith(["email"]);
      expect(mutateMock).not.toHaveBeenCalled();
    });
  });

  it("normalizes empty accountRoles to null before submit validation", async () => {
    formikValuesRef.current = {
      ...formikValuesRef.current,
      accountRoles: [],
    };
    validateByActionMock.mockImplementation((_actionName, values) => {
      expect(values.accountRoles).toBeNull();
      return { accountRoles: "required" };
    });

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(setCurrentActionMock).toHaveBeenCalledWith("submit");
      expect(setErrorsMock).toHaveBeenCalledWith({ accountRoles: "required" });
      expect(setTouchedMock).toHaveBeenCalledWith({ accountRoles: true });
      expect(scrollToFirstErrorMock).toHaveBeenCalledWith(["accountRoles"]);
      expect(mutateMock).not.toHaveBeenCalled();
    });
  });

  it("resets form on cancel", async () => {
    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-cancel"));

    await waitFor(() => {
      expect(resetMock).toHaveBeenCalled();
      expect(setFieldValueMock).not.toHaveBeenCalled();
    });
  });

  it("handles userCreationFailed API error with warning and redirect", async () => {
    validateByActionMock.mockReturnValue({});
    mutationModeRef.current = "userCreationFailed";

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(setMessagesMock).toHaveBeenCalledWith([
        { type: "warning", text: "ascDraftCreatedWithoutUser" },
      ]);
      expect(navigateMock).toHaveBeenCalledWith("/asc-profiles");
      expect(scrollToTopMock).toHaveBeenCalled();
    });
  });

  it("handles generic API error with error message", async () => {
    validateByActionMock.mockReturnValue({});
    mutationModeRef.current = "error";

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(setMessagesMock).toHaveBeenCalledWith([
        { type: "error", duration: 5000, text: "failedToCreateAsc" },
      ]);
      expect(scrollToTopMock).toHaveBeenCalled();
    });
  });

  it("maps edit-mode draft data into initial form values", async () => {
    useParamsMock.mockReturnValue({ ascId: "ASC-9" });
    ascQueryDataRef.current = {
      serviceCenter: {
        ascId: "ASC-9",
        name: "Draft ASC",
        email: "draft@mail.com",
        phoneNumber: "123",
        gst: "GST",
        companyVATNumber: "VAT",
        isActive: true,
        address: {
          houseNumber: "1",
          street: "Street",
          city: "City",
          stateProvinceRegion: "State",
          postalCode: "1000",
          countryCode: "TR",
        },
        logo: { logoId: "logo-2", name: "logo2.png", type: "image/png" },
        pkPriceChargeable: 5,
        laPriceChargeable: 6,
        frPriceChargeable: 7,
        biqicName: "BQ",
        customerCode: "CC",
        serviceCenterType: "TYPE",
        laPrice: 1,
        frPrice: 2,
        pkPrice: 3,
        sparePartsDiscount: 0,
        accessoriesDiscount: 0,
        sparePartsIncentive: 0,
        accessoriesIncentive: 0,
        packagingCost: 0,
        defaultCountry: "TR",
        reimbursementPeriodType: "CUSTOM",
        reimbursementCreateOn: "2",
        isSpecialMaterialsAllowed: false,
        reimbursementConfig: [
          {
            category: "CAT1",
            reimbursementMethods: { REPAIR: "R1", EXCHANGE: "E1" },
          },
        ],
        laborCostMethod: {
          repairCosts: [
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L1",
              ranges: [],
              value: 100,
            },
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L2",
              ranges: [],
              value: 200,
            },
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L3",
              ranges: [],
              value: 300,
            },
          ],
          newToolExchange: {
            prices: [{ level: "L1", source: "SAP", unitPrice: 10 }],
            reasonMapping: [
              {
                reasonType: "REASON_A",
                matrix: [{ level: "L1", labourUnit: 7 }],
              },
            ],
          },
          accessoryExchange: {
            prices: [{ level: "L2", source: "SAP", unitPrice: 20 }],
            reasonMapping: [
              {
                reasonType: "REASON_B",
                matrix: [{ level: "L2", labourUnit: 8 }],
              },
            ],
          },
          sparePartsExchange: {
            prices: [{ level: "L3", source: "SAP", unitPrice: 30 }],
            reasonMapping: [
              {
                reasonType: "REASON_C",
                matrix: [{ level: "L3", labourUnit: 9 }],
              },
            ],
          },
        },
      },
      firstUser: {
        userId: "U-9",
        firstName: "Ann",
        lastName: "Lee",
        phoneNumber: "888",
        email: "ann@mail.com",
        employeeCode: "EMP-9",
        accountRoles: [{ id: "ASC_ADMIN" }],
      },
    };

    render(<AddASC />);

    await waitFor(() => {
      expect(setInitialFormValuesMock).toHaveBeenCalled();
    });

    const updater = setInitialFormValuesMock.mock.calls[0][0] as (
      prev: Record<string, unknown>,
    ) => Record<string, unknown>;

    const mapped = updater({ baseline: true });
    expect(mapped).toMatchObject({
      baseline: true,
      ascId: "ASC-9",
      name: "Draft ASC",
      userEmail: "ann@mail.com",
      accountRoles: ["ASC_ADMIN"],
      toggleSpecialMaterials: false,
      reimbursementMethod_CAT1_repair: "R1",
      reimbursementMethod_CAT1_exchange: "E1",
    });
  });

  it("renders edit mode without crashing when laborCostMethod is missing", async () => {
    useParamsMock.mockReturnValue({ ascId: "ASC-LEGACY" });
    ascQueryDataRef.current = {
      serviceCenter: {
        ascId: "ASC-LEGACY",
        name: "Legacy Draft ASC",
        email: "legacy@mail.com",
        phoneNumber: "123",
        gst: "GST",
        companyVATNumber: "VAT",
        isActive: true,
        address: {
          houseNumber: "1",
          street: "Street",
          city: "City",
          stateProvinceRegion: "State",
          postalCode: "1000",
          countryCode: "TR",
        },
        logo: { logoId: "logo-2", name: "logo2.png", type: "image/png" },
        pkPriceChargeable: 5,
        laPriceChargeable: 6,
        frPriceChargeable: 7,
        biqicName: "BQ",
        customerCode: "CC",
        serviceCenterType: "TYPE",
        laPrice: 1,
        frPrice: 2,
        pkPrice: 3,
        sparePartsDiscount: 0,
        accessoriesDiscount: 0,
        sparePartsIncentive: 0,
        accessoriesIncentive: 0,
        packagingCost: 0,
        defaultCountry: "TR",
        reimbursementPeriodType: "CUSTOM",
        reimbursementCreateOn: "2",
        reimbursementConfig: [],
      },
      firstUser: {
        userId: "U-LEGACY",
        firstName: "Ann",
        lastName: "Lee",
        phoneNumber: "888",
        email: "ann@mail.com",
        employeeCode: "EMP-9",
        accountRoles: [{ id: "ASC_ADMIN" }],
      },
    };

    render(<AddASC />);

    expect(await screen.findByTestId("section-generalInfo")).toBeInTheDocument();
  });

  it("uses country config defaults for reimbursement in create mode", async () => {
    render(<AddASC />);

    await waitFor(() => {
      expect(setInitialFormValuesMock).toHaveBeenCalled();
    });

    const lastCallIndex = setInitialFormValuesMock.mock.calls.length - 1;
    const updater = setInitialFormValuesMock.mock.calls[lastCallIndex][0] as (
      prev: Record<string, unknown>,
    ) => Record<string, unknown>;

    const mapped = updater({ existing: "value" });
    expect(mapped).toMatchObject({
      existing: "value",
      reimbursementMethod_CAT1_repair: "FIXED",
      reimbursementMethod_CAT1_exchange: "DYNAMIC",
      reimbursementCreateOn: "7",
      reimbursementPeriodType: "MONTHLY",
    });
  });

  it("sends edit payload with ascId, first user id, and null createOn for custom period", async () => {
    validateByActionMock.mockReturnValue({});
    useParamsMock.mockReturnValue({ ascId: "ASC-42" });
    ascQueryDataRef.current = {
      serviceCenter: {
        ascId: "ASC-42",
        name: "Draft ASC",
        email: "draft@mail.com",
        phoneNumber: "123",
        gst: "GST",
        companyVATNumber: "VAT",
        isActive: true,
        address: {
          houseNumber: "1",
          street: "Street",
          city: "City",
          stateProvinceRegion: "State",
          postalCode: "1000",
          countryCode: "TR",
        },
        logo: { logoId: "logo-2", name: "logo2.png", type: "image/png" },
        pkPriceChargeable: 5,
        laPriceChargeable: 6,
        frPriceChargeable: 7,
        biqicName: "BQ",
        customerCode: "CC",
        serviceCenterType: "TYPE",
        laPrice: 1,
        frPrice: 2,
        pkPrice: 3,
        sparePartsDiscount: 0,
        accessoriesDiscount: 0,
        sparePartsIncentive: 0,
        accessoriesIncentive: 0,
        packagingCost: 0,
        defaultCountry: "TR",
        reimbursementPeriodType: "CUSTOM",
        reimbursementCreateOn: "2",
        reimbursementConfig: [],
        laborCostMethod: {
          repairCosts: [
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L1",
              ranges: [],
              value: 100,
            },
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L2",
              ranges: [],
              value: 200,
            },
            {
              method: "LABOR_UNIT_X_COST_FROM_ASC",
              level: "L3",
              ranges: [],
              value: 300,
            },
          ],
          newToolExchange: {
            prices: [{ level: "L1", source: "SAP", unitPrice: 10 }],
            reasonMapping: [
              {
                reasonType: "REASON_A",
                matrix: [{ level: "L1", labourUnit: 7 }],
              },
            ],
          },
          accessoryExchange: {
            prices: [{ level: "L2", source: "SAP", unitPrice: 20 }],
            reasonMapping: [
              {
                reasonType: "REASON_B",
                matrix: [{ level: "L2", labourUnit: 8 }],
              },
            ],
          },
          sparePartsExchange: {
            prices: [{ level: "L3", source: "SAP", unitPrice: 30 }],
            reasonMapping: [
              {
                reasonType: "REASON_C",
                matrix: [{ level: "L3", labourUnit: 9 }],
              },
            ],
          },
        },
      },
      firstUser: {
        userId: "U-42",
        firstName: "Ann",
        lastName: "Lee",
        phoneNumber: "888",
        email: "ann@mail.com",
        employeeCode: "EMP-9",
        accountRoles: [{ id: "ASC_ADMIN" }],
      },
    };
    formikValuesRef.current = {
      ...formikValuesRef.current,
      reimbursementPeriodType: "CUSTOM",
      reimbursementCreateOn: "10",
    };

    render(<AddASC />);
    fireEvent.click(screen.getByTestId("action-submit"));

    await waitFor(() => {
      expect(mutateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          isDraft: false,
          payload: expect.objectContaining({
            firstUser: expect.objectContaining({ userId: "U-42" }),
            serviceCenter: expect.objectContaining({
              ascId: "ASC-42",
              reimbursementPeriodType: "CUSTOM",
              reimbursementCreateOn: null,
            }),
          }),
        }),
      );
    });
  });
});
