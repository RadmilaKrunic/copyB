import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { useContext } from "react";
import { useFormikContext } from "formik";
import ClaimOverview from "./ClaimOverview";
import { ClaimContext } from "./ClaimContext";
import { GenericFormContext } from "components/generics/Form/GenericForm.context";
import { DiagnosticsContext } from "modules/JobManagement/JobOverview/DiagnosticsContext";
import { MessagesContext } from "contexts/messagescontext";

interface FormField {
  name: string;
  subtype: string;
}

interface FormArea {
  fields: FormField[];
}

interface FormTab {
  areas: FormArea[];
}

// ---------------------------------------------------------------------------
// Shared, mutable test state. Everything the mocked collaborators return is
// driven from here so individual tests can shape the claim, tabs and manager.
// ---------------------------------------------------------------------------
const h = vi.hoisted(() => {
  // Declares a property's wider type without a type assertion.
  const typed = <T,>(value: T): T => value;
  return {
    userCountry: "PL",
    claimInCache: typed<Record<string, unknown> | undefined>({ jobId: "J-1" }),
    mutationOptions: typed<
      { onSuccess?: () => void; onError?: (error: unknown) => void } | undefined
    >(undefined),
    postMessageMutate: vi.fn(),
    updatePrices: vi.fn(),
    updatePricesOptions: undefined as any,
    updatePricesPending: false,
    recalculatePrices: vi.fn(),
    recalculatePricesOptions: undefined as any,
    setQueryData: vi.fn(),
    scrollToFirstError: vi.fn(),
    refetchQueries: vi.fn(),
    uiConfig: { isLoading: false, isError: false },
    uiConfigCountry: typed<string | undefined>(undefined),
    requestApproval: vi.fn(),
    invalidateQueries: vi.fn(),
    trackNoteAdded: vi.fn(),
    trackActionFailed: vi.fn(),
    trackClaimPricesUpdated: vi.fn(),
    trackClaimApprovalRequested: vi.fn(),
    scrollToTop: vi.fn(),
    setMessages: vi.fn(),
    useClaimById: vi.fn(),
    useClaimMaterialsManager: vi.fn(),
    useDiagnosticsManager: vi.fn(),
    hasWarrantyOrProServiceItems: vi.fn(),
    setInitialFormValues: vi.fn(),
    setAllFields: vi.fn(),
    setTabs: vi.fn(),
    setEditingSections: vi.fn(),
    editingSections: new Set<string>(),
    handleActionWithValidation: vi.fn(),
    actionValidationParams: typed<{
      validateByAction: (action: string, values: Record<string, unknown>) => unknown;
    } | null>(null),
    validateByAction: vi.fn(),
    areAllActionsDisabled: vi.fn(),
    setSectionDisabledState: vi.fn(),
    convertAPIDataToFormValues: vi.fn(),
    claimDecisionPermissions: { canChangeClaimDecision: true },
    formInit: {
      initialFormValues: typed<Record<string, unknown>>({}),
      allFields: [] as any[],
      tabs: [] as any[],
    },
    mgr: {} as Record<string, any>,
    captured: {
      generic: undefined as any,
      claim: undefined as any,
      diag: undefined as any,
      formik: undefined as any,
      sections: [] as any[],
      onTabSelect: typed<((e: unknown, data: { value: string }) => void) | undefined>(undefined),
      tabsSelectedValue: typed<string | undefined>(undefined),
    },
  };
});

vi.mock("@/analytics", () => ({
  useAnalytics: () => ({
    trackNoteAdded: h.trackNoteAdded,
    trackActionFailed: h.trackActionFailed,
    trackClaimPricesUpdated: h.trackClaimPricesUpdated,
    trackClaimApprovalRequested: h.trackClaimApprovalRequested,
  }),
  toClaimStatus: (status: string) => status,
  toJobType: (jobType: string) => jobType,
  toFailureReason: () => "system_problem",
  FailureReason: { SYSTEM_PROBLEM: "system_problem" },
  NoteContext: { CLAIM: "CLAIM" },
  AnalyticsEventName: {
    NOTE_ADDED: "note_added",
    CLAIM_PRICES_UPDATED: "claim_prices_updated",
    CLAIM_APPROVAL_REQUESTED: "claim_approval_requested",
  },
}));

vi.mock("utils/scrollToError", () => ({
  scrollToTop: h.scrollToTop,
  scrollToFirstError: h.scrollToFirstError,
}));

vi.mock("@bosch/react-frok", () => ({
  TabNavigation: ({
    children,
    onTabSelect,
    selectedValue,
  }: {
    children: React.ReactNode;
    onTabSelect: (e: unknown, data: { value: string }) => void;
    selectedValue?: string;
  }) => {
    h.captured.onTabSelect = onTabSelect;
    h.captured.tabsSelectedValue = selectedValue;
    return <div data-testid="tab-navigation">{children}</div>;
  },
  Tab: ({ children, value }: { children: React.ReactNode; value: string }) => (
    <span data-testid={`tab-${value}`}>{children}</span>
  ),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return { ...actual, useParams: () => ({ claimId: "C-1" }) };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, string>) =>
      key === "errorDiagnosticCannotHaveDuplicateItem"
        ? `Duplicate material: ${options?.position} ${options?.partNumber} (${options?.jobType}).`
        : key,
  }),
}));

const ACTION_NAMES = [
  "onSaveNewNote",
  "onCancelNewNote",
  "onRevise",
  "onReject",
  "onApprove",
  "onEditClaim",
  "onAddRow",
  "onAddSpecialMaterials",
  "onProductDetails",
  "onValidate",
  "onRequestApproval",
  "unmappedAction",
];

const uiConfiguration = () => ({
  forms: [
    {
      name: "ClaimOverview",
      actions: [...ACTION_NAMES.map((name) => ({ name, onAction: name })), { name: "noOnAction" }],
      sections: [],
    },
  ],
});

const queryClientMock = {
  getQueryData: vi.fn((key: unknown) => {
    if (Array.isArray(key) && key[0] === "user") {
      return { countryCode: h.userCountry, permissions: [], roles: [] };
    }
    if (Array.isArray(key) && key[0] === "claim") {
      return h.claimInCache;
    }
    return undefined;
  }),
  invalidateQueries: h.invalidateQueries,
  refetchQueries: h.refetchQueries,
  setQueryData: h.setQueryData,
};

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => queryClientMock,
  useMutation: (options: { onSuccess?: () => void; onError?: (error: unknown) => void }) => {
    h.mutationOptions = options;
    return { mutate: h.postMessageMutate, mutateAsync: vi.fn(), isPending: false };
  },
}));

vi.mock("hooks/useUIConfiguration", () => ({
  useResourceUIConfiguration: (countryCode?: string | null) => {
    h.uiConfigCountry = countryCode ?? undefined;
    const unavailable = h.uiConfig.isLoading || h.uiConfig.isError;
    return {
      uiConfiguration: unavailable ? undefined : uiConfiguration(),
      countryCode: countryCode ?? undefined,
      isLoading: h.uiConfig.isLoading,
      isError: h.uiConfig.isError,
    };
  },
}));

vi.mock("hooks/useBreadcrumbs", () => ({ useBreadcrumbs: vi.fn() }));
vi.mock("hooks/useFormInitialization", () => ({
  useFormInitialization: () => ({
    initialFormValues: h.formInit.initialFormValues,
    setInitialFormValues: h.setInitialFormValues,
    allFields: h.formInit.allFields,
    setAllFields: h.setAllFields,
    mandatoryFields: null,
    tabs: h.formInit.tabs,
    setTabs: h.setTabs,
  }),
}));
vi.mock("hooks/useActionWithValidation", () => ({
  useActionWithValidation: (params: unknown) => {
    h.actionValidationParams = params as typeof h.actionValidationParams;
    return h.handleActionWithValidation;
  },
}));
vi.mock("hooks/useSectionEditing", () => ({
  useSectionEditing: () => ({
    editingSections: h.editingSections,
    setEditingSections: h.setEditingSections,
  }),
}));
vi.mock("hooks/useClaimDecisionPermissions", () => ({
  useClaimDecisionPermissions: () => h.claimDecisionPermissions,
}));
vi.mock("hooks/useDiagnosticsManager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("hooks/useDiagnosticsManager")>()),
  useDiagnosticsManager: (args: unknown) => h.useDiagnosticsManager(args),
  hasWarrantyOrProServiceItems: (...args: unknown[]) => h.hasWarrantyOrProServiceItems(...args),
}));
vi.mock("hooks/useClaimMaterialsManager", () => ({
  useClaimMaterialsManager: (args: unknown) => h.useClaimMaterialsManager(args),
}));
vi.mock("components/generics/Form/useFormValidation", () => ({
  useFormValidation: () => ({
    validate: vi.fn(),
    validateByAction: (...args: unknown[]) => h.validateByAction(...args),
    startValidation: vi.fn(),
    stopValidation: vi.fn(),
    setCurrentAction: vi.fn(),
  }),
}));
vi.mock("components/generics/utils", () => ({
  convertAPIDataToFormValues: (...args: unknown[]) => h.convertAPIDataToFormValues(...args),
  setSectionDisabledState: (...args: unknown[]) => h.setSectionDisabledState(...args),
  syncMaterialsWithForm: <T,>(materials: T[]) => materials,
}));
vi.mock("components/generics/Action/actionDependency", () => ({
  areAllActionsDisabled: (...args: unknown[]) => h.areAllActionsDisabled(...args),
}));

