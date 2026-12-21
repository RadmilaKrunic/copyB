import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GenericFormContext } from "components/generics/Form/GenericForm.context";

interface TestSection {
  name: string;
  label?: string;
  position?: number;
  isDisabled?: boolean;
  areas?: { fields: { name: string }[] }[];
}

const {
  useQueryClientMock,
  useQueryMock,
  useMutationMock,
  useParamsMock,
  useLocationMock,
  useResourceUIConfigurationMock,
  invalidateQueriesMock,
  setQueryDataMock,
  mutateMock,
  setMessagesMock,
  setAllFieldsMock,
  setSectionsMock,
  setInitialFormValuesMock,
  formToInitializeRef,
  countryConfigRef,
  setTouchedMock,
  setErrorsMock,
  setFieldValueMock,
  toggleSectionFieldsDisabledMock,
  useActionWithValidationMock,
  actionWithValidationRunnerMock,
  putMock,
  createUiConfig,
  queryStateRef,
  formInitStateRef,
  formValuesRef,
  userRef,
} = vi.hoisted(() => ({
  useQueryClientMock: vi.fn(),
  useQueryMock: vi.fn(),
  useMutationMock: vi.fn(),
  useParamsMock: vi.fn(),
  useLocationMock: vi.fn(),
  useResourceUIConfigurationMock: vi.fn(),
  invalidateQueriesMock: vi.fn(),
  setQueryDataMock: vi.fn(),
  mutateMock: vi.fn(),
  setMessagesMock: vi.fn(),
  setAllFieldsMock: vi.fn(),
  setSectionsMock: vi.fn(),
  setInitialFormValuesMock: vi.fn(),
  formToInitializeRef: { current: undefined as unknown },
  countryConfigRef: {
    current: { diagnosticsConfiguration: { addSpecialMaterialsAllowed: true } },
  },
  setTouchedMock: vi.fn(async () => undefined),
  setErrorsMock: vi.fn(),
  setFieldValueMock: vi.fn(),
  toggleSectionFieldsDisabledMock: vi.fn((allFields: unknown[]) => allFields),
  useActionWithValidationMock: vi.fn(),
  actionWithValidationRunnerMock: vi.fn(),
  putMock: vi.fn((url?: string) => Promise.resolve({ url })),
  // Fresh config per test: the component mutates section.isDisabled.
  createUiConfig: () => ({
    forms: [
      {
        name: "ASCOverview",
        sections: [{ name: "generalInfo", isDisabled: true, areas: [{ fields: [] }] }],
        actions: [{ onAction: "onDeactivateASC" }],
      },
    ],
  }),
  queryStateRef: {
    current: {
      data: undefined as any,
      isLoading: false,
    },
  },
  formInitStateRef: {
    current: {
      initialFormValues: {
        name: "",
        email: "",
        phoneNumber: "",
        gst: "",
        companyVATNumber: "",
        isActive: true,
        streetName: "Init Street",
        houseNumber: "7",
        city: "Init City",
        state: "Init State",
        postalCode: "1000",
        country: "TR",
        bankName: "Init Bank",
        accountNumber: "ACC-1",
        reimbursementPeriodType: "WEEKLY",
        reimbursementCreateOn: "1",
        biqicName: "Init BIQIC",
        customerCode: "INIT-CODE",
        serviceCenterType: "INIT-TYPE",
        laPrice: "1",
        frPrice: "2",
        pkPrice: "3",
        laPriceChargeable: "4",
        frPriceChargeable: "5",
        pkPriceChargeable: "6",
        sparePartsDiscount: "0",
        accessoriesDiscount: "0",
        sparePartsIncentive: "0",
        accessoriesIncentive: "0",
        packagingCost: "0",
        notificationEmail: false,
        notificationSMS: false,
        parentNotificationEmail: false,
        parentNotificationSMS: false,
      } as Record<string, unknown>,
      sections: Array.of<TestSection>({
        name: "generalInfo",
        areas: [{ fields: [] }],
        isDisabled: true,
      }),
      allFields: [{ name: "name" }],
      mandatoryFields: { save: { fieldList: ["name"] } },
      tabs: Array.of<TestSection>({ name: "generalInfo", label: "generalInfo", position: 0 }),
      isInitialized: true,
    },
  },
  formValuesRef: {
    current: {
      name: "Updated ASC",
      email: "asc@bosch.com",
      phoneNumber: "555-01",
      gst: "GST-001",
      companyVATNumber: "VAT-001",
      isActive: true,
      streetName: "Street 1",
      houseNumber: "11",
      city: "Istanbul",
      state: "TR-34",
      postalCode: "34000",
      country: "TR",
      logo: [{ attachmentId: "logo-1", name: "logo.png", type: "image/png" }],
      reimbursementPeriodType: "CUSTOM",
      reimbursementCreateOn: "12",
      notificationEmail: true,
      notificationSMS: false,
      parentNotificationEmail: false,
      parentNotificationSMS: true,
    } as Record<string, unknown>,
  },
  userRef: {
    current: {
      ascId: "ASC-1",
      countryCode: "TR",
    },
  },
}));