vi.mock("components/generics/Section/GenericSection", () => ({
  default: function MockGenericSection(props: {
    section: { name: string; isDisabled?: boolean };
    onEdit?: () => void;
    currentMode?: string;
    currentStatus?: string;
  }) {
    h.captured.generic = useContext(GenericFormContext);
    h.captured.claim = useContext(ClaimContext);
    h.captured.diag = useContext(DiagnosticsContext);
    h.captured.formik = useFormikContext();
    h.captured.sections.push(props);
    return (
      <div
        data-testid="generic-section"
        data-name={props.section.name}
        data-mode={props.currentMode}
      >
        {props.onEdit && (
          <button type="button" onClick={props.onEdit}>
            edit-section
          </button>
        )}
      </div>
    );
  },
}));
vi.mock("components/generics/Action/GenericAction", () => ({
  default: ({
    actions,
    onActionClick,
    isGloballyDisabled,
  }: {
    actions: Array<{ name?: string; onAction?: string }>;
    onActionClick: (action: string | undefined) => void;
    isGloballyDisabled?: boolean;
  }) => (
    <div data-testid="generic-action" data-globally-disabled={String(Boolean(isGloballyDisabled))}>
      {actions.map((action) => (
        <button key={action.name} type="button" onClick={() => onActionClick(action.onAction)}>
          {action.name}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("./ClaimOverviewHeader/ClaimOverviewHeader", () => ({
  default: () => <div>claim-overview-header</div>,
}));
vi.mock("./ClaimNoteModal/ClaimNoteModal", () => ({
  default: ({ action, isOpen, jobId }: { action: string; isOpen: boolean; jobId?: string }) => (
    <div data-testid="claim-note-modal" data-action={action} data-open={String(isOpen)}>
      {jobId}
    </div>
  ),
}));
vi.mock("components/ui/PurchaseDateModal/PurchaseDateModal", () => ({
  default: ({
    jobId,
    manufacturedDate,
    onClose,
    onSaved,
  }: {
    jobId: string;
    manufacturedDate?: string;
    onClose: () => void;
    onSaved: () => void;
  }) => (
    <div data-testid="purchase-date-modal" data-job-id={jobId} data-manufactured={manufacturedDate}>
      <button type="button" onClick={onClose}>
        cancel-date
      </button>
      <button
        type="button"
        onClick={() => {
          onSaved();
          onClose();
        }}
      >
        save-date
      </button>
    </div>
  ),
}));
vi.mock(
  "modules/JobManagement/JobOverview/AddSpecialMaterialModal/AddSpecialMaterialModal",
  () => ({
    default: ({
      isOpen,
      existingPartNumbers,
      onAddMaterials,
    }: {
      isOpen: boolean;
      existingPartNumbers: Set<string>;
      onAddMaterials: (items: unknown[]) => void;
    }) => (
      <div
        data-testid="special-material-modal"
        data-open={String(isOpen)}
        data-existing={[...existingPartNumbers].join(",")}
      >
        <button
          type="button"
          onClick={() =>
            onAddMaterials([
              {
                id: "SM-ID-1",
                partNumber: "SM-1",
                partName: "Grease",
                possibleJobTypes: ["WARRANTY"],
                unitOfMeasurement: null,
                unitPrice: { l1: 5, l2: 10, l3: 15 },
                hsnCode: "1",
              },
            ])
          }
        >
          confirm-special-materials
        </button>
      </div>
    ),
  }),
);
vi.mock("modules/JobManagement/JobOverview/ExplosionDiagram/ExplosionDrawingModal", () => ({
  default: ({
    onSubmitParts,
    setIsOpen,
  }: {
    onSubmitParts: (items: unknown[]) => void;
    setIsOpen: (open: boolean) => void;
  }) => (
    <div data-testid="explosion-drawing-modal">
      <button
        type="button"
        onClick={() =>
          onSubmitParts([
            { partNumber: "EX-1", partName: "Part one", quantity: 2 },
            { partNumber: "", partName: "No number", quantity: 1 },
          ])
        }
      >
        submit-explosion-parts
      </button>
      <button type="button" onClick={() => setIsOpen(false)}>
        close-explosion
      </button>
    </div>
  ),
}));
vi.mock("../../../components/ui/ActivityIndicatorWithDelay/ActivityIndicatorWithDelay", () => ({
  default: () => <div>loading-indicator</div>,
}));

vi.mock("api/services/claims/hooks", () => ({
  useClaimById: (...args: unknown[]) => h.useClaimById(...args),
  useUpdateClaimPrices: (options?: unknown) => {
    h.updatePricesOptions = options;
    return {
      mutate: h.updatePrices,
      mutateAsync: h.updatePrices,
      isPending: h.updatePricesPending,
    };
  },
  useRecalculateClaimPrices: (options?: unknown) => {
    h.recalculatePricesOptions = options;
    return { mutate: h.recalculatePrices, mutateAsync: h.recalculatePrices, isPending: false };
  },
  useClaimRequestApproval: () => ({
    mutate: h.requestApproval,
    mutateAsync: h.requestApproval,
    isPending: false,
  }),
}));

vi.mock("api/services/jobs/action", async () => {
  const actual = await vi.importActual<object>("api/services/jobs/action");
  return { ...actual, postMessage: vi.fn() };
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const SPARE_PART_SUBTYPES = [
  "diagnosticPosition",
  "diagnosticPartNumber",
  "diagnosticDescription",
  "diagnosticType",
  "diagnosticQuantity",
  "diagnosticOrder",
  "diagnosticUnitPrice",
  "diagnosticSuggestedNetPrice",
  "diagnosticNetAmount",
  "diagnosticTax",
  "diagnosticTaxAmount",
  "diagnosticGrossAmount",
  "diagnosticTotalAmount",
];

const makeSparePartArea = (prefix: string, name = `claimSpareParts_${prefix}`) => ({
  name,
  label: name,
  position: 1,
  isMultiple: true,
  dependFieldCondition: "",
  dependentFields: [],
  actions: null,
  isSubArea: false,
  fields: SPARE_PART_SUBTYPES.map((subtype) => ({ name: `${prefix}_${subtype}`, subtype })),
});

const makeSimpleArea = (
  name: string,
  actions: unknown[] | null = null,
  isFieldDisabled?: boolean,
) => ({
  name,
  label: name,
  position: 1,
  dependFieldCondition: "",
  dependentFields: [],
  actions,
  isSubArea: false,
  fields: [{ name: `${name}_field`, subtype: "text", isDisabled: isFieldDisabled }],
});

const makeTab = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  label: name,
  position: 1,
  isHidden: false,
  dependFieldCondition: "",
  areas: [],
  actions: null,
  isSubSection: false,
  isAccordion: false,
  isTab: true,
  ...overrides,
});

const makeClaim = (overrides: Record<string, unknown> = {}) => ({
  id: "C-1",
  jobId: "J-1",
  ascId: "ASC-1",
  customerId: "CUS-1",
  ascName: "ASC name",
  diagnosticId: "D-1",
  countryCode: "PL",
  actionType: "REPAIR",
  jobType: "WARRANTY",
  typeOfUsage: "HOME",
  faultCode: "F-1",
  faultCodeDescription: "fault",
  faultCodeLabourQuantity: 1,
  exchangeReason: "",
  claimStatus: "OPEN",
  claimNotes: [],
  customer: { name: "John" },
  job: { id: "J-1" },
  materials: [
    {
      position: "ORIG-POS",
      partNumber: "ORIG-PN",
      description: "orig",
      jobType: "WARRANTY",
      quantity: 1,
      order: 1,
      price: { tax: 19, discount: 5 },
    },
  ],
  archivedMaterials: [],
  claimPriceSummary: { netAmount: 150 },
  jobDiagnostic: { id: "DIAG-1" },
  ...overrides,
});

const makeManager = (overrides: Record<string, any> = {}) => ({
  materials: [],
  setMaterials: vi.fn(),
  archivedMaterials: [],
  positionDropdownOptions: [],
  allowedPositions: [],
  automaticRows: [],
  addSpecialMaterialsAllowed: false,
  markAllValidated: vi.fn(),
  markRowDirty: vi.fn(),
  discountBase: "NET_PRICE",
  onAddRow: vi.fn(),
  onDeleteRow: vi.fn(),
  onDeleteArchivedRow: vi.fn(),
  onRestoreRow: vi.fn(),
  onAddMaterials: vi.fn(),
  getExistingPartNumbers: vi.fn(() => new Set<string>()),
  forceRebuildRef: { current: false },
  hasSyncedRef: { current: false },
  rowsChangedVersion: 0,
  ...overrides,
});

const claimsTab = () =>
  makeTab("claims", {
    label: "claimDetails",
    areas: [
      makeSparePartArea("a0"),
      makeSparePartArea("a1"),
      makeSparePartArea("arch", "claimSpareParts_claimArchivedSpareParts_0"),
      // Disabled in the UI config, like the real claim data and summary fields.
      makeSimpleArea("claimData", null, true),
      makeSimpleArea("claimDiagnosticsSummary", null, true),
      makeSimpleArea("otherArea"),
    ],
  });

const setClaim = (data: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}) =>
  h.useClaimById.mockReturnValue({ data, isLoading: false, error: null, ...extra });

const renderClaim = () =>
  render(
    <MessagesContext.Provider value={{ messages: [], setMessages: h.setMessages }}>
      <ClaimOverview />
    </MessagesContext.Provider>,
  );

const clickAction = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

const selectTab = (value: string) => act(() => h.captured.onTabSelect?.({}, { value }));

const messagesFromSetMessages = () =>
  h.setMessages.mock.calls.reduce(
    (acc: any[], [update]: any[]) => (typeof update === "function" ? update(acc) : update),
    [],
  );

const lastSection = () => h.captured.sections.at(-1);

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.location.hash = "";
  h.userCountry = "PL";
  h.claimInCache = { jobId: "J-1" };
  h.mutationOptions = undefined;
  h.editingSections = new Set<string>();
  h.formInit.initialFormValues = {};
  h.formInit.allFields = [];
  h.formInit.tabs = [claimsTab(), makeTab("notes"), makeTab("diagnosticData")];
  h.mgr = makeManager();
  h.captured.generic = undefined;
  h.captured.claim = undefined;
  h.captured.diag = undefined;
  h.captured.sections = [];
  h.captured.onTabSelect = undefined;
  h.captured.tabsSelectedValue = undefined;
  h.claimDecisionPermissions = { canChangeClaimDecision: true };
  h.useClaimMaterialsManager.mockImplementation(() => h.mgr);
  h.handleActionWithValidation.mockImplementation(
    async (_a: string, _b: unknown, _c: unknown, onValid: () => unknown) => onValid(),
  );
  h.updatePrices.mockResolvedValue(undefined);
  h.validateByAction.mockReturnValue({});
  h.updatePricesOptions = undefined;
  h.updatePricesPending = false;
  h.refetchQueries.mockResolvedValue(undefined);
  h.uiConfig = { isLoading: false, isError: false };
  h.uiConfigCountry = undefined;
  h.requestApproval.mockResolvedValue(undefined);
  h.hasWarrantyOrProServiceItems.mockReturnValue(false);
  h.areAllActionsDisabled.mockReturnValue(false);
  h.setSectionDisabledState.mockImplementation((section: any, disabled?: boolean) => ({
    ...section,
    isDisabled: disabled,
  }));
  h.convertAPIDataToFormValues.mockImplementation(() => ({
    faultCode: "F-1",
    claimFaultCode: "CF-1",
    header: "H",
    claims_claimSpareParts_0_x: 1,
    diagnosticData_diagnosticsSpareParts_0_x: 2,
  }));
  setClaim(makeClaim());
});

afterEach(() => {
  globalThis.location.hash = "";
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe("ClaimOverview basics", () => {
  it("renders loading state", () => {
    setClaim(undefined, { isLoading: true });

    renderClaim();

    expect(screen.getByText("loading-indicator")).toBeInTheDocument();
  });

  it("renders error state", () => {
    setClaim(undefined, { error: new Error("failed claim") });

    renderClaim();

    expect(screen.getByText(/error/i)).toBeInTheDocument();
    expect(screen.getByText(/failed claim/i)).toBeInTheDocument();
  });

  it("renders no claim found state", () => {
    setClaim(undefined);

    renderClaim();

    expect(screen.getByText("noClaimFound")).toBeInTheDocument();
  });

  it("shows the loading indicator while the UI configuration loads", () => {
    h.uiConfig.isLoading = true;

    renderClaim();

    expect(screen.getByText("loading-indicator")).toBeInTheDocument();
  });

  it("renders an error when the UI configuration cannot be resolved", () => {
    h.uiConfig.isError = true;

    renderClaim();

    expect(screen.getByText("error")).toBeInTheDocument();
    expect(screen.queryByText("claim-overview-header")).not.toBeInTheDocument();
  });

  it("loads the claim fresh on every open instead of reusing an earlier visit's cache", () => {
    renderClaim();

    expect(h.useClaimById).toHaveBeenCalledWith("C-1", { gcTime: 0 });
  });

  it("resolves the UI configuration with the country of the claim", () => {
    setClaim(makeClaim({ countryCode: "TR" }));

    renderClaim();

    expect(h.uiConfigCountry).toBe("TR");
  });

  it("renders main layout when claim data exists", () => {
    renderClaim();

    expect(screen.getByText("claim-overview-header")).toBeInTheDocument();
    expect(screen.getByTestId("generic-action")).toBeInTheDocument();
  });

  it("triggers onAddRow action callback", () => {
    renderClaim();

    clickAction("onAddRow");

    expect(h.mgr.onAddRow).toHaveBeenCalledTimes(1);
  });

  it("executes validate and request-approval actions", async () => {
    renderClaim();

    ACTION_NAMES.forEach((name) => clickAction(name));

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
  });
});

describe("ClaimOverview post message mutation", () => {
  it("invalidates messages and tracks the note on success", () => {
    renderClaim();

    act(() => h.mutationOptions?.onSuccess?.());

    expect(h.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["messages", "J-1"] });
    expect(h.trackNoteAdded).toHaveBeenCalledWith({ noteContext: "CLAIM", claimStatus: "OPEN" });
  });

  it("does not invalidate messages when the cached claim has no job id", () => {
    h.claimInCache = undefined;
    renderClaim();

    act(() => h.mutationOptions?.onSuccess?.());

    expect(h.invalidateQueries).not.toHaveBeenCalled();
    expect(h.trackNoteAdded).toHaveBeenCalled();
  });

  it("logs the error when posting fails", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    renderClaim();
    const error = new Error("nope");

    act(() => h.mutationOptions?.onError?.(error));

    expect(errorSpy).toHaveBeenCalledWith("Failed to post message:", error);
    expect(h.trackActionFailed).toHaveBeenCalledWith(
      expect.objectContaining({ failedAction: "note_added", failureReason: "system_problem" }),
    );
    errorSpy.mockRestore();
  });
});

describe("ClaimOverview tabs", () => {
  it("renders a tab per visible entry and maps the claimDetails label", () => {
    renderClaim();

    expect(screen.getByTestId("tab-claims")).toHaveTextContent("claims");
    expect(screen.getByTestId("tab-notes")).toHaveTextContent("notes");
    expect(screen.getByTestId("tab-diagnosticData")).toHaveTextContent("diagnosticData");
    expect(screen.getByTestId("generic-section")).toHaveAttribute("data-name", "claims");
  });

  it("hides tabs that are hidden for the current claim status", () => {
    h.formInit.tabs = [claimsTab(), makeTab("notes", { hiddenForStatuses: ["OPEN"] })];

    renderClaim();

    expect(screen.queryByTestId("tab-notes")).not.toBeInTheDocument();
  });

  it("selects the tab from the URL hash when it is visible", () => {
    globalThis.location.hash = "#notes";

    renderClaim();

    expect(screen.getByTestId("generic-section")).toHaveAttribute("data-name", "notes");
  });

  it("falls back to the first tab when the hash matches no visible tab", () => {
    globalThis.location.hash = "#doesNotExist";

    renderClaim();

    expect(screen.getByTestId("generic-section")).toHaveAttribute("data-name", "claims");
  });

  it("switches the rendered section when another tab is selected", () => {
    renderClaim();

    selectTab("diagnosticData");

    expect(screen.getByTestId("generic-section")).toHaveAttribute("data-name", "diagnosticData");
  });

  it("renders nothing for a selected tab that does not exist", () => {
    renderClaim();

    selectTab("missing");

    expect(screen.queryByTestId("generic-section")).not.toBeInTheDocument();
  });
});

describe("ClaimOverview manager wiring", () => {
  it("passes claim materials, archived materials and read-only flag to the managers", () => {
    renderClaim();

    expect(h.useClaimMaterialsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({
        claimId: "C-1",
        claimMaterials: makeClaim().materials,
        claimArchivedMaterials: [],
        readOnly: true,
      }),
    );
    expect(h.useDiagnosticsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({ diagnosticData: { id: "DIAG-1" }, readOnly: true }),
    );
  });

  it("withholds claim data from the managers until tabs are ready", () => {
    h.formInit.tabs = [];

    renderClaim();

    expect(h.useClaimMaterialsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({ claimMaterials: undefined, claimArchivedMaterials: undefined }),
    );
    expect(h.useDiagnosticsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({ diagnosticData: undefined }),
    );
  });

  it("syncs action type and job type from form values into the manager", () => {
    h.formInit.initialFormValues = { actionType: "EXCHANGE", jobType: "SERVICE" };

    renderClaim();

    expect(h.useClaimMaterialsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({ currentActionType: "EXCHANGE", currentJobType: "SERVICE" }),
    );
  });

  it("switches the manager to editable after the edit claim action", () => {
    renderClaim();

    clickAction("onEditClaim");

    expect(h.useClaimMaterialsManager).toHaveBeenLastCalledWith(
      expect.objectContaining({ readOnly: false }),
    );
  });
});

describe("ClaimOverview notes", () => {
  const fillNote = (note: string) => {
    h.formInit.initialFormValues = { note };
  };

  it("posts a trimmed note, clears the field and leaves notes edit mode", async () => {
    fillNote("  hello  ");
    renderClaim();

    clickAction("onSaveNewNote");

    await waitFor(() =>
      expect(h.postMessageMutate).toHaveBeenCalledWith({
        jobId: "J-1",
        claimId: "C-1",
        messageId: null,
        messageType: "GENERAL_CLAIM",
        decision: null,
        message: "hello",
      }),
    );
    const updater = h.setEditingSections.mock.calls.at(-1)?.[0];
    expect(updater(new Set(["notes", "other"]))).toEqual(new Set(["other"]));
  });

  it("ignores blank notes", async () => {
    fillNote("   ");
    renderClaim();

    clickAction("onSaveNewNote");

    await waitFor(() => expect(h.handleActionWithValidation).toHaveBeenCalled());
    expect(h.postMessageMutate).not.toHaveBeenCalled();
    expect(h.setEditingSections).not.toHaveBeenCalled();
  });

  it("does not post when validation does not pass", async () => {
    fillNote("hello");
    h.handleActionWithValidation.mockImplementation(async () => undefined);
    renderClaim();

    clickAction("onSaveNewNote");

    await waitFor(() => expect(h.handleActionWithValidation).toHaveBeenCalled());
    expect(h.postMessageMutate).not.toHaveBeenCalled();
  });

  it("does not save a note when the claim has no job id", async () => {
    fillNote("hello");
    setClaim(makeClaim({ jobId: undefined }));
    renderClaim();

    clickAction("onSaveNewNote");

    await act(async () => {
      h.formInit.initialFormValues = { note: "hello" };
    });
    expect(h.handleActionWithValidation).not.toHaveBeenCalled();
    expect(h.postMessageMutate).not.toHaveBeenCalled();
  });

  it("cancels a new note by clearing it and leaving notes edit mode", () => {
    renderClaim();

    clickAction("onCancelNewNote");

    const updater = h.setEditingSections.mock.calls.at(-1)?.[0];
    expect(updater(new Set(["notes", "other"]))).toEqual(new Set(["other"]));
  });

  it("cancel callback works without helpers", () => {
    renderClaim();

    act(() => h.captured.generic.actionCallbacks.onCancelNewNote());

    expect(h.setEditingSections).toHaveBeenCalledTimes(1);
  });

  it("save callback exposed through the form context returns early without arguments", async () => {
    renderClaim();

    await act(async () => {
      await h.captured.generic.actionCallbacks.onSaveNewNote();
    });

    expect(h.handleActionWithValidation).not.toHaveBeenCalled();
  });
});

describe("ClaimOverview claim note modal", () => {
  it.each([
    ["onRevise", "Revise"],
    ["onReject", "Reject"],
    ["onApprove", "Approve"],
  ])("%s opens the note modal for %s", (actionName, modalAction) => {
    renderClaim();

    expect(screen.getByTestId("claim-note-modal")).toHaveAttribute("data-open", "false");
    clickAction(actionName);

    const modal = screen.getByTestId("claim-note-modal");
    expect(modal).toHaveAttribute("data-open", "true");
    expect(modal).toHaveAttribute("data-action", modalAction);
    expect(modal).toHaveTextContent("J-1");
  });
});

describe("ClaimOverview re-pricing after a row delete or restore", () => {
  const renderWithRowsChangedVersion = () => {
    const view = () => (
      <MessagesContext.Provider value={{ messages: [], setMessages: h.setMessages }}>
        <ClaimOverview />
      </MessagesContext.Provider>
    );
    const utils = render(view());
    const setVersion = (version: number) => {
      h.mgr = { ...h.mgr, rowsChangedVersion: version };
      utils.rerender(view());
    };
    return { setVersion };
  };

  it("recalculates with an empty changes list once per rowsChangedVersion bump", () => {
    h.formInit.initialFormValues = { claims_claimSpareParts_0_x: 1 };
    const { setVersion } = renderWithRowsChangedVersion();
    expect(h.recalculatePrices).not.toHaveBeenCalled();

    setVersion(1);

    expect(h.recalculatePrices).toHaveBeenCalledTimes(1);
    expect(h.recalculatePrices).toHaveBeenCalledWith({
      claimId: "C-1",
      payload: expect.objectContaining({ materials: expect.any(Array), changes: [] }),
    });
    expect(h.validateByAction).toHaveBeenCalledWith("validate", {
      claims_claimSpareParts_0_x: 1,
    });
    expect(h.updatePrices).not.toHaveBeenCalled();
    expect(h.handleActionWithValidation).not.toHaveBeenCalled();

    setVersion(1);
    expect(h.recalculatePrices).toHaveBeenCalledTimes(1);

    setVersion(2);
    expect(h.recalculatePrices).toHaveBeenCalledTimes(2);
  });

  it("skips the recalculation without showing errors when a row is invalid", () => {
    h.validateByAction.mockReturnValue({ a0_diagnosticQuantity: "required" });
    const { setVersion } = renderWithRowsChangedVersion();

    setVersion(1);

    expect(h.recalculatePrices).not.toHaveBeenCalled();
    expect(h.scrollToFirstError).not.toHaveBeenCalled();
  });

  it("ignores errors outside the spare-parts rows", () => {
    h.validateByAction.mockReturnValue({ claimData_field: "required" });
    const { setVersion } = renderWithRowsChangedVersion();

    setVersion(1);

    expect(h.recalculatePrices).toHaveBeenCalledTimes(1);
  });
});

describe("ClaimOverview onRecalculatePrices field action", () => {
  const ROW = "claims_claimSpareParts#0_";
  const rowArea = () => ({
    ...makeSparePartArea("row0", "claimSpareParts#0"),
    fields: [
      { name: `${ROW}quantity`, subtype: "diagnosticQuantity" },
      { name: `${ROW}position`, subtype: "diagnosticPosition" },
      { name: `${ROW}sparePartNumber`, subtype: "diagnosticPartNumber" },
      { name: `${ROW}type`, subtype: "diagnosticType" },
    ],
  });

  const setup = (sourceMaterial: Record<string, unknown> | undefined = { id: "SP_1_WARRANTY" }) => {
    const area = rowArea();
    h.formInit.tabs = [
      makeTab("claims", { label: "claimDetails", areas: [area] }),
      makeTab("notes"),
      makeTab("diagnosticData"),
    ];
    h.formInit.allFields = area.fields;
    h.mgr = makeManager({ materials: [{ sourceMaterial }] });
    renderClaim();
  };

  const recalc = (fieldName: string, value: unknown) =>
    act(() => h.captured.generic.actionCallbacks.onRecalculatePrices(fieldName, value));

  it("runs Validate with the job diagnostics validate action, on claim rows only", async () => {
    setup();

    clickAction("onValidate");

    await waitFor(() => expect(h.handleActionWithValidation).toHaveBeenCalled());
    expect(h.handleActionWithValidation.mock.calls.at(-1)?.[0]).toBe("validate");

    h.validateByAction.mockReturnValue({
      [`${ROW}type`]: "typeRequired",
      "diagnosticData_diagnosticsSpareParts#0_type": "typeRequired",
      note: "noteRequired",
    });
    const validateByAction = (action: string) =>
      h.actionValidationParams?.validateByAction(action, {});

    expect(validateByAction("validate")).toEqual({ [`${ROW}type`]: "typeRequired" });
    expect(validateByAction("onSaveNewNote")).toEqual(
      expect.objectContaining({ note: "noteRequired" }),
    );
  });

  it("posts the claim payload with the row change", () => {
    setup();

    recalc(`${ROW}quantity`, "10.00");

    expect(h.recalculatePrices).toHaveBeenCalledTimes(1);
    const arg = h.recalculatePrices.mock.calls[0][0];
    expect(arg.claimId).toBe("C-1");
    expect(arg.payload).toEqual(
      expect.objectContaining({ id: "C-1", jobId: "J-1", materials: expect.any(Array) }),
    );
    expect(arg.payload.changes).toEqual([
      { type: "quantity", lineId: "SP_1_WARRANTY", value: "10.00", scope: null },
    ]);
  });

  it("maps part number, type and position to the job change types", () => {
    setup();

    recalc(`${ROW}sparePartNumber`, "1611016003");
    recalc(`${ROW}type`, "CHARGEABLE");
    recalc(`${ROW}position`, "LA");

    const types = h.recalculatePrices.mock.calls.map((c: any[]) => c[0].payload.changes[0].type);
    expect(types).toEqual(["partNumber", "jobType", "position"]);
  });

  it("recalculates a zero value but skips empty values", () => {
    setup();

    recalc(`${ROW}quantity`, "");
    recalc(`${ROW}quantity`, null);
    expect(h.recalculatePrices).not.toHaveBeenCalled();

    recalc(`${ROW}quantity`, 0);
    expect(h.recalculatePrices).toHaveBeenCalledTimes(1);
  });

  it("treats a cleared row type as a change and shows its error without recalculating", async () => {
    setup();
    await validateSuccessfully();
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(true);
    h.validateByAction.mockReturnValue({
      [`${ROW}type`]: "typeRequired",
      [`${ROW}sparePartNumber`]: "required",
    });

    recalc(`${ROW}type`, "");

    expect(h.recalculatePrices).not.toHaveBeenCalled();
    expect(h.validateByAction).toHaveBeenLastCalledWith(
      "validate",
      expect.objectContaining({ [`${ROW}type`]: "" }),
    );
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
    // Only the cleared field's error shows; the rest wait for Validate.
    await waitFor(() =>
      expect(h.captured.formik?.errors).toEqual({ [`${ROW}type`]: "typeRequired" }),
    );
    expect(h.captured.formik?.touched).toEqual({ [`${ROW}type`]: true });
  });

  it("skips rows without a line id and unknown fields", () => {
    setup({});

    recalc(`${ROW}quantity`, 2);
    recalc("unknownField", 2);

    expect(h.recalculatePrices).not.toHaveBeenCalled();
  });

  it("marks the row errors and does not post an invalid payload", () => {
    h.validateByAction.mockReturnValue({ [`${ROW}sparePartNumber`]: "required" });
    setup();

    recalc(`${ROW}quantity`, 2);

    expect(h.recalculatePrices).not.toHaveBeenCalled();
    expect(h.validateByAction).toHaveBeenCalledWith("validate", expect.any(Object));
    expect(h.scrollToFirstError).toHaveBeenCalledWith([`${ROW}sparePartNumber`]);
  });

  it("treats a part number the search does not find as a change without recalculating", async () => {
    setup();
    await validateSuccessfully();
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(true);
    h.validateByAction.mockReturnValue({ [`${ROW}sparePartNumber`]: "sparePartNumberNotFound" });

    recalc(`${ROW}sparePartNumber`, "UNKNOWN");

    expect(h.recalculatePrices).not.toHaveBeenCalled();
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
    expect(h.scrollToFirstError).toHaveBeenCalledWith([`${ROW}sparePartNumber`]);
  });

  it("sends the deduped changes with validate and clears them after a successful validate", async () => {
    setup();

    recalc(`${ROW}quantity`, 2);
    recalc(`${ROW}quantity`, 3);
    recalc(`${ROW}position`, "LA");

    await validateSuccessfully();
    expect(h.updatePrices.mock.calls[0][0].payload.changes).toEqual([
      { type: "quantity", lineId: "SP_1_WARRANTY", value: 3, scope: null },
      { type: "position", lineId: "SP_1_WARRANTY", value: "LA", scope: null },
    ]);

    await validateSuccessfully();
    expect(h.updatePrices.mock.calls[1][0].payload.changes).toEqual([]);
  });

  it("sends the edit of the field blurred by the Validate click", async () => {
    setup();
    // Validate is clicked while the row field has focus: the click runs on the render before
    // the field's blur action records the edit.
    const onValidateBeforeBlur = h.captured.generic.actionCallbacks.onValidate;

    recalc(`${ROW}quantity`, 3);
    act(() => {
      onValidateBeforeBlur({}, undefined);
    });

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    expect(h.updatePrices.mock.calls[0][0].payload.changes).toEqual([
      { type: "quantity", lineId: "SP_1_WARRANTY", value: 3, scope: null },
    ]);
  });

  it("does not send a change with validate when recalculate returns the previous value", async () => {
    setup();

    recalc(`${ROW}position`, "LA");
    recalc(`${ROW}quantity`, 50);
    // The backend rejects the quantity and returns the previous one.
    h.convertAPIDataToFormValues.mockReturnValueOnce({ [`${ROW}quantity`]: 1 });
    act(() => h.recalculatePricesOptions.onSuccess({ materials: [{ id: "SP_1_WARRANTY" }] }));

    await validateSuccessfully();
    expect(h.updatePrices.mock.calls[0][0].payload.changes).toEqual([
      { type: "position", lineId: "SP_1_WARRANTY", value: "LA", scope: null },
    ]);
  });

  it("sends an edited chargeable summary total with validate when recalculate spreads it", async () => {
    const SUMMARY = "claims_claimDiagnosticsSummary_summaryTotalAmountMaterial";
    const area = rowArea();
    h.formInit.tabs = [
      makeTab("claims", { label: "claimDetails", areas: [area] }),
      makeTab("notes"),
      makeTab("diagnosticData"),
    ];
    h.formInit.allFields = [...area.fields, { name: SUMMARY, subtype: "price" }];
    h.mgr = makeManager({ materials: [{ sourceMaterial: { id: "SP_1_WARRANTY" } }] });
    setClaim(
      makeClaim({
        claimPriceSummaryDetailed: {
          byJobType: [{ jobType: "CHARGEABLE", materialRelated: { totalAmount: 1250 } }],
        },
      }),
    );
    renderClaim();

    recalc(SUMMARY, 1300);
    // The field name maps by index to another job type entry; the chargeable entry is rounded.
    h.convertAPIDataToFormValues.mockReturnValueOnce({ [SUMMARY]: 7 });
    act(() =>
      h.recalculatePricesOptions.onSuccess({
        claimPriceSummaryDetailed: {
          byJobType: [{ jobType: "CHARGEABLE", materialRelated: { totalAmount: 1299.97 } }],
        },
      }),
    );

    await validateSuccessfully();
    expect(h.updatePrices.mock.calls[0][0].payload.changes).toEqual([
      expect.objectContaining({ type: "summaryTotalAmount", lineId: "", value: 1300 }),
    ]);
  });

  it("applies the re-priced materials and summary to the cached claim", () => {
    setup();
    recalc(`${ROW}quantity`, 2);

    const response = {
      materials: [{ id: "SP_1_WARRANTY", quantity: 2 }],
      claimPriceSummary: { netAmount: 10 },
      unrelated: "x",
    };
    act(() => h.recalculatePricesOptions.onSuccess(response));

    expect(h.setQueryData).toHaveBeenCalledWith(["claim", "C-1"], expect.any(Function));
    const updater = h.setQueryData.mock.calls.at(-1)![1];
    const updated = updater({ id: "C-1", jobId: "J-1", materials: [] });
    expect(updated).toEqual({
      id: "C-1",
      jobId: "J-1",
      materials: response.materials,
      claimPriceSummary: response.claimPriceSummary,
    });
    expect(h.captured.generic.actionCallbacks.arePricesValidated()).toBe(false);
  });

  it("shows the price errors from the response", () => {
    setup();
    recalc(`${ROW}quantity`, 2);

    act(() =>
      h.recalculatePricesOptions.onSuccess({
        errorMessages: [{ key: "1611016003" }, { key: "1611016003" }, { key: "2004" }],
      }),
    );

    expect(messagesFromSetMessages()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: "priceNotAvailable: 1611016003", type: "error" }),
      ]),
    );
  });

  it("shows an error when the recalculation fails", () => {
    setup();
    recalc(`${ROW}quantity`, 2);

    act(() => h.recalculatePricesOptions.onError(new Error("boom")));

    expect(messagesFromSetMessages()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: "claimPricesRecalculateError", type: "error" }),
      ]),
    );
  });
});

describe("ClaimOverview generic action dispatch", () => {
  it("ignores unmapped actions and actions without a name", () => {
    renderClaim();

    clickAction("unmappedAction");
    clickAction("noOnAction");

    expect(h.mgr.onAddRow).not.toHaveBeenCalled();
    expect(h.handleActionWithValidation).not.toHaveBeenCalled();
  });

  it("adds a spare part row and invalidates validated prices", async () => {
    renderClaim();

    await validateSuccessfully();
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(true);

    clickAction("onAddRow");

    expect(h.mgr.onAddRow).toHaveBeenCalledTimes(1);
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("opens the product details modal and closes it again", () => {
    renderClaim();

    expect(screen.queryByTestId("explosion-drawing-modal")).not.toBeInTheDocument();
    clickAction("onProductDetails");
    expect(screen.getByTestId("explosion-drawing-modal")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "close-explosion" }));
    expect(screen.queryByTestId("explosion-drawing-modal")).not.toBeInTheDocument();
  });

  it("adds explosion drawing parts as warranty rows and ignores parts without a number", () => {
    renderClaim();
    clickAction("onProductDetails");

    fireEvent.click(screen.getByRole("button", { name: "submit-explosion-parts" }));

    expect(h.mgr.onAddMaterials).toHaveBeenCalledWith([
      {
        position: "SP",
        partNumber: "EX-1",
        description: "Part one",
        type: "WARRANTY",
        quantity: 2,
        unitPrice: null,
        origin: "explosionDrawing",
      },
    ]);
  });

  it("disables all actions while a file delete is in progress", () => {
    renderClaim();
    expect(screen.getByTestId("generic-action")).toHaveAttribute("data-globally-disabled", "false");

    act(() => h.captured.generic.onDeleteStart());
    expect(screen.getByTestId("generic-action")).toHaveAttribute("data-globally-disabled", "true");

    act(() => h.captured.generic.onDeleteEnd());
    expect(screen.getByTestId("generic-action")).toHaveAttribute("data-globally-disabled", "false");
  });
});