const analyticsMock = vi.hoisted(() => ({
  trackAscSaved: vi.fn(),
  trackAscDeactivated: vi.fn(),
  trackActionFailed: vi.fn(),
}));

const MINIMAL_LABOR_COST_METHOD = {
  repairCosts: [],
  newToolExchange: { prices: [], reasonMapping: [] },
  accessoryExchange: { prices: [], reasonMapping: [] },
  sparePartsExchange: { prices: [], reasonMapping: [] },
};

vi.mock("@/analytics", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/analytics")),
  useAnalytics: () => analyticsMock,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useParams: () => useParamsMock(),
    useLocation: () => useLocationMock(),
  };
});

vi.mock("hooks/useBreadcrumbs", () => ({
  useBreadcrumbs: vi.fn(),
}));

// The real hook calls useQuery internally, which is mocked below to return the
// ASC query state, so the hook itself must be mocked.
vi.mock("hooks/useUIConfiguration", () => ({
  useResourceUIConfiguration: (...args: unknown[]) => useResourceUIConfigurationMock(...args),
}));

vi.mock("contexts/messagescontext", () => ({
  MessagesContext: React.createContext({ setMessages: setMessagesMock }),
}));

vi.mock("@tanstack/react-query", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  return {
    ...actual,
    useQueryClient: () => useQueryClientMock(),
    useQuery: (...args: unknown[]) => useQueryMock(...args),
    useMutation: (...args: unknown[]) => useMutationMock(...args),
  };
});

vi.mock("hooks/useFormInitialization", () => ({
  useFormInitialization: (form: unknown) => {
    formToInitializeRef.current = form;
    return {
      ...formInitStateRef.current,
      setAllFields: setAllFieldsMock,
      setSections: setSectionsMock,
      setInitialFormValues: setInitialFormValuesMock,
    };
  },
}));

vi.mock("components/generics/Form/useFormValidation", () => ({
  useFormValidation: () => ({
    validate: vi.fn(() => ({})),
    validateByAction: vi.fn(() => ({})),
    startValidation: vi.fn(),
    stopValidation: vi.fn(),
    setCurrentAction: vi.fn(),
  }),
}));

vi.mock("../../../../hooks/useActionWithValidation", () => ({
  useActionWithValidation: (...args: unknown[]) => useActionWithValidationMock(...args),
}));

vi.mock("components/ui/ActivityIndicatorWithDelay/ActivityIndicatorWithDelay", () => ({
  default: () => <div data-testid="loading" />,
}));

vi.mock("components/ui/OverviewHeader", () => ({
  default: () => <div data-testid="overview-header" />,
}));

vi.mock("components/generics/Section/GenericSection", () => ({
  default: ({ section, onEdit }: { section: { name: string }; onEdit: () => void }) => {
    return (
      <GenericFormContext.Consumer>
        {(context) => (
          <div>
            <div data-testid={`section-${section.name}`}>{section.name}</div>
            <button type="button" data-testid="edit-section" onClick={onEdit}>
              edit
            </button>
            <button
              type="button"
              data-testid="trigger-save"
              onClick={() => {
                const onSaveUpdate = context.actionCallbacks.onSaveUpdate;
                if (onSaveUpdate) {
                  onSaveUpdate(formValuesRef.current, {
                    setErrors: setErrorsMock,
                    setTouched: setTouchedMock,
                    setFieldValue: setFieldValueMock,
                  });
                }
              }}
            >
              save
            </button>
          </div>
        )}
      </GenericFormContext.Consumer>
    );
  },
}));