describe("ClaimOverview special materials", () => {
  it("does not open the modal when special materials are not allowed", () => {
    renderClaim();

    clickAction("onAddSpecialMaterials");

    expect(screen.getByTestId("special-material-modal")).toHaveAttribute("data-open", "false");
    expect(h.mgr.getExistingPartNumbers).not.toHaveBeenCalled();
  });

  it("opens the modal with existing part numbers and adds confirmed materials", async () => {
    h.mgr = makeManager({
      addSpecialMaterialsAllowed: true,
      getExistingPartNumbers: vi.fn(() => new Set(["PN-1", "PN-2"])),
    });
    renderClaim();
    await validateSuccessfully();

    clickAction("onAddSpecialMaterials");

    const modal = screen.getByTestId("special-material-modal");
    expect(modal).toHaveAttribute("data-open", "true");
    expect(modal).toHaveAttribute("data-existing", "PN-1,PN-2");

    fireEvent.click(screen.getByRole("button", { name: "confirm-special-materials" }));

    expect(h.mgr.onAddMaterials).toHaveBeenCalledWith([
      {
        partNumber: "SM-1",
        description: "Grease",
        unitPrice: null,
        origin: "specialMaterial",
      },
    ]);
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });
});

describe("ClaimOverview validate action", () => {
  const setValues = () => {
    h.formInit.initialFormValues = {
      a0_diagnosticPosition: "SP",
      a0_diagnosticPartNumber: "PN-A",
      a0_diagnosticDescription: "Desc A",
      a0_diagnosticType: "SERVICE",
      a0_diagnosticQuantity: "3",
      a0_diagnosticOrder: "2",
      a0_diagnosticUnitPrice: "40",
      a0_diagnosticSuggestedNetPrice: "35",
      a0_diagnosticNetAmount: "100",
      a0_diagnosticTaxAmount: "19",
      a0_diagnosticGrossAmount: "119",
      a0_diagnosticTotalAmount: "110",
      a1_diagnosticOrder: "1",
      a1_diagnosticNetAmount: "50",
    };
    h.mgr = makeManager({
      materials: [{ sourceMaterial: makeClaim().materials[0] }, {}],
      archivedMaterials: [{ partNumber: "ARCH-1" }, { partNumber: "" }],
    });
  };

  it("sends the claim payload built from form values", async () => {
    setValues();
    renderClaim();

    await validateSuccessfully();

    const arg = h.updatePrices.mock.calls[0][0];
    expect(arg.claimId).toBe("C-1");
    expect(arg.payload).toEqual(
      expect.objectContaining({
        id: "C-1",
        jobId: "J-1",
        ascId: "ASC-1",
        claimStatus: "OPEN",
        jobDiagnostic: { id: "DIAG-1" },
        archivedMaterials: [{ partNumber: "ARCH-1" }],
      }),
    );
    // Materials are sorted by their order value (a1 -> 1, a0 -> 2).
    expect(arg.payload.materials.map((m: any) => m.order)).toEqual([1, 2]);
    expect(arg.payload.materials[1]).toEqual(
      expect.objectContaining({
        position: "SP",
        partNumber: "PN-A",
        description: "Desc A",
        jobType: "SERVICE",
        quantity: 3,
        isPriceSetManually: false,
        price: expect.objectContaining({
          unitPrice: 40,
          suggestedNetPrice: 35,
          netAmount: 100,
          tax: 19,
          taxAmount: 19,
          grossAmount: 119,
          discount: 5,
          totalAmount: 110,
        }),
      }),
    );
    // The second row has no original material and falls back to defaults.
    expect(arg.payload.materials[0]).toEqual(
      expect.objectContaining({ position: "", partNumber: "", description: "", quantity: 1 }),
    );
    // The claim only had a plain summary, so the detailed total is derived from it.
    expect(arg.payload.claimPriceSummary).toEqual({ netAmount: 150 });
    expect(arg.payload.claimPriceSummaryDetailed).toEqual({ total: { netAmount: 150 } });
  });

  it("pairs each row with its own source material, not the claim material at the same index", async () => {
    setValues();
    // After a delete, row 0 is the claim's second material: it must not take materials[0].
    const second = { position: "PN", partNumber: "SECOND", status: "REVISED", approvedBy: "u2" };
    setClaim(makeClaim({ materials: [{ status: "APPROVED", approvedBy: "u1" }, second] }));
    h.mgr = makeManager({ materials: [{ sourceMaterial: second }] });
    renderClaim();

    await validateSuccessfully();

    const { payload } = h.updatePrices.mock.calls[0][0];
    const row = payload.materials.find((m: any) => m.partNumber === "PN-A");
    expect(row).toEqual(expect.objectContaining({ status: "REVISED", approvedBy: "u2" }));
  });

  it("derives the plain claim summary from the detailed total when only that exists", async () => {
    setClaim(
      makeClaim({
        claimPriceSummary: undefined,
        claimPriceSummaryDetailed: { total: { netAmount: 9 } },
      }),
    );
    renderClaim();

    clickAction("onValidate");

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    const { payload } = h.updatePrices.mock.calls[0][0];
    expect(payload.claimPriceSummary).toEqual({ netAmount: 9 });
    expect(payload.claimPriceSummaryDetailed).toEqual({ total: { netAmount: 9 } });
  });

  it("fills the diagnostic price summary from its detailed total", async () => {
    setClaim(
      makeClaim({
        jobDiagnostic: { id: "DIAG-1", priceSummaryDetailed: { total: { netAmount: 7 } } },
      }),
    );
    renderClaim();

    clickAction("onValidate");

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    const { payload } = h.updatePrices.mock.calls[0][0];
    expect(payload.jobDiagnostic.priceSummary).toEqual({ netAmount: 7 });
  });

  it("resets rebuild flags before sending the validation request", async () => {
    h.mgr = makeManager({ hasSyncedRef: { current: true } });
    renderClaim();

    clickAction("onValidate");

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    expect(h.mgr.forceRebuildRef.current).toBe(true);
    expect(h.mgr.hasSyncedRef.current).toBe(false);
  });

  it("marks everything validated, refetches the claim and shows a success message", async () => {
    setValues();
    renderClaim();

    await validateSuccessfully();

    expect(h.mgr.markAllValidated).toHaveBeenCalled();
    expect(h.scrollToTop).toHaveBeenCalled();
    expect(h.refetchQueries).toHaveBeenCalledWith({ queryKey: ["claim", "C-1"] });
    expect(messagesFromSetMessages()).toContainEqual({
      text: "claimPricesValidateSuccess",
      type: "success",
      duration: 3000,
    });
    expect(h.captured.generic.actionCallbacks.arePricesValidated()).toBe(true);
    expect(h.trackClaimPricesUpdated).toHaveBeenCalledTimes(1);
  });

  it("merges the server response into the form after a successful validation", async () => {
    h.formInit.allFields = [{ name: "header", subtype: "text" }];
    renderClaim();
    h.convertAPIDataToFormValues.mockClear();

    await validateSuccessfully({ ascName: "From server" });

    expect(h.convertAPIDataToFormValues).toHaveBeenCalledWith(
      expect.objectContaining({ id: "C-1", ascName: "From server" }),
      h.formInit.allFields,
      expect.anything(),
    );
  });

  it("enableValidate is false while price validation is pending", () => {
    h.updatePricesPending = true;
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableValidate()).toBe(false);
  });

  it("enableValidate is false after a successful validate and true again after a row edit", async () => {
    renderClaim();
    await validateSuccessfully();

    const callbacks = () => h.captured.generic.actionCallbacks;
    expect(callbacks().enableValidate()).toBe(false);
    expect(callbacks().enableRequestApproval()).toBe(true);

    act(() => h.recalculatePricesOptions.onSuccess({}));

    expect(callbacks().enableValidate()).toBe(true);
    expect(callbacks().enableRequestApproval()).toBe(false);
  });

  it("enableValidate is true again after adding a row following a successful validate", async () => {
    renderClaim();
    await validateSuccessfully();
    expect(h.captured.generic.actionCallbacks.enableValidate()).toBe(false);

    clickAction("onAddRow");

    expect(h.captured.generic.actionCallbacks.enableValidate()).toBe(true);
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("validate success with errorMessages shows the unavailable part numbers and keeps Validate enabled", async () => {
    renderClaim();

    await act(async () => {
      await h.updatePricesOptions.onSuccess({
        errorMessages: [{ key: "1614010060" }, { key: "2004" }],
      });
    });

    const messages = messagesFromSetMessages();
    expect(messages).toContainEqual({
      text: "priceNotAvailable: 1614010060",
      type: "error",
      duration: 8000,
    });
    expect(messages.some((m: { type: string }) => m.type === "success")).toBe(false);
    expect(h.mgr.markAllValidated).not.toHaveBeenCalled();
    expect(h.trackActionFailed).toHaveBeenCalledWith(
      expect.objectContaining({ failedAction: "claim_prices_updated" }),
    );
    expect(h.captured.generic.actionCallbacks.enableValidate()).toBe(true);
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("validate success with only a 2004 error shows orderSimulationFailed", async () => {
    renderClaim();

    await act(async () => {
      await h.updatePricesOptions.onSuccess({ errorMessages: [{ key: "2004" }] });
    });

    expect(messagesFromSetMessages()).toContainEqual({
      text: "orderSimulationFailed",
      type: "error",
      duration: 8000,
    });
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("validate onError keeps Validate enabled and Request approval disabled", async () => {
    renderClaim();
    await validateSuccessfully();

    act(() => h.updatePricesOptions.onError(new Error("fail")));

    expect(h.captured.generic.actionCallbacks.enableValidate()).toBe(true);
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("does not block Request approval when a row is REVISED", async () => {
    setClaim(
      makeClaim({
        materials: [{ id: "L1", position: "SP", partNumber: "PN-A", status: "REVISED" }],
      }),
    );
    renderClaim();

    await validateSuccessfully();

    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(true);
  });

  it("reports an error when the price update fails", async () => {
    renderClaim();

    act(() => h.updatePricesOptions.onError(new Error("fail")));

    expect(messagesFromSetMessages()).toContainEqual({
      text: "claimPricesValidateError",
      type: "error",
      duration: 8000,
    });
    expect(h.scrollToTop).toHaveBeenCalled();
    expect(h.mgr.markAllValidated).not.toHaveBeenCalled();
    expect(h.trackActionFailed).toHaveBeenCalledWith(
      expect.objectContaining({ failedAction: "claim_prices_updated" }),
    );
  });

  it("shows the translated backend error with its params when the price update fails", async () => {
    renderClaim();

    const error = Object.assign(new Error("Request failed"), {
      response: {
        data: {
          detail: "errorDiagnosticCannotHaveDuplicateItem",
          params: { position: "LA", partNumber: "1600A00123", jobType: "WARRANTY" },
        },
      },
    });
    act(() => h.updatePricesOptions.onError(error));

    expect(messagesFromSetMessages()).toContainEqual({
      text: "Duplicate material: LA 1600A00123 (WARRANTY).",
      type: "error",
      duration: 8000,
    });
  });

  it("does not send the request when validation rejects the form", async () => {
    h.handleActionWithValidation.mockImplementation(async () => undefined);
    renderClaim();

    clickAction("onValidate");

    await waitFor(() => expect(h.handleActionWithValidation).toHaveBeenCalled());
    expect(h.updatePrices).not.toHaveBeenCalled();
  });

  it("is triggered through the form context callback with helpers", async () => {
    renderClaim();

    await act(async () => {
      h.captured.generic.actionCallbacks.onValidate(
        {},
        { setErrors: vi.fn(), setTouched: vi.fn(), setFieldValue: vi.fn() },
      );
    });

    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
  });

  it("sends the request directly when the form context callback has no helpers", async () => {
    renderClaim();

    await act(async () => {
      h.captured.generic.actionCallbacks.onValidate({});
    });

    expect(h.handleActionWithValidation).not.toHaveBeenCalled();
    expect(h.updatePrices).toHaveBeenCalledTimes(1);
  });

  it("only merges non-row form values after a validate (skip form reset branch)", async () => {
    h.formInit.allFields = [{ name: "header", subtype: "text" }];
    h.convertAPIDataToFormValues.mockImplementation(() => ({
      header: "H",
      "claims#0_row": 1,
    }));
    renderClaim();
    clickAction("onValidate");
    await waitFor(() => expect(h.updatePrices).toHaveBeenCalledTimes(1));
    h.setInitialFormValues.mockClear();

    await act(async () => {
      await h.updatePricesOptions.onSuccess({});
    });

    const updater = h.setInitialFormValues.mock.calls[0][0];
    expect(updater({ existing: "keep" })).toEqual({
      existing: "keep",
      header: "H",
      discountBase: "NET_PRICE",
    });
  });
});

describe("ClaimOverview request approval", () => {
  it("requires a purchase date for a revised claim and waits for the refreshed claim after saving", async () => {
    h.hasWarrantyOrProServiceItems.mockReturnValue(true);
    setClaim(
      makeClaim({
        claimStatus: "REVISED",
        job: {
          asset: {
            purchaseDate: "",
            manufacturedDate: "05/2024",
            attachments: [{ type: "INVOICE" }],
          },
        },
      }),
    );
    let finishRefresh = () => {};
    h.invalidateQueries.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    const { rerender } = renderClaim();

    clickAction("onRequestApproval");
    const modal = await screen.findByTestId("purchase-date-modal");
    expect(modal).toHaveAttribute("data-job-id", "J-1");
    expect(modal).toHaveAttribute("data-manufactured", "05/2024");
    expect(h.requestApproval).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "cancel-date" }));
    clickAction("onRequestApproval");
    expect(await screen.findByTestId("purchase-date-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "save-date" }));
    expect(h.invalidateQueries).toHaveBeenCalledWith(
      { queryKey: ["claim", "C-1"] },
      { throwOnError: true },
    );
    clickAction("onRequestApproval");
    expect(h.requestApproval).not.toHaveBeenCalled();

    setClaim(
      makeClaim({
        claimStatus: "REVISED",
        job: { asset: { purchaseDate: "2024-06-15", attachments: [{ type: "INVOICE" }] } },
      }),
    );
    rerender(
      <MessagesContext.Provider value={{ messages: [], setMessages: h.setMessages }}>
        <ClaimOverview />
      </MessagesContext.Provider>,
    );
    await act(async () => {
      finishRefresh();
    });
    clickAction("onRequestApproval");
    await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
  });

  it.each(["COMMERCIAL_GOODWILL", "CHARGEABLE"] as const)(
    "allows a revised %s claim without a purchase date despite historical warranty rows",
    async (jobType: "COMMERCIAL_GOODWILL" | "CHARGEABLE") => {
      const { hasWarrantyOrProServiceItems } = await vi.importActual<
        typeof import("hooks/useDiagnosticsManager")
      >("hooks/useDiagnosticsManager");
      h.hasWarrantyOrProServiceItems.mockImplementation(hasWarrantyOrProServiceItems);
      h.formInit.initialFormValues = {
        a0_diagnosticType: jobType,
        a1_diagnosticType: jobType,
        arch_diagnosticType: "WARRANTY",
        historical_type: "SERVICE_OFFERING",
      };
      h.formInit.allFields = [
        ...h.formInit.tabs.flatMap((tab: FormTab) =>
          tab.areas.flatMap((area: FormArea) => area.fields),
        ),
        { name: "historical_type", subtype: "diagnosticType" },
      ];
      setClaim(makeClaim({ claimStatus: "REVISED", job: { asset: { purchaseDate: "" } } }));
      renderClaim();

      clickAction("onRequestApproval");
      await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId("purchase-date-modal")).not.toBeInTheDocument();
    },
  );

  it.each(["WARRANTY", "SERVICE_OFFERING"])(
    "requires a purchase date when a revised claim includes a %s line",
    async (jobType) => {
      const { hasWarrantyOrProServiceItems } = await vi.importActual<
        typeof import("hooks/useDiagnosticsManager")
      >("hooks/useDiagnosticsManager");
      h.hasWarrantyOrProServiceItems.mockImplementation(hasWarrantyOrProServiceItems);
      h.formInit.initialFormValues = {
        a0_diagnosticType: "COMMERCIAL_GOODWILL",
        a1_diagnosticType: jobType,
      };
      setClaim(makeClaim({ claimStatus: "REVISED", job: { asset: { purchaseDate: " " } } }));
      renderClaim();

      clickAction("onRequestApproval");
      expect(await screen.findByTestId("purchase-date-modal")).toBeInTheDocument();
      expect(h.requestApproval).not.toHaveBeenCalled();
    },
  );

  it("reports a failed claim refresh and keeps approval blocked", async () => {
    h.hasWarrantyOrProServiceItems.mockReturnValue(true);
    setClaim(makeClaim({ claimStatus: "REVISED", job: { asset: {} } }));
    h.invalidateQueries.mockRejectedValueOnce(new Error("refresh failed"));
    renderClaim();

    clickAction("onRequestApproval");
    fireEvent.click(await screen.findByRole("button", { name: "save-date" }));
    await waitFor(() =>
      expect(messagesFromSetMessages()).toContainEqual(
        expect.objectContaining({ type: "error", text: "claimRefreshError" }),
      ),
    );
    clickAction("onRequestApproval");
    expect(h.requestApproval).not.toHaveBeenCalled();
  });

  it("requests approval and reports success", async () => {
    renderClaim();

    clickAction("onRequestApproval");

    await waitFor(() =>
      expect(h.requestApproval).toHaveBeenCalledWith({ claimId: "C-1", jobId: "J-1" }),
    );
    await waitFor(() =>
      expect(messagesFromSetMessages()).toContainEqual({
        text: "claimRequestApprovalSuccess",
        type: "success",
        duration: 3000,
      }),
    );
    expect(h.scrollToTop).toHaveBeenCalled();
    expect(h.trackClaimApprovalRequested).toHaveBeenCalledTimes(1);
  });

  it("reports an error when requesting approval fails", async () => {
    h.requestApproval.mockRejectedValueOnce(new Error("fail"));
    renderClaim();

    clickAction("onRequestApproval");

    await waitFor(() =>
      expect(messagesFromSetMessages()).toContainEqual({
        text: "claimRequestApprovalError",
        type: "error",
        duration: 3000,
      }),
    );
    expect(h.trackActionFailed).toHaveBeenCalledWith(
      expect.objectContaining({ failedAction: "claim_approval_requested" }),
    );
  });

  it("is triggered through the form context callback", async () => {
    renderClaim();

    await act(async () => {
      h.captured.generic.actionCallbacks.onRequestApproval(
        {},
        { setErrors: vi.fn(), setTouched: vi.fn(), setFieldValue: vi.fn() },
      );
    });

    await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
  });

  describe("document validation for warranty or service items", () => {
    const setWarrantyClaim = (
      attachments: { type: string }[],
      overrides: Record<string, unknown> = {},
      serialNumber = "123",
    ) => {
      h.hasWarrantyOrProServiceItems.mockReturnValue(true);
      setClaim(
        makeClaim({
          job: { id: "J-1", asset: { serialNumber, attachments } },
          ...overrides,
        }),
      );
    };

    const expectBlocked = async (text: string) => {
      await waitFor(() =>
        expect(messagesFromSetMessages()).toContainEqual({ text, type: "error", duration: 6000 }),
      );
      expect(h.requestApproval).not.toHaveBeenCalled();
      expect(h.scrollToTop).toHaveBeenCalled();
      expect(h.captured.tabsSelectedValue).toBe("documents");
    };

    it("skips the document checks when there are no warranty or service items", async () => {
      setClaim(makeClaim({ job: { id: "J-1", asset: { attachments: [] } } }));
      renderClaim();

      clickAction("onRequestApproval");

      await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
    });

    it("requires an invoice", async () => {
      setWarrantyClaim([{ type: "OTHERS" }]);
      renderClaim();

      clickAction("onRequestApproval");

      await expectBlocked("InvoiceWarrantyValidation");
    });

    it("requires an invoice when the job has no attachments", async () => {
      setWarrantyClaim([]);
      renderClaim();

      clickAction("onRequestApproval");

      await expectBlocked("InvoiceWarrantyValidation");
    });

    it("requires a product photo for an exchange job", async () => {
      setWarrantyClaim([{ type: "INVOICE" }], { jobType: "NEW_TOOL_EXCHANGE" });
      renderClaim();

      clickAction("onRequestApproval");

      await expectBlocked("errorMissingProductPhoto");
    });

    it("requires a product photo when the serial number is 999", async () => {
      setWarrantyClaim([{ type: "INVOICE" }], {}, "999");
      renderClaim();

      clickAction("onRequestApproval");

      await expectBlocked("errorMissingProductPhoto");
    });

    it("reports both a missing product photo and a missing invoice", async () => {
      setWarrantyClaim([], { jobType: "SPARE_PARTS_EXCHANGE" });
      renderClaim();

      clickAction("onRequestApproval");

      await expectBlocked("errorMissingProductPhotoAndInvoice");
    });

    it("accepts a lower-case invoice type and requests approval", async () => {
      setWarrantyClaim([{ type: "invoice" }]);
      renderClaim();

      clickAction("onRequestApproval");

      await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
    });

    it("requests approval when exchange documents are complete", async () => {
      setWarrantyClaim([{ type: "INVOICE" }, { type: "PRODUCT_PHOTO" }], {
        jobType: "ACCESSORIES_EXCHANGE",
      });
      renderClaim();

      clickAction("onRequestApproval");

      await waitFor(() => expect(h.requestApproval).toHaveBeenCalledTimes(1));
    });
  });
});

describe("ClaimOverview form context callbacks", () => {
  it("exposes callbacks that delegate to the managers and edit mode", () => {
    h.mgr = makeManager({ addSpecialMaterialsAllowed: true });
    renderClaim();
    const callbacks = () => h.captured.generic.actionCallbacks;
    const values = { some: "value" };

    act(() => callbacks().onAddRow(values));
    expect(h.mgr.onAddRow).toHaveBeenCalledWith(values);

    act(() => callbacks().onAddSpecialMaterials(values));
    expect(h.mgr.getExistingPartNumbers).toHaveBeenCalledWith(values);
    expect(screen.getByTestId("special-material-modal")).toHaveAttribute("data-open", "true");

    act(() => callbacks().onProductDetails());
    expect(screen.getByTestId("explosion-drawing-modal")).toBeInTheDocument();

    act(() => callbacks().onEditClaim());
    expect(lastSection().currentMode).toBe("edit");

    expect(callbacks().canChangeClaimDecision).toBe(true);
    expect(callbacks().enableValidate()).toBe(true);
    expect(callbacks().enableAddingSpecialMaterials()).toBe(true);
    expect(() => {
      callbacks().onSummaryDiscountChange();
      callbacks().onSummaryTotalAmountChange();
      h.captured.generic.setMandatoryFields();
    }).not.toThrow();
  });

  it("wraps action callbacks for the dependency evaluator with the current form values", async () => {
    renderClaim();
    const ctx = h.areAllActionsDisabled.mock.calls.at(-1)?.[1];

    expect(ctx.actionCallbacks.enableValidate()).toBe(true);
    expect(ctx.actionCallbacks.canChangeClaimDecision()).toBeUndefined();

    act(() => {
      ctx.actionCallbacks.onEditClaim();
    });
    expect(lastSection().currentMode).toBe("edit");

    act(() => {
      ctx.actionCallbacks.onCancelNewNote();
    });
    expect(h.setEditingSections).toHaveBeenCalled();

    await act(async () => {
      ctx.actionCallbacks.onValidate();
    });
    const helpers = h.handleActionWithValidation.mock.calls.at(-1)?.[2];
    expect(() =>
      act(() => {
        helpers.setErrors({ a: "x" });
        helpers.setTouched({ a: true });
        helpers.setFieldValue("a", "b");
      }),
    ).not.toThrow();
  });

  it("forwards setAllFields values and updater functions", () => {
    renderClaim();

    h.captured.generic.setAllFields([{ name: "direct" }]);
    expect(h.setAllFields).toHaveBeenLastCalledWith([{ name: "direct" }]);

    h.captured.generic.setAllFields((prev: unknown[]) => [...prev, { name: "added" }]);
    const updater = h.setAllFields.mock.calls.at(-1)?.[0];
    expect(updater(undefined)).toEqual([{ name: "added" }]);
    expect(updater([{ name: "old" }])).toEqual([{ name: "old" }, { name: "added" }]);
  });

  it("provides summary type options that can be replaced by the claim context", () => {
    renderClaim();
    const getOptions = () =>
      h.captured.generic.radioSourceCallbacks.getRadioButtonsForSummaryType();
    expect(getOptions()).toEqual([{ value: "totalSummary", label: "totalSummary" }]);

    act(() => h.captured.claim.setSummaryTypeOptions([{ value: "net", label: "net" }]));

    expect(getOptions()).toEqual([{ value: "net", label: "net" }]);
    expect(h.captured.claim.summaryTypeOptions).toEqual([{ value: "net", label: "net" }]);
  });

  it("passes the claim decision permission to the form context", () => {
    h.claimDecisionPermissions = { canChangeClaimDecision: false };

    renderClaim();

    expect(h.captured.generic.actionCallbacks.canChangeClaimDecision).toBe(false);
  });
});

describe("ClaimOverview position enablers", () => {
  const withPositions = (positionValue: string, maxCount: number, position = "SP") => {
    h.formInit.allFields = [{ name: "row0_pos", subtype: "diagnosticPosition" }];
    h.formInit.initialFormValues = { row0_pos: positionValue };
    h.mgr = makeManager({ allowedPositions: [{ position, maxCount }] });
  };

  it("enableAddingSparePart is false without allowed positions", () => {
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableAddingSparePart()).toBe(false);
  });

  it("enableAddingSparePart is true while a position is below its max count", () => {
    withPositions("", 1);
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableAddingSparePart()).toBe(true);
  });

  it("enableAddingSparePart is false once all positions reach their max count", () => {
    withPositions("SP", 1);
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableAddingSparePart()).toBe(false);
  });

  it("enableAddingSparePart ignores FR and PC capacity on a REVISED claim", () => {
    withPositions("", 1, "FR");
    setClaim(makeClaim({ claimStatus: "REVISED" }));
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableAddingSparePart()).toBe(false);
    expect([...h.captured.claim.blockedPositions]).toEqual(["FR", "PC"]);
  });

  it("enableAddingSparePart counts FR capacity for other claim statuses", () => {
    withPositions("", 1, "FR");
    renderClaim();

    expect(h.captured.generic.actionCallbacks.enableAddingSparePart()).toBe(true);
    expect(h.captured.claim.blockedPositions.size).toBe(0);
  });

  it("enableProductDetails requires an SP position with remaining capacity", () => {
    withPositions("", 1, "OTHER");
    renderClaim();
    expect(h.captured.generic.actionCallbacks.enableProductDetails()).toBe(false);
  });

  it("enableProductDetails is true when SP is below its max count", () => {
    withPositions("", 2);
    renderClaim();
    expect(h.captured.generic.actionCallbacks.enableProductDetails()).toBe(true);
  });

  it("enableProductDetails is false when SP reached its max count", () => {
    withPositions("SP", 1);
    renderClaim();
    expect(h.captured.generic.actionCallbacks.enableProductDetails()).toBe(false);
  });
});

describe("ClaimOverview explosion drawing parts", () => {
  it("marks explosion drawing rows as belonging to the tool", () => {
    h.mgr = makeManager({
      materials: [
        { origin: "explosionDrawing" },
        { origin: "manual" },
        { origin: "explosionDrawing" },
        { origin: "explosionDrawing" },
      ],
    });
    // Row 1 is not from the drawing; rows 2 and 3 have no matching spare part area (only a0, a1).
    renderClaim();

    const flags = h.captured.generic.sparePartNotBelongsToTool.current;
    expect(flags).toEqual({ a0_diagnosticPartNumber: false });
  });

  it("skips rows whose area has no part number field", () => {
    h.formInit.tabs = [
      makeTab("claims", { areas: [{ ...makeSparePartArea("a0"), fields: [] }] }),
      makeTab("notes"),
    ];
    h.mgr = makeManager({ materials: [{ origin: "explosionDrawing" }] });

    renderClaim();

    expect(h.captured.generic.sparePartNotBelongsToTool.current).toEqual({});
  });
});

describe("ClaimOverview claim context", () => {
  it("uses no-op handlers until edit mode is enabled", () => {
    renderClaim();

    expect(h.captured.claim.onAddRow).not.toBe(h.mgr.onAddRow);
    expect(h.captured.claim.canDeleteRows).toBe(false);
    expect(() => {
      h.captured.claim.onAddRow({});
      h.captured.claim.onAddMaterials([]);
      h.captured.claim.onDeleteRow("area");
      h.captured.claim.onDeleteArchivedRow("area");
      h.captured.claim.onRestoreRow("area");
    }).not.toThrow();
    expect(h.mgr.onDeleteRow).not.toHaveBeenCalled();
    expect(h.mgr.onRestoreRow).not.toHaveBeenCalled();
  });

  it("wires manager handlers in edit mode and invalidates validated prices on row changes", async () => {
    renderClaim();
    await validateSuccessfully();
    clickAction("onEditClaim");

    expect(h.captured.claim.onAddRow).toBe(h.mgr.onAddRow);
    expect(h.captured.claim.onAddMaterials).toBe(h.mgr.onAddMaterials);
    expect(h.captured.claim.onDeleteArchivedRow).toBe(h.mgr.onDeleteArchivedRow);

    h.captured.claim.onDeleteRow("claimSpareParts_0");
    expect(h.mgr.onDeleteRow).toHaveBeenCalledWith("claimSpareParts_0");
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);

    await validateSuccessfully();
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(true);

    h.captured.claim.onRestoreRow("claimSpareParts_0");
    expect(h.mgr.onRestoreRow).toHaveBeenCalledWith("claimSpareParts_0");
    expect(h.captured.generic.actionCallbacks.enableRequestApproval()).toBe(false);
  });

  it("allows deleting rows only for revised claims in edit mode", () => {
    setClaim(makeClaim({ claimStatus: "REVISED" }));
    renderClaim();
    expect(h.captured.claim.canDeleteRows).toBe(false);

    clickAction("onEditClaim");

    expect(h.captured.claim.canDeleteRows).toBe(true);
  });

  it("flags pending claims", () => {
    setClaim(makeClaim({ claimStatus: "PENDING" }));

    renderClaim();

    expect(h.captured.claim.isClaimPending).toBe(true);
  });

  it("marks rows dirty and invalidates validated prices", async () => {
    renderClaim();

    act(() => h.captured.claim.markRowDirty(2));

    expect(h.mgr.markRowDirty).toHaveBeenCalledWith(2);
    expect(h.captured.generic.actionCallbacks.arePricesValidated()).toBe(false);
  });

  it("detects populated prices from materials", () => {
    h.mgr = makeManager({
      materials: [{ unitPrice: 0, netAmount: 0, grossAmount: 0, totalAmount: 0 }],
    });
    const view = renderClaim();
    expect(h.captured.claim.hasPricesPopulated).toBe(false);
    view.unmount();

    h.mgr = makeManager({
      materials: [{ unitPrice: 0, netAmount: 0, grossAmount: 5, totalAmount: 0 }],
    });
    renderClaim();
    expect(h.captured.claim.hasPricesPopulated).toBe(true);
  });

  it.each([
    ["missing", {}],
    ["null", { claimPriceSummaryDetailed: null }],
  ])(
    "shows a zero summary with totalSummary selected when the validate summary is %s",
    async (_label, response) => {
      h.mgr = makeManager({
        materials: [{ unitPrice: 0, netAmount: 0, grossAmount: 0, totalAmount: 0 }],
      });
      renderClaim();
      expect(h.captured.claim.hasPricesPopulated).toBe(false);
      h.convertAPIDataToFormValues.mockClear();
      h.setInitialFormValues.mockClear();

      await act(async () => {
        await h.updatePricesOptions.onSuccess(response);
      });

      expect(h.captured.claim.hasPricesPopulated).toBe(true);
      expect(h.convertAPIDataToFormValues).toHaveBeenCalledWith(
        expect.objectContaining({
          claimPriceSummaryDetailed: {
            total: expect.objectContaining({ totalAmount: 0, netAmount: 0, grossAmount: 0 }),
            byJobType: [],
          },
        }),
        expect.any(Array),
        expect.any(Object),
      );
    },
  );

  it("on load, rows without a summary show the zero total row", async () => {
    setClaim(makeClaim({ claimPriceSummary: undefined, claimPriceSummaryDetailed: null }));
    h.mgr = makeManager({
      materials: [{ unitPrice: 0, netAmount: 0, grossAmount: 0, totalAmount: 0 }],
    });
    renderClaim();

    await waitFor(() => expect(h.captured.claim.hasPricesPopulated).toBe(true));
    expect(h.captured.claim.priceSummaryDetailedByJobType).toEqual([]);
  });

  it("passes the claim byJobType breakdown to the summary", () => {
    const byJobType = [{ jobType: "WARRANTY", total: { totalAmount: 3 } }];
    setClaim(makeClaim({ claimPriceSummaryDetailed: { total: { totalAmount: 3 }, byJobType } }));
    renderClaim();

    expect(h.captured.claim.priceSummaryDetailedByJobType).toEqual(byJobType);
  });

  it("keeps the summary hidden when validate returns a summary but no prices", async () => {
    h.mgr = makeManager({
      materials: [{ unitPrice: 0, netAmount: 0, grossAmount: 0, totalAmount: 0 }],
    });
    renderClaim();

    await act(async () => {
      await h.updatePricesOptions.onSuccess({
        claimPriceSummaryDetailed: { total: { totalAmount: 0 }, byJobType: [] },
      });
    });

    expect(h.captured.claim.hasPricesPopulated).toBe(false);
  });

  it("auto-expands the archived section when archived materials exist", async () => {
    h.mgr = makeManager({ archivedMaterials: [{ partNumber: "ARCH-1" }] });

    renderClaim();

    await waitFor(() => expect(h.captured.claim.isArchivedExpanded).toBe(true));
    expect(h.captured.claim.archivedMaterials).toEqual([{ partNumber: "ARCH-1" }]);
  });

  it("keeps the archived section collapsed without archived materials", () => {
    renderClaim();

    expect(h.captured.claim.isArchivedExpanded).toBe(false);
    act(() => h.captured.claim.setIsArchivedExpanded(true));
    expect(h.captured.claim.isArchivedExpanded).toBe(true);
  });
});

describe("ClaimOverview diagnostics context", () => {
  it("provides read-only stubs for the diagnostic data tab", () => {
    h.mgr = makeManager({ discountBase: "GROSS_PRICE" });
    renderClaim();
    const diag = h.captured.diag;

    expect(diag.discountBase).toBe("GROSS_PRICE");
    expect(diag.materials).toEqual([]);
    expect(diag.addSpecialMaterialsAllowed).toBe(false);
    expect(diag.getExistingPartNumbers()).toEqual(new Set());
    expect(() => {
      Object.values(diag).forEach((value) => {
        if (typeof value === "function") (value as () => unknown)();
      });
    }).not.toThrow();
  });
});

describe("ClaimOverview form data mapping", () => {
  it("maps claim data to form values and mirrors fault codes into dropdowns", async () => {
    h.formInit.allFields = [{ name: "faultCode", subtype: "text" }];
    h.convertAPIDataToFormValues.mockImplementation(() => ({
      faultCode: "F-1",
      claimFaultCode: "CF-1",
      header: "H",
      "claims#0_row": 1,
    }));

    renderClaim();

    await waitFor(() => expect(h.setInitialFormValues).toHaveBeenCalled());
    const [mappedClaim, mappedFields] = h.convertAPIDataToFormValues.mock.calls[0];
    expect(mappedClaim).toEqual(expect.objectContaining({ id: "C-1" }));
    expect(mappedFields).toBe(h.formInit.allFields);
    const updater = h.setInitialFormValues.mock.calls[0][0];
    expect(updater({ existing: "keep" })).toEqual({
      existing: "keep",
      faultCode: "F-1",
      faultCodeDropdown: "F-1",
      claimFaultCode: "CF-1",
      claimFaultCodeDropdown: "CF-1",
      header: "H",
      "claims#0_row": 1,
      discountBase: "NET_PRICE",
    });
  });

  it("does not add fault code dropdowns when no fault code is mapped", async () => {
    h.formInit.allFields = [{ name: "x", subtype: "text" }];
    h.convertAPIDataToFormValues.mockImplementation(() => ({ header: "H" }));

    renderClaim();

    await waitFor(() => expect(h.setInitialFormValues).toHaveBeenCalled());
    const result = h.setInitialFormValues.mock.calls[0][0]({});
    expect(result).not.toHaveProperty("faultCodeDropdown");
    expect(result).not.toHaveProperty("claimFaultCodeDropdown");
  });

  it("does not map form values before fields are available", () => {
    renderClaim();

    expect(h.convertAPIDataToFormValues).not.toHaveBeenCalled();
    expect(h.setInitialFormValues).not.toHaveBeenCalled();
  });
});