vi.mock("components/ui/ExchangeLaborCostModal/ExchangeLaborCostModal", () => ({
  default: () => <div data-testid="exchange-labor-modal" />,
}));

vi.mock("components/ui/RepairLaborCostMatrixModal/RepairLaborCostMatrixModal", () => ({
  default: () => <div data-testid="repair-labor-modal" />,
}));

vi.mock("components/generics/Action/GenericAction", () => ({
  default: ({ onActionClick }: { onActionClick: (actionName?: string) => void }) => (
    <button
      type="button"
      data-testid="deactivate-asc"
      onClick={() => onActionClick("onDeactivateASC")}
    >
      deactivate
    </button>
  ),
}));

vi.mock("@bosch/react-frok", () => ({
  TabNavigation: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tab-navigation">{children}</div>
  ),
  Tab: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("formik", async () => {
  const actual = await vi.importActual<typeof import("formik")>("formik");
  return {
    ...actual,
    Formik: ({ children }: any) => children({ setFieldValue: setFieldValueMock }),
    Form: ({ children }: { children: React.ReactNode }) => <form>{children}</form>,
  };
});

vi.mock("components/generics/utils", async () => {
  const actual = await vi.importActual<typeof import("components/generics/utils")>(
    "components/generics/utils",
  );
  return {
    ...actual,
    toggleSectionFieldsDisabled: (allFields: unknown[]) =>
      toggleSectionFieldsDisabledMock(allFields),
  };
});

vi.mock("../../../../api/axios-client/axiosClient", async () => {
  const actual = await vi.importActual<typeof import("../../../../api/axios-client/axiosClient")>(
    "../../../../api/axios-client/axiosClient",
  );

  return {
    ...actual,
    default: {
      ...actual.default,
      put: (url: string) => putMock(url),
    },
    createApiClient: vi.fn(() => ({
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    })),
  };
});

import AscOverview from "./AscOverview";

describe("AscOverview", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    formInitStateRef.current = {
      ...formInitStateRef.current,
      sections: [{ name: "generalInfo", areas: [{ fields: [] }], isDisabled: true }],
      tabs: [{ name: "generalInfo", label: "generalInfo", position: 0 }],
      isInitialized: true,
    };

    useParamsMock.mockReturnValue({});
    useLocationMock.mockReturnValue({ hash: "#generalInfo" });

    useResourceUIConfigurationMock.mockReturnValue({
      uiConfiguration: createUiConfig(),
      countryCode: "TR",
      isLoading: false,
      isError: false,
    });

    useQueryClientMock.mockReturnValue({
      getQueryData: (key: unknown[]) => {
        if (key[0] === "user") return userRef.current;
        if (key[0] === "countryConfiguration") return countryConfigRef.current;
        return undefined;
      },
      invalidateQueries: invalidateQueriesMock,
      setQueryData: setQueryDataMock,
    });

    useQueryMock.mockImplementation(() => queryStateRef.current);

    useMutationMock.mockImplementation(() => ({
      mutate: (payload: unknown, config?: { onSettled?: () => void }) => {
        mutateMock(payload, config);
        config?.onSettled?.();
      },
    }));

    useActionWithValidationMock.mockReturnValue(
      (
        actionName: string,
        formValues: Record<string, unknown>,
        helpers: { setErrors: (errors: Record<string, unknown>) => void; setTouched: () => void },
        onSuccess: () => void,
      ) => {
        actionWithValidationRunnerMock(actionName, formValues, helpers);
        onSuccess();
      },
    );
  });

  it("shows loading when ASC data is loading", () => {
    queryStateRef.current = {
      data: undefined,
      isLoading: true,
    };

    render(<AscOverview />);

    expect(screen.getByTestId("loading")).toBeInTheDocument();
  });

  it.each([
    { addSpecialMaterialsAllowed: false, sectionVisible: false },
    { addSpecialMaterialsAllowed: true, sectionVisible: true },
  ])(
    "filters the special-material overview tab when not allowed: $addSpecialMaterialsAllowed",
    ({ addSpecialMaterialsAllowed, sectionVisible }) => {
      const uiConfiguration = createUiConfig();
      uiConfiguration.forms[0].sections.push({
        name: "specialMaterialsConfiguration",
        isDisabled: true,
        areas: [{ fields: [] }],
      });
      useResourceUIConfigurationMock.mockReturnValue({
        uiConfiguration,
        countryCode: "TR",
        isLoading: false,
        isError: false,
      });
      countryConfigRef.current.diagnosticsConfiguration.addSpecialMaterialsAllowed =
        addSpecialMaterialsAllowed;

      render(<AscOverview />);

      const form = formToInitializeRef.current as { sections: { name: string }[] };
      expect(
        form.sections.some((section) => section.name === "specialMaterialsConfiguration"),
      ).toBe(sectionVisible);
    },
  );

  it("refetches ASC data on mount", () => {
    queryStateRef.current = {
      data: undefined,
      isLoading: true,
    };

    render(<AscOverview />);

    expect(useQueryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ["ASC", "ASC-1"],
        refetchOnMount: "always",
      }),
    );
  });

  it("resolves UI configuration using the ASC's default country", () => {
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Bosch ASC",
        isActive: true,
        defaultCountry: "ZA",
        address: {},
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    expect(useResourceUIConfigurationMock).toHaveBeenCalledWith("ZA");
  });

  it("renders the section from the resolved UI configuration", () => {
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Bosch ASC",
        isActive: true,
        address: {},
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    expect(screen.getByTestId("section-generalInfo")).toBeInTheDocument();
  });

  it("renders without crashing when laborCostMethod is missing", () => {
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Legacy ASC",
        isActive: true,
        address: {},
      },
    };

    render(<AscOverview />);

    expect(screen.getByTestId("overview-header")).toBeInTheDocument();
    expect(screen.getByTestId("section-generalInfo")).toBeInTheDocument();
  });

  it("renders no section when ASCOverview form is missing from configuration", () => {
    useResourceUIConfigurationMock.mockReturnValue({
      uiConfiguration: { forms: [] },
      countryCode: "TR",
      isLoading: false,
      isError: false,
    });
    formInitStateRef.current = {
      ...formInitStateRef.current,
      sections: [],
      tabs: [],
    };
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Bosch ASC",
        isActive: true,
        address: {},
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    expect(screen.queryByTestId("section-generalInfo")).not.toBeInTheDocument();
    expect(screen.getByTestId("overview-header")).toBeInTheDocument();
  });

  it("maps ASC response into form initial values", async () => {
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Bosch ASC",
        email: "asc@bosch.com",
        phoneNumber: "555-01",
        gst: "GST-101",
        companyVATNumber: "VAT-202",
        isActive: true,
        address: {
          street: "Main Street",
          city: "Istanbul",
          stateProvinceRegion: "TR-34",
          postalCode: "34000",
          countryCode: "TR",
          houseNumber: "5",
        },
        logo: { logoId: "logo-1", name: "logo.png", type: "image/png" },
        bankAccount: { bankName: "Bank", accountNumber: "ACC-11" },
        reimbursementConfig: [
          {
            category: "CAT1",
            reimbursementMethods: { REPAIR: "FIXED", EXCHANGE: "DYNAMIC" },
          },
        ],
        reimbursementCreateOn: "5",
        reimbursementPeriodType: "WEEKLY",
        isSpecialMaterialsAllowed: false,
        freightCostDetails: {
          isAllowed: true,
          limits: [
            {
              types: ["WARRANTY", "COMMERCIAL_GOODWILL"],
              l1: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l2: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l3: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
            },
            {
              types: ["CHARGEABLE"],
              l1: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l2: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l3: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
            },
          ],
        },
        packagingCostDetails: {
          isAllowed: true,
          limits: [
            {
              types: ["WARRANTY", "COMMERCIAL_GOODWILL"],
              l1: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l2: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l3: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
            },
            {
              types: ["CHARGEABLE"],
              l1: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l2: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
              l3: {
                lowestLimit: 0,
                highestLimit: 4000,
                defaultValue: 0,
                limitType: "CAPPED_AMOUNT",
              },
            },
          ],
        },
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    await waitFor(() => {
      expect(setInitialFormValuesMock).toHaveBeenCalled();
    });

    const updater = setInitialFormValuesMock.mock.calls[0][0] as (
      prev: Record<string, unknown>,
    ) => Record<string, unknown>;

    const updated = updater({ foo: "bar" });

    expect(updated).toMatchObject({
      foo: "bar",
      name: "Bosch ASC",
      email: "asc@bosch.com",
      streetName: "Main Street",
      city: "Istanbul",
      state: "TR-34",
      logo: [{ name: "logo.png", type: "image/png", attachmentId: "logo-1" }],
      reimbursementPeriodType: "WEEKLY",
      reimbursementCreateOn: "5",
      toggleSpecialMaterials: false,
      typeOfCostFreightLevel1: "MAXIMUM_COST",
      typeOfCostFreightLevel2: "MAXIMUM_COST",
      typeOfCostFreightLevel3: "MAXIMUM_COST",
      freightCostType_maximumCostMaximumLevel1: 4000,
      freightCostType_defaultCostMaximumLevel1: 0,
      freightCostType_maximumCostMaximumLevel2: 4000,
      freightCostType_defaultCostMaximumLevel2: 0,
      freightCostType_maximumCostMaximumLevel3: 4000,
      freightCostType_defaultCostMaximumLevel3: 0,
      typeOfCostPackagingLevel1: "MAXIMUM_COST",
      typeOfCostPackagingLevel2: "MAXIMUM_COST",
      typeOfCostPackagingLevel3: "MAXIMUM_COST",
      packagingCostType_maximumCostMaximumLevel1: 4000,
      packagingCostType_defaultCostMaximumLevel1: 0,
      packagingCostType_maximumCostMaximumLevel2: 4000,
      packagingCostType_defaultCostMaximumLevel2: 0,
      packagingCostType_maximumCostMaximumLevel3: 4000,
      packagingCostType_defaultCostMaximumLevel3: 0,
    });
  });

  it("deactivates ASC and refreshes ASC query", async () => {
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Bosch ASC",
        isActive: true,
        createdOn: "2026-01-01",
        address: {},
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    fireEvent.click(screen.getByTestId("deactivate-asc"));

    await waitFor(() => {
      expect(putMock).toHaveBeenCalledWith("/v1/service-centers/ASC-1");
      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["ASC", "ASC-1"] });
    });
    await waitFor(() => expect(analyticsMock.trackAscDeactivated).toHaveBeenCalledTimes(1));
  });

  it("saves current tab values through mutation payload", async () => {
    formValuesRef.current = {
      ...formValuesRef.current,
      toggleSpecialMaterials: true,
      toggleFreightCost: false,
      typeOfCostFreightLevel1: "MAXIMUM_COST",
      freightCostType_maximumCostMaximumLevel1: "250",
      freightCostType_defaultCostMaximumLevel1: "125",
      togglePackagingCost: true,
      typeOfCostPackagingLevel1: "FIXED_COST",
      packagingCostType_defaultCostFixedLevel1: "75",
    };
    queryStateRef.current = {
      isLoading: false,
      data: {
        ascId: "ASC-1",
        name: "Current ASC",
        isActive: true,
        currency: "TRY",
        currencySymbol: "₺",
        reimbursementConfig: [
          {
            category: "CAT1",
            reimbursementMethods: { REPAIR: "FIXED", EXCHANGE: "DYNAMIC" },
          },
        ],
        reimbursementCreateOn: "7",
        reimbursementPeriodType: "WEEKLY",
        address: {},
        freightCostDetails: {
          isAllowed: true,
          limits: [{ types: ["WARRANTY"] }],
        },
        packagingCostDetails: {
          isAllowed: false,
          limits: [
            { types: ["WARRANTY"], l1: null, l2: null, l3: null },
            {
              types: ["CHARGEABLE"],
              l1: {
                lowestLimit: 20,
                highestLimit: 20,
                defaultValue: 20,
                limitType: "FIXED_AMOUNT",
              },
              l2: null,
              l3: null,
            },
          ],
        },
        laborCostMethod: MINIMAL_LABOR_COST_METHOD,
      },
    };

    render(<AscOverview />);

    fireEvent.click(screen.getByTestId("trigger-save"));

    await waitFor(() => {
      expect(actionWithValidationRunnerMock).toHaveBeenCalled();
      expect(mutateMock).toHaveBeenCalled();
    });

    const payload = mutateMock.mock.calls[0][0] as { serviceCenter: Record<string, unknown> };

    expect(payload.serviceCenter).toMatchObject({
      ascId: "ASC-1",
      reimbursementType: "DIRECT_SHIPMENT",
      isSpecialMaterialsAllowed: true,
      name: "Updated ASC",
      email: "asc@bosch.com",
      phoneNumber: "555-01",
      address: {
        street: "Street 1",
        houseNumber: "11",
        city: "Istanbul",
        stateProvinceRegion: "TR-34",
        postalCode: "34000",
        countryCode: "TR",
      },
      reimbursementCreateOn: "1",
      freightCostDetails: {
        isAllowed: false,
        limits: [
          {
            types: ["WARRANTY"],
            l1: {
              lowestLimit: 0,
              highestLimit: 250,
              defaultValue: 125,
              limitType: "CAPPED_AMOUNT",
            },
          },
        ],
      },
      packagingCostDetails: {
        isAllowed: true,
        limits: [
          {
            types: ["WARRANTY"],
            l1: {
              lowestLimit: 75,
              highestLimit: 75,
              defaultValue: 75,
              limitType: "FIXED_AMOUNT",
            },
          },
          {
            types: ["CHARGEABLE"],
            l1: {
              lowestLimit: 20,
              highestLimit: 20,
              defaultValue: 20,
              limitType: "FIXED_AMOUNT",
            },
            l2: null,
            l3: null,
          },
        ],
      },
    });

    expect(payload.serviceCenter).not.toHaveProperty("state");
    expect(payload.serviceCenter).not.toHaveProperty("streetName");
    expect(payload.serviceCenter).not.toHaveProperty("city");
  });

  describe("when save validation fails", () => {
    const ADDRESS_TABS = [
      {
        name: "generalInfo",
        label: "generalInfoLabel",
        position: 0,
        isDisabled: true,
        areas: [{ fields: [{ name: "name" }, { name: "streetName" }] }],
      },
      {
        name: "freightAndPackagingConfiguration",
        label: "freightAndPackagingLabel",
        position: 1,
        areas: [{ fields: [{ name: "toggleFreightCost" }] }],
      },
    ];

    const failValidationWith = (errorFieldNames: string[]) => {
      useActionWithValidationMock.mockReturnValue(
        (
          actionName: string,
          formValues: Record<string, unknown>,
          helpers: Record<string, unknown>,
          _onSuccess: () => void,
          onValidationFailed?: (fieldNames: string[]) => void,
        ) => {
          actionWithValidationRunnerMock(actionName, formValues, helpers);
          onValidationFailed?.(errorFieldNames);
        },
      );
    };

    beforeEach(() => {
      formInitStateRef.current = {
        ...formInitStateRef.current,
        sections: ADDRESS_TABS,
        tabs: ADDRESS_TABS,
      };
      useLocationMock.mockReturnValue({ hash: "#freightAndPackagingConfiguration" });
      queryStateRef.current = {
        isLoading: false,
        data: {
          ascId: "ASC-1",
          name: "Current ASC",
          isActive: true,
          address: {},
          laborCostMethod: MINIMAL_LABOR_COST_METHOD,
        },
      };
    });

    it("opens the first tab with errors for editing and shows a general error", async () => {
      failValidationWith(["streetName"]);
      render(<AscOverview />);
      expect(screen.getByTestId("section-freightAndPackagingConfiguration")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("trigger-save"));

      expect(await screen.findByTestId("section-generalInfo")).toBeInTheDocument();
      expect(
        screen.queryByTestId("section-freightAndPackagingConfiguration"),
      ).not.toBeInTheDocument();
      expect(toggleSectionFieldsDisabledMock).toHaveBeenCalled();
      expect(setMessagesMock).toHaveBeenCalledWith([
        { type: "error", text: "ascSaveMissingDataOnTab" },
      ]);
      expect(mutateMock).not.toHaveBeenCalled();
    });

    it("shows a general error and stays on the tab when no tab holds the errors", async () => {
      failValidationWith(["unknownField"]);
      render(<AscOverview />);

      fireEvent.click(screen.getByTestId("trigger-save"));

      await waitFor(() =>
        expect(setMessagesMock).toHaveBeenCalledWith([
          { type: "error", text: "ascSaveMissingData" },
        ]),
      );
      expect(screen.getByTestId("section-freightAndPackagingConfiguration")).toBeInTheDocument();
      expect(toggleSectionFieldsDisabledMock).not.toHaveBeenCalled();
      expect(mutateMock).not.toHaveBeenCalled();
    });
  });
});