describe("ClaimOverview tab content states", () => {
  it("keeps the claims section editable and gates field disabling on edit mode", () => {
    renderClaim();

    expect(h.setSectionDisabledState).toHaveBeenCalledWith(
      expect.objectContaining({ name: "claims" }),
      true,
    );
    expect(lastSection().section.isDisabled).toBe(false);
    expect(lastSection().currentMode).toBe("view");

    clickAction("onEditClaim");

    const areas = lastSection().section.areas as any[];
    const rows = areas.find((a) => a.name === "claimSpareParts_a0");
    expect(rows.isDisabled).toBe(false);
    expect(rows.fields.every((f: any) => f.isDisabled === false)).toBe(true);
    expect(lastSection().section.isDisabled).toBe(false);
    expect(lastSection().currentMode).toBe("edit");
  });

  it.each(["TR", "ZA", "IN", "CN", "PL"])(
    "keeps UI-config disabled claim data and summary read-only in edit mode for %s",
    (country) => {
      h.userCountry = country;
      renderClaim();

      clickAction("onEditClaim");

      const areas = lastSection().section.areas as any[];
      const byName = (name: string) => areas.find((a) => a.name === name);
      expect(byName("claimData").isDisabled).toBe(true);
      expect(byName("claimData").fields.every((f: any) => f.isDisabled)).toBe(true);
      expect(byName("claimDiagnosticsSummary").isDisabled).toBe(true);
      expect(byName("claimDiagnosticsSummary").fields.every((f: any) => f.isDisabled)).toBe(true);
      expect(byName("otherArea").isDisabled).toBe(false);
    },
  );

  it("disables non-notes tabs when every action is disabled", () => {
    h.areAllActionsDisabled.mockReturnValue(true);
    renderClaim();

    selectTab("diagnosticData");

    expect(h.setSectionDisabledState).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "diagnosticData" }),
      true,
    );
  });

  it("does not force-disable the notes tab when every action is disabled", () => {
    h.areAllActionsDisabled.mockReturnValue(true);
    renderClaim();

    selectTab("notes");

    expect(h.setSectionDisabledState).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "notes" }),
    );
  });

  it("enables the notes tab while it is being edited", () => {
    h.editingSections = new Set(["notes"]);
    renderClaim();

    selectTab("notes");

    expect(h.setSectionDisabledState).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "notes" }),
      false,
    );
    expect(lastSection().currentMode).toBe("edit");
  });

  it("uses default disabled state for tabs that are not being edited", () => {
    renderClaim();

    selectTab("diagnosticData");

    expect(h.setSectionDisabledState).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "diagnosticData" }),
    );
    expect(lastSection().currentMode).toBe("view");
  });

  it("does not offer an edit handler for tabs other than notes", () => {
    renderClaim();

    expect(screen.queryByRole("button", { name: "edit-section" })).not.toBeInTheDocument();
    selectTab("diagnosticData");
    expect(screen.queryByRole("button", { name: "edit-section" })).not.toBeInTheDocument();
  });

  it("does not offer an edit handler for notes without editable actions", () => {
    renderClaim();

    selectTab("notes");

    expect(screen.queryByRole("button", { name: "edit-section" })).not.toBeInTheDocument();
  });

  it.each([
    ["section actions", { actions: [{ name: "save" }] }],
    ["area actions", { areas: [makeSimpleArea("notesArea", [{ name: "save" }])] }],
  ])("puts notes into edit mode through the edit handler with %s", (_label, overrides) => {
    h.formInit.tabs = [claimsTab(), makeTab("notes", overrides)];
    renderClaim();
    selectTab("notes");

    fireEvent.click(screen.getByRole("button", { name: "edit-section" }));

    const updater = h.setEditingSections.mock.calls.at(-1)?.[0];
    expect(updater(new Set(["other"]))).toEqual(new Set(["other", "notes"]));
  });

  it("keeps notes without any area actions read-only when areas exist but have none", () => {
    h.formInit.tabs = [claimsTab(), makeTab("notes", { areas: [makeSimpleArea("notesArea", [])] })];
    renderClaim();

    selectTab("notes");

    expect(screen.queryByRole("button", { name: "edit-section" })).not.toBeInTheDocument();
  });
});

// Runs the Validate action and completes the mutation the way react-query would,
// by invoking the onSuccess option captured from useUpdateClaimPrices.
async function validateSuccessfully(responseData: Record<string, unknown> = {}) {
  const before = h.updatePrices.mock.calls.length;
  clickAction("onValidate");
  await waitFor(() => expect(h.updatePrices.mock.calls).toHaveLength(before + 1));
  await act(async () => {
    await h.updatePricesOptions.onSuccess(responseData);
  });
  expect(h.captured.generic.actionCallbacks.arePricesValidated()).toBe(true);
}
