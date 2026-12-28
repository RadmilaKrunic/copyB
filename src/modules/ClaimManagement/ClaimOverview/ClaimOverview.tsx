import { useEffect, useState, useMemo, useCallback, useRef, useContext } from "react";
import { useParams } from "react-router-dom";
import { Tab } from "@bosch/react-frok";
import ScrollableTabNavigation from "components/ui/ScrollableTabNavigation/ScrollableTabNavigation";
import "../../JobManagement/JobOverview/JobOverview.scss";
import GenericSection from "components/generics/Section/GenericSection";
import GenericAction from "components/generics/Action/GenericAction";
import {
  convertAPIDataToFormValues,
  setSectionDisabledState,
  syncMaterialsWithForm,
} from "components/generics/utils";
import { GenericFormContext } from "components/generics/Form/GenericForm.context";
import Section from "components/generics/Section/GenericSection.types";
import Field from "components/generics/Field/GenericField.types";
import { Formik, Form, useFormikContext } from "formik";
import { useFormValidation } from "components/generics/Form/useFormValidation";
import { scrollToFirstError, scrollToTop } from "utils/scrollToError";
import { getApiErrorMessage } from "utils/getApiErrorMessage";
import { useTranslation } from "react-i18next";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useAnalytics,
  toClaimStatus,
  toFailureReason,
  FailureReason,
  toJobType,
  NoteContext,
  AnalyticsEventName,
  type ClaimContextPayload,
} from "@/analytics";
import { useBreadcrumbs } from "hooks/useBreadcrumbs";
import { postMessage } from "api/services/jobs/action";
import ClaimOverviewHeader from "./ClaimOverviewHeader/ClaimOverviewHeader";
import ClaimNoteModal from "./ClaimNoteModal/ClaimNoteModal";
import { useFormInitialization } from "hooks/useFormInitialization";
import { useActionWithValidation } from "hooks/useActionWithValidation";
import { useSectionEditing } from "hooks/useSectionEditing";
import {
  useClaimById,
  useUpdateClaimPrices,
  useRecalculateClaimPrices,
  useClaimRequestApproval,
} from "api/services/claims/hooks";
import { useResourceUIConfiguration } from "hooks/useUIConfiguration";
import { User } from "types/user.type";
import { useClaimDecisionPermissions } from "hooks/useClaimDecisionPermissions";
import { hasWarrantyOrProServiceItems, useDiagnosticsManager } from "hooks/useDiagnosticsManager";
import { useClaimMaterialsManager } from "hooks/useClaimMaterialsManager";
import { DiagnosticsContext } from "modules/JobManagement/JobOverview/DiagnosticsContext";
import { ClaimContext } from "./ClaimContext";
import {
  areAllActionsDisabled,
  ActionDependencyContext,
} from "components/generics/Action/actionDependency";
import ActivityIndicatorWithDelay from "../../../components/ui/ActivityIndicatorWithDelay/ActivityIndicatorWithDelay";
import AddSpecialMaterialModal from "modules/JobManagement/JobOverview/AddSpecialMaterialModal/AddSpecialMaterialModal";
import { SpecialMaterial } from "modules/JobManagement/JobOverview/AddSpecialMaterialModal/SpecialMeterialItem/SpecialMaterialItem";
import ExplosionDrawingModal from "modules/JobManagement/JobOverview/ExplosionDiagram/ExplosionDrawingModal";
import { PositionItem } from "modules/JobManagement/JobOverview/ExplosionDiagram/ExplosionDrawing.types";
import { MessagesContext } from "contexts/messagescontext";
import { ClaimItem } from "./Claims.types";
import {
  applyClaimRecalculation,
  CLAIM_VALIDATE_ACTION,
  findClaimRowIndex,
  getClaimFieldOriginalName,
  getClaimOverviewForm,
  getClaimRecalculationPayloadErrors,
  getClaimSparePartsAreas,
  getRecalculationErrorKeys,
  hasRecalculationErrors,
  makeFieldGetter,
  orderClaimAreasLikeDiagnostics,
  withClaimEditState,
  withClaimPriceSummaries,
  withClaimRecalculateActions,
  withClaimValidateMandatoryFields,
} from "./ClaimOverview.utils";
import {
  buildRecalculationChange,
  dropRejectedRecalculationChange,
  getMaterialFieldPath,
  getSummaryChangeServerValue,
  getTotalSummaryTypeValues,
  isPriceSummaryMissing,
  isRecalculationValueEmpty,
  mergeRecalculationChanges,
  type SentRecalculationChange,
  withZeroPriceSummary,
} from "modules/JobManagement/JobOverview/JobOverview.utils";
import { useFetchDefaultQuantities } from "api/services/prices/hooks";
import type { ResolveDefaultQuantities } from "api/services/prices/prices.types";
import { getBlockedClaimPositions } from "./claimPositionRestrictions";
import PurchaseDateModal from "components/ui/PurchaseDateModal/PurchaseDateModal";

const SPARE_PARTS_PREFIX = "claims_claimSpareParts#";
function FormikClaimSync({
  setCurrentActionType,
  setCurrentJobType,
}: {
  setCurrentActionType: (value: string | ((prev: string) => string)) => void;
  setCurrentJobType: (value: string | ((prev: string) => string)) => void;
}) {
  const { values } = useFormikContext<Record<string, unknown>>();
  const actionType = (values.actionType as string) || "";
  const jobType = (values.jobType as string) || "";

  useEffect(() => {
    setCurrentActionType(actionType);
  }, [actionType, setCurrentActionType]);

  useEffect(() => {
    setCurrentJobType(jobType);
  }, [jobType, setCurrentJobType]);

  return null;
}
export default function ClaimOverview() {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const queryClient = useQueryClient();
  const userData = queryClient.getQueryData<User>(["user"]);
  const { claimId } = useParams<{ claimId: string }>();
  // Every open loads the claim fresh, so a reopened claim builds its rows and prices exactly
  // like the first open instead of starting from the claim cached by an earlier visit.
  const { data: claimData, isLoading: loading, error } = useClaimById(claimId || "", { gcTime: 0 });
  // The claim's own countryCode determines which UI configuration to use, not the
  // user's currently selected/default country (a user can have claims across
  // multiple accessible countries).
  const {
    uiConfiguration,
    isLoading: isLoadingUIConfig,
    isError: isUIConfigError,
  } = useResourceUIConfiguration(claimData?.countryCode);
  // Claim row edits re-price the claim even when the UI config names no field actions for them.
  // The form setup renames sections, areas and fields in place: each open works on its own
  // copy, so the cached UI configuration stays as loaded.
  const claimOverviewForm = useMemo(
    () => withClaimRecalculateActions(getClaimOverviewForm(uiConfiguration)),
    [uiConfiguration],
  );
  const analytics = useAnalytics();
  const [isDeletingFile, setIsDeletingFile] = useState(false);
  const [isClaimNoteModalOpen, setIsClaimNoteModalOpen] = useState(false);
  const [claimNoteModalAction, setClaimNoteModalAction] = useState<string>("");
  const [isClaimEditMode, setIsClaimEditMode] = useState(false);
  const [isPurchaseDateModalOpen, setIsPurchaseDateModalOpen] = useState(false);
  const [isRefreshingPurchaseDate, setIsRefreshingPurchaseDate] = useState(false);
  const [showAddSpecialMaterialModal, setShowAddSpecialMaterialModal] = useState(false);
  const [isExplosionDrawingModalOpen, setIsExplosionDrawingModalOpen] = useState(false);
  const [claimFullData, setClaimFullData] = useState<ClaimItem | null>(null);
  // Last validate response had no price summary: show the total row with zeros.
  const [isZeroSummaryShown, setIsZeroSummaryShown] = useState(false);
  const [existingPartNumbersForModal, setExistingPartNumbersForModal] = useState<Set<string>>(
    new Set(),
  );

  const { setMessages } = useContext(MessagesContext);

  const validateClaimPricesMutation = useUpdateClaimPrices({
    onSuccess: async (data) => {
      // No summary in the response: the total row still shows, totalSummary selected, all 0.
      const claimPriceSummaryDetailed =
        data?.claimPriceSummaryDetailed as ClaimItem["claimPriceSummaryDetailed"];
      const isSummaryMissing = isPriceSummaryMissing(claimPriceSummaryDetailed);
      setIsZeroSummaryShown(isSummaryMissing);
      // The summary comes from the response only, never from the claim loaded before.
      const updated: ClaimItem = withZeroPriceSummary(
        { ...claimFullData, ...data, claimPriceSummaryDetailed },
        "claimPriceSummaryDetailed",
      );
      syncData(updated, allFields ?? []);
      if (isSummaryMissing) {
        const summaryTypeValues = getTotalSummaryTypeValues(allFields ?? []);
        setInitialFormValues((prev) => ({ ...prev, ...summaryTypeValues }));
      }

      if (hasRecalculationErrors(data)) {
        const errorKeys = getRecalculationErrorKeys(data);
        const errorText =
          errorKeys.length > 0
            ? `${t("priceNotAvailable")}: ${errorKeys.join(", ")}`
            : t("orderSimulationFailed");
        arePricesValidatedRef.current = false;
        hasClaimChangesRef.current = true;
        setArePricesValidated(false);
        setMessages((prev) => [...prev, { text: errorText, type: "error", duration: 8000 }]);
        scrollToTop();
        analytics.trackActionFailed({
          ...getClaimContext(),
          failedAction: AnalyticsEventName.CLAIM_PRICES_UPDATED,
          failureReason: FailureReason.SYSTEM_PROBLEM,
        });
        await queryClient.refetchQueries({ queryKey: ["claim", claimId] });
        return;
      }

      suppressDirtyRef.current = true;
      markAllValidated();
      arePricesValidatedRef.current = true;
      setArePricesValidated(true);
      hasClaimChangesRef.current = false;
      recalculatedPricesChangesRef.current = [];
      scrollToTop();
      setMessages((prev) => [
        ...prev,
        {
          text: t("claimPricesValidateSuccess"),
          type: "success",
          duration: 3000,
        },
      ]);

      analytics.trackClaimPricesUpdated(getClaimContext());
      await queryClient.refetchQueries({ queryKey: ["claim", claimId] });
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          text: getApiErrorMessage(error, t, "claimPricesValidateError"),
          type: "error",
          duration: 8000,
        },
      ]);
      arePricesValidatedRef.current = false;
      setArePricesValidated(false);
      scrollToTop();
      analytics.trackActionFailed({
        ...getClaimContext(),
        failedAction: AnalyticsEventName.CLAIM_PRICES_UPDATED,
        failureReason: toFailureReason(error),
      });
    },
  });
  // Recalculation re-prices the rows without saving: the response goes into the claim cache
  // (rows rebuild from it) and the claim stays unvalidated until Validate.
  const recalculateClaimPricesMutation = useRecalculateClaimPrices({
    onSuccess: (data) => {
      if (claimId) {
        queryClient.setQueryData<ClaimItem>(["claim", claimId], (prev) =>
          prev ? applyClaimRecalculation(prev, data) : prev,
        );
      }
      // The backend may reject an edit (e.g. a too-large total) and return the previous value:
      // that change must not be sent again with validate. Fields missing from the response map
      // to their current form value, so they never count as rejected.
      const sentChange = sentRecalculationChangeRef.current;
      sentRecalculationChangeRef.current = null;
      if (sentChange) {
        const responseValues = convertAPIDataToFormValues(
          data,
          allFields ?? [],
          formValuesRef.current,
        );
        recalculatedPricesChangesRef.current = dropRejectedRecalculationChange(
          recalculatedPricesChangesRef.current,
          sentChange,
          responseValues,
          data.claimPriceSummaryDetailed,
          data.materials,
        );
      }
      arePricesValidatedRef.current = false;
      hasClaimChangesRef.current = true;
      setArePricesValidated(false);

      if (hasRecalculationErrors(data)) {
        const errorKeys = getRecalculationErrorKeys(data);
        const errorText =
          errorKeys.length > 0
            ? `${t("priceNotAvailable")}: ${errorKeys.join(", ")}`
            : t("orderSimulationFailed");
        setMessages((prev) => [...prev, { text: errorText, type: "error", duration: 5000 }]);
        scrollToTop();
      }
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          text: getApiErrorMessage(error, t, "claimPricesRecalculateError"),
          type: "error",
          duration: 8000,
        },
      ]);
      sentRecalculationChangeRef.current = null;
      arePricesValidatedRef.current = false;
      setArePricesValidated(false);
      scrollToTop();
    },
  });
  const requestApprovalMutation = useClaimRequestApproval();
  const postMessageMutation = useMutation({
    mutationFn: postMessage,
    onSuccess: () => {
      const claimData = queryClient.getQueryData<{ jobId?: string }>(["claim", claimId]);
      const jobId = claimData?.jobId;
      if (jobId) {
        void queryClient.invalidateQueries({ queryKey: ["messages", jobId] });
      }
      // Analytics: claim note successfully saved.
      analytics.trackNoteAdded({
        noteContext: NoteContext.CLAIM,
        claimStatus: toClaimStatus(currentStatus),
      });
    },
    onError: (error) => {
      console.error("Failed to post message:", error);
      analytics.trackActionFailed({
        failedAction: AnalyticsEventName.NOTE_ADDED,
        failureReason: toFailureReason(error),
        claimStatus: toClaimStatus(currentStatus),
      });
    },
  });

  useBreadcrumbs([
    { label: t("claimList"), href: "/claim-list" },
    { label: claimId || "", href: "" },
  ]);

  const {
    initialFormValues,
    setInitialFormValues,
    allFields,
    setAllFields,
    mandatoryFields,
    tabs,
    setTabs,
  } = useFormInitialization(claimOverviewForm);

  const currentStatus = claimData?.claimStatus || "";
  const isClaimPending = currentStatus === "PENDING";
  // Stable per status (claimPositionRestrictions returns shared sets).
  const blockedPositions = getBlockedClaimPositions(currentStatus);
  const getClaimContext = useCallback(
    (): ClaimContextPayload => ({
      claimStatus: toClaimStatus(currentStatus),
      jobType: toJobType(claimData?.jobType),
    }),
    [currentStatus, claimData?.jobType],
  );

  const [selectedTab, setSelectedTab] = useState<string>("");
  const prevClaimDataRef = useRef<typeof claimData>(undefined);

  const [currentActionType, setCurrentActionType] = useState(
    (initialFormValues?.actionType as string) || "",
  );
  const [currentJobType, setCurrentJobType] = useState(
    (initialFormValues?.jobType as string) || "",
  );
  const [arePricesValidated, setArePricesValidated] = useState(false);
  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);
  // Ref mirror of arePricesValidated — not affected by markRowDirty resets from
  // child effects. Used by enableRequestApproval callback to avoid stale closures.
  const arePricesValidatedRef = useRef(false);
  // Tracks whether user has made changes since last successful validate.
  // Only a ref is needed — the value is read in callbacks (not in JSX render).
  const hasClaimChangesRef = useRef(false);
  // Row edits sent to recalculate since the last validate; validate sends them too
  // (same as job diagnostics), deduped per line + field.
  // A ref, not state: Validate clicked while a row field has focus runs on the render before
  // that field's blur records its edit, so state read in onValidateClaim would miss it.
  const recalculatedPricesChangesRef = useRef<Record<string, unknown>[]>([]);
  // The row edit last sent to recalculate; its response may reject it (see onSuccess).
  const sentRecalculationChangeRef = useRef<SentRecalculationChange | null>(null);
  // Marks recalculation errors on the row fields from outside the Formik render.
  const showFieldErrorsRef = useRef<((errors: Record<string, string>) => void) | null>(null);
  // summaryTypeOptions is owned here so genericFormContextValue can expose it to radioSourceCallbacks
  const [summaryTypeOptions, setSummaryTypeOptions] = useState<{ label: string; value: string }[]>([
    { value: "totalSummary", label: "totalSummary" },
  ]);

  const skipFormResetRef = useRef(false);
  const formValuesRef = useRef<Record<string, unknown>>({});
  const setFieldValueRef = useRef<((field: string, value: unknown) => void) | null>(null);
  // Prevents markRowDirty from dirtying hasClaimChanges right after a successful
  // validation — React effects in ClaimSparePartsRow fire synchronously on the
  // same render cycle when arePricesValidated flips to true (row collapse effect).
  const suppressDirtyRef = useRef(false);
  // Tracks per-part-number-field whether the currently selected spare part does
  // NOT belong to the tool (set by GenericField's autocomplete handler). Mirrors
  // JobOverview's sparePartNotBelongsToToolRef so ClaimSparePartsRow can restrict
  // WARRANTY/SERVICE_OFFERING type options the same way jobs do.
  const sparePartNotBelongsToToolRef = useRef<Record<string, boolean>>({});
  const disabledFieldsRef = useRef<Record<string, boolean>>({});

  const tabsReady = tabs.length > 0;

  // Default quantity of protected spare-parts rows (LA, FR, PC) comes from the backend.
  // Form values win; the claim's own values fill what the claim form does not show.
  const fetchDefaultQuantities = useFetchDefaultQuantities();
  const resolveDefaultQuantities = useCallback<ResolveDefaultQuantities>(
    (values) =>
      fetchDefaultQuantities({
        countryCode: claimData?.countryCode,
        ascId: claimData?.ascId,
        jobId: claimData?.jobId,
        actionType: values.actionType || claimData?.actionType,
        jobType: values.jobType || claimData?.jobType,
        faultCode: values.faultCode || claimData?.faultCode,
        faultCodeLabourQuantity:
          values.faultCodeLabourQuantity ?? claimData?.faultCodeLabourQuantity,
        exchangeReason: values.exchangeReason || claimData?.exchangeReason,
      }),
    [fetchDefaultQuantities, claimData],
  );

  const {
    materials,
    setMaterials,
    archivedMaterials,
    positionDropdownOptions,
    allowedPositions,
    automaticRows,
    addSpecialMaterialsAllowed,
    markAllValidated,
    markRowDirty: markRowDirtyInternal,
    discountBase,
    onAddRow: onAddSparePart,
    onDeleteRow,
    onDeleteArchivedRow,
    onRestoreRow,
    onAddMaterials: addMaterialsToForm,
    getExistingPartNumbers,
    forceRebuildRef: claimForceRebuildRef,
    hasSyncedRef: claimHasSyncedRef,
    rowsChangedVersion,
  } = useClaimMaterialsManager({
    claimId,
    claimMaterials: tabsReady ? claimData?.materials : undefined,
    claimArchivedMaterials: tabsReady ? claimData?.archivedMaterials : undefined,
    currentActionType,
    currentJobType,
    claimJobType: claimData?.jobType,
    claimStatus: currentStatus,
    tabs: tabs || [],
    setTabs,
    allFields,
    setAllFields,
    setInitialFormValues,
    skipFormResetRef,
    formValuesRef,
    arePricesValidated,
    setArePricesValidated,
    readOnly: !isClaimEditMode,
    resolveDefaultQuantities,
  });

  useEffect(() => {
    if (!claimData) return;
    // A copy: the cached claim is never changed.
    const claim = withClaimPriceSummaries(claimData);
    // Rows but no summary: show only the total row, all amounts 0.
    const hasMaterials = (claim.materials?.length ?? 0) > 0;
    if (hasMaterials && isPriceSummaryMissing(claim.claimPriceSummaryDetailed)) {
      setIsZeroSummaryShown(true);
      setClaimFullData(withZeroPriceSummary(claim, "claimPriceSummaryDetailed"));
      return;
    }
    setClaimFullData(claim);
  }, [claimData]);

  // Wrap markRowDirty to also flag that user has unsaved changes
  const markRowDirty = useCallback(
    (areaIndex: number) => {
      // Suppress all dirty signalling while we're in the post-validation flush
      // (React effects in ClaimSparePartsRow fire on the same cycle when
      // arePricesValidated flips to true for row collapse).
      if (suppressDirtyRef.current) return;
      markRowDirtyInternal(areaIndex);
      hasClaimChangesRef.current = true;
    },
    [markRowDirtyInternal],
  );

  // Populate the diagnosticData tab (read-only) from the job's diagnostic
  const [diagArePricesValidated, setDiagArePricesValidated] = useState(false);
  useDiagnosticsManager({
    diagnosticData: tabsReady ? claimData?.jobDiagnostic : undefined,
    currentActionType,
    currentJobType,
    tabs: tabs || [],
    setTabs,
    allFields,
    setAllFields,
    setInitialFormValues,
    skipFormResetRef,
    formValuesRef,
    arePricesValidated: diagArePricesValidated,
    setArePricesValidated: setDiagArePricesValidated,
    readOnly: true,
  });

  const claimMandatoryFields = useMemo(
    () => withClaimValidateMandatoryFields(mandatoryFields),
    [mandatoryFields],
  );

  const { validate, validateByAction, startValidation, stopValidation, setCurrentAction } =
    useFormValidation({
      allFields,
      mandatoryFieldsMap: claimMandatoryFields,
      sparePartNotBelongsToToolRef,
      disabledFieldsRef,
    });

  const visibleTabs = useMemo(() => {
    return tabs.filter((tab) => {
      return !tab.hiddenForStatuses?.includes(currentStatus);
    });
  }, [tabs, currentStatus]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !selectedTab) {
      const tabFromHash = globalThis.location.hash.substring(1);
      const initialTab =
        tabFromHash && visibleTabs.some((tab) => tab.name === tabFromHash)
          ? tabFromHash
          : visibleTabs[0].name;

      setSelectedTab(initialTab);
    }
  }, [visibleTabs, selectedTab]);

  useEffect(() => {
    setCurrentActionType((initialFormValues?.actionType as string) || "");
    setCurrentJobType((initialFormValues?.jobType as string) || "");
  }, [initialFormValues]);

  const { editingSections, setEditingSections } = useSectionEditing({
    tabs,
    allFields,
    setAllFields,
    assetsAccessories: [],
    setAssetsAccessories: () => {},
    jobFullData: claimData,
    setInitialFormValues,
  });
  const buildClaimPayload = useCallback(
    (formValues: Record<string, unknown>, claimData: ClaimItem): Record<string, unknown> => {
      const sparePartsAreas = getClaimSparePartsAreas(tabs);

      const updatedMaterials = sparePartsAreas.map((area, idx) => {
        const get = makeFieldGetter(area.fields, formValues);

        // Rows and areas share the same order; pairing by `claimData.materials[idx]` breaks
        // after a delete (the next row would take the deleted row's original).
        const original = materials[idx]?.sourceMaterial;

        return {
          ...original,
          position: (get("diagnosticPosition") as string) ?? original?.position ?? "",
          partNumber: (get("diagnosticPartNumber") as string) ?? original?.partNumber ?? "",
          description: (get("diagnosticDescription") as string) ?? original?.description ?? "",
          jobType: (get("diagnosticType") as string) ?? original?.jobType ?? "",
          quantity: Number(get("diagnosticQuantity") ?? original?.quantity ?? 1),
          order: Number(get("diagnosticOrder") ?? original?.order ?? idx + 1),
          isPriceSetManually: false,
          price: {
            unitPrice: Number(get("diagnosticUnitPrice") ?? 0),
            suggestedNetPrice: Number(get("diagnosticSuggestedNetPrice") ?? 0),
            netAmount: Number(get("diagnosticNetAmount") ?? 0),
            tax: Number(get("diagnosticTax") ?? original?.price?.tax ?? 0),
            taxAmount: Number(get("diagnosticTaxAmount") ?? 0),
            grossAmount: Number(get("diagnosticGrossAmount") ?? 0),
            discount: original?.price?.discount ?? 0,
            totalAmount: Number(get("diagnosticTotalAmount") ?? 0),
          },
        };
      });

      const sortedMaterials = updatedMaterials.toSorted(
        (a, b) => Number(a.order ?? 0) - Number(b.order ?? 0),
      );
      const jobDiagnostic = claimData.jobDiagnostic;
      if (!jobDiagnostic?.priceSummary && jobDiagnostic?.priceSummaryDetailed?.total) {
        jobDiagnostic.priceSummary = jobDiagnostic.priceSummaryDetailed.total;
      }
      // Send full claim payload
      const payload = {
        id: claimData.id,
        jobId: claimData.jobId,
        ascId: claimData.ascId,
        customerId: claimData.customerId,
        ascName: claimData.ascName,
        diagnosticId: claimData.diagnosticId,
        countryCode: claimData.countryCode,
        actionType: claimData.actionType,
        jobType: claimData.jobType,
        typeOfUsage: claimData.typeOfUsage,
        faultCode: claimData.faultCode,
        faultCodeDescription: claimData.faultCodeDescription,
        faultCodeLabourQuantity: claimData.faultCodeLabourQuantity,
        exchangeReason: claimData.exchangeReason,
        claimStatus: claimData.claimStatus,
        claimNotes: claimData.claimNotes,
        customer: claimData.customer,
        job: claimData.job,
        materials: sortedMaterials,
        archivedMaterials: archivedMaterials.filter((m) => Boolean(m.partNumber)),
        claimPriceSummary: claimData.claimPriceSummaryDetailed?.total,
        claimPriceSummaryDetailed: claimData.claimPriceSummaryDetailed,
        jobDiagnostic: jobDiagnostic,
      };
      return payload;
    },
    [tabs, materials, archivedMaterials],
  );
  const onCancelNewNote = useCallback(
    (
      formValues?: Record<string, unknown>,
      helpers?: { setFieldValue: (field: string, value: unknown) => void },
    ) => {
      if (helpers?.setFieldValue) {
        helpers.setFieldValue("note", "");
      }

      setEditingSections((prev) => {
        const newSet = new Set(prev);
        newSet.delete("notes");
        return newSet;
      });
    },
    [setEditingSections],
  );

  // Validate sends only the spare-parts rows from the form, so it checks only those rows.
  // The read-only diagnosticData tab has fields with the same names (position, type, ...).
  const validateClaimByAction = useCallback(
    (actionName: string, values: Record<string, unknown>) => {
      const errors = validateByAction(actionName, values);
      if (actionName !== CLAIM_VALIDATE_ACTION) return errors;
      return getClaimRecalculationPayloadErrors(getClaimSparePartsAreas(tabs), errors);
    },
    [validateByAction, tabs],
  );

  const handleActionWithValidation = useActionWithValidation({
    allFields,
    validateByAction: validateClaimByAction,
    startValidation,
    stopValidation,
    setCurrentAction,
  });

  const onSaveNewNote = useCallback(
    async (
      formValues?: Record<string, unknown>,
      helpers?: {
        setFieldValue: (field: string, value: unknown) => void;
        setErrors: (errors: Record<string, unknown>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, unknown>>;
      },
    ) => {
      if (!claimData?.jobId || !formValues || !helpers) return;

      await handleActionWithValidation("onSaveNewNote", formValues, helpers, () => {
        const noteValue = (formValues.note as string)?.trim() || "";
        if (!noteValue) return;

        const messageData = {
          jobId: claimData?.jobId || "",
          claimId: claimId || null,
          messageId: null,
          messageType: "GENERAL_CLAIM" as const,
          decision: null,
          message: noteValue,
        };

        postMessageMutation.mutate(messageData);
        onCancelNewNote(formValues, helpers);
      });
    },
    [claimData?.jobId, claimId, handleActionWithValidation, postMessageMutation, onCancelNewNote],
  );

  const onValidateClaim = useCallback(
    async (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: Record<string, unknown>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, unknown>>;
        setFieldValue: (field: string, value: unknown) => void;
      },
    ) => {
      if (!claimId || !allFields || !claimData) return;
      const payload = buildClaimPayload(formValues, claimFullData || {});
      payload.changes = recalculatedPricesChangesRef.current;
      claimForceRebuildRef.current = true;
      skipFormResetRef.current = true;

      claimHasSyncedRef.current = false;
      if (helpers) {
        await handleActionWithValidation(CLAIM_VALIDATE_ACTION, formValues, helpers, () =>
          validateClaimPricesMutation.mutate({ claimId, payload }),
        );
      } else {
        validateClaimPricesMutation.mutate({ claimId, payload });
      }
    },
    [
      claimId,
      allFields,
      claimData,
      buildClaimPayload,
      claimFullData,
      claimForceRebuildRef,
      claimHasSyncedRef,
      handleActionWithValidation,
      validateClaimPricesMutation,
    ],
  );

  const isClaimPricingPending =
    validateClaimPricesMutation.isPending || recalculateClaimPricesMutation.isPending;

  // Sends the claim prices payload plus `changes` to recalculate. The row rebuild flags are
  // the same as validate's: rows rebuild from the re-priced materials.
  const recalculateClaimPrices = useCallback(
    (formValues: Record<string, unknown>, changes: Record<string, unknown>[]) => {
      if (!claimId) return;
      const payload = buildClaimPayload(formValues, claimFullData || {});
      payload.changes = changes;
      claimForceRebuildRef.current = true;
      skipFormResetRef.current = true;
      claimHasSyncedRef.current = false;
      recalculateClaimPricesMutation.mutate({ claimId, payload });
    },
    [
      claimId,
      buildClaimPayload,
      claimFullData,
      claimForceRebuildRef,
      claimHasSyncedRef,
      recalculateClaimPricesMutation,
    ],
  );

  // Field action (`onBlur` / `onValueChange` = "onRecalculatePrices") on a claim spare-parts
  // row, same rules as job diagnostics: skip empty values and rows without a line id, block
  // and mark an invalid row payload, keep the change for validate.
  const onRecalculatePrices = useCallback(
    (fieldName: string, value: unknown) => {
      if (isClaimPricingPending || !allFields || !claimData) return;
      const field = allFields.find((f) => f.name === fieldName);
      if (!field) return;
      // Any row change marks prices not validated (Request Approval waits), also when it is not
      // recalculated: a cleared field (e.g. type back to "Select") or an invalid row (e.g. a part
      // number the search does not find). A cleared field's own error shows right away.
      arePricesValidatedRef.current = false;
      hasClaimChangesRef.current = true;
      setArePricesValidated(false);
      if (isRecalculationValueEmpty(value)) {
        const fieldError = validateByAction(CLAIM_VALIDATE_ACTION, {
          ...formValuesRef.current,
          [fieldName]: value,
        })[fieldName];
        if (fieldError) showFieldErrorsRef.current?.({ [fieldName]: fieldError });
        return;
      }
      const originalName = getClaimFieldOriginalName(field);
      const isSummary = originalName.endsWith("Material");
      const sparePartsAreas = getClaimSparePartsAreas(tabs);
      const rowIndex = findClaimRowIndex(sparePartsAreas, fieldName);
      const lineId = rowIndex >= 0 ? (materials[rowIndex]?.sourceMaterial?.id ?? "") : "";
      if (!lineId && !isSummary) return;

      const formValues = formValuesRef.current;
      const payloadErrors = getClaimRecalculationPayloadErrors(
        sparePartsAreas,
        validateByAction(CLAIM_VALIDATE_ACTION, formValues),
      );
      if (Object.keys(payloadErrors).length > 0) {
        showFieldErrorsRef.current?.(payloadErrors);
        scrollToFirstError(Object.keys(payloadErrors));
        return;
      }
      const changes = [buildRecalculationChange(originalName, lineId, value)];
      recalculatedPricesChangesRef.current = mergeRecalculationChanges(
        recalculatedPricesChangesRef.current,
        changes,
      );
      sentRecalculationChangeRef.current = {
        fieldName,
        change: changes[0],
        // Server summary before a summary edit: tells a rejected edit from a rounded one.
        previousValue: getSummaryChangeServerValue(changes[0], claimData.claimPriceSummaryDetailed),
        materialPath: getMaterialFieldPath(field),
      };
      recalculateClaimPrices(formValues, changes);
    },
    [
      isClaimPricingPending,
      allFields,
      claimData,
      tabs,
      materials,
      validateByAction,
      setArePricesValidated,
      recalculateClaimPrices,
    ],
  );

  // Deleting a claim spare-parts row or restoring one from archived re-prices the claim through
  // recalculate with an empty `changes` list (as job diagnostics do), never through the prices
  // (validate) PUT. It runs on the settled rows (rowsChangedVersion bumps once they settle).
  // An invalid row payload is skipped without showing errors; Validate reports them.
  const onRecalculateClaimPricesAfterRowsChange = useCallback(
    (formValues: Record<string, unknown>) => {
      if (!allFields || !claimData || isClaimPricingPending) return;
      const payloadErrors = getClaimRecalculationPayloadErrors(
        getClaimSparePartsAreas(tabs),
        validateByAction(CLAIM_VALIDATE_ACTION, formValues),
      );
      if (Object.keys(payloadErrors).length > 0) return;
      sentRecalculationChangeRef.current = null;
      recalculateClaimPrices(formValues, []);
    },
    [allFields, claimData, isClaimPricingPending, tabs, validateByAction, recalculateClaimPrices],
  );

  const handledRowsChangedVersionRef = useRef(0);
  useEffect(() => {
    if (rowsChangedVersion === handledRowsChangedVersionRef.current) return;
    handledRowsChangedVersionRef.current = rowsChangedVersion;
    onRecalculateClaimPricesAfterRowsChange(initialFormValues);
  }, [rowsChangedVersion, initialFormValues, onRecalculateClaimPricesAfterRowsChange]);

  const onRequestApproval = useCallback(
    async (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: Record<string, unknown>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, unknown>>;
        setFieldValue: (field: string, value: unknown) => void;
      },
    ) => {
      if (!claimId) return;
      if (isRefreshingPurchaseDate) return;

      await handleActionWithValidation("onRequestApproval", formValues, helpers, async () => {
        const hasWarrantyOrProServiceItem = hasWarrantyOrProServiceItems(
          getClaimSparePartsAreas(tabs).flatMap((area) => area.fields),
          formValues,
        );

        if (
          currentStatus === "REVISED" &&
          hasWarrantyOrProServiceItem &&
          !claimData?.job?.asset?.purchaseDate?.trim()
        ) {
          scrollToTop();
          setMessages((prev) => [
            ...prev,
            { text: t("claimPurchaseDateRequired"), type: "error", duration: 6000 },
          ]);
          if (claimData?.jobId) setIsPurchaseDateModalOpen(true);
          return;
        }

        if (hasWarrantyOrProServiceItem) {
          let errorMessage: string | undefined;
          const jobActionType = claimFullData?.jobType;
          const isExchangeAction =
            jobActionType === "NEW_TOOL_EXCHANGE" ||
            jobActionType === "SPARE_PARTS_EXCHANGE" ||
            jobActionType === "ACCESSORIES_EXCHANGE";

          const hasProductPhoto = claimData?.job?.asset?.attachments?.some(
            (file) => file?.type === "PRODUCT_PHOTO",
          );
          const serialNumber = claimData?.job?.asset?.serialNumber;

          const isProductPhotoMissing =
            (isExchangeAction || serialNumber === "999") && !hasProductPhoto;

          const hasInvoiceAttachment = claimData?.job?.asset?.attachments?.some(
            (file) => file?.type?.toLowerCase() === "invoice",
          );

          if (isProductPhotoMissing && !hasInvoiceAttachment) {
            errorMessage = "errorMissingProductPhotoAndInvoice";
          } else if (isProductPhotoMissing) {
            errorMessage = "errorMissingProductPhoto";
          } else if (!hasInvoiceAttachment) {
            errorMessage = "InvoiceWarrantyValidation";
          }

          if (errorMessage) {
            scrollToTop();
            setMessages((prev) => [
              ...prev,
              {
                text: t(errorMessage),
                type: "error",
                duration: 6000,
              },
            ]);
            setSelectedTab("documents");
            return;
          }
        }

        try {
          await requestApprovalMutation.mutateAsync({ claimId, jobId: claimData?.jobId });
          scrollToTop();
          setMessages((prev) => [
            ...prev,
            { text: t("claimRequestApprovalSuccess"), type: "success", duration: 3000 },
          ]);
          analytics.trackClaimApprovalRequested(getClaimContext());
        } catch (error) {
          scrollToTop();
          setMessages((prev) => [
            ...prev,
            { text: t("claimRequestApprovalError"), type: "error", duration: 3000 },
          ]);
          analytics.trackActionFailed({
            ...getClaimContext(),
            failedAction: AnalyticsEventName.CLAIM_APPROVAL_REQUESTED,
            failureReason: toFailureReason(error),
          });
        }
      });
    },
    [
      claimId,
      currentStatus,
      isRefreshingPurchaseDate,
      handleActionWithValidation,
      tabs,
      claimFullData?.jobType,
      claimData?.job?.asset?.attachments,
      claimData?.job?.asset?.purchaseDate,
      claimData?.jobId,
      setMessages,
      t,
      analytics,
      getClaimContext,
      requestApprovalMutation,
      claimData?.job?.asset?.serialNumber,
    ],
  );

  const onAddSpecialMaterials = useCallback(
    (formValues: Record<string, unknown>) => {
      if (!addSpecialMaterialsAllowed) return;
      setExistingPartNumbersForModal(getExistingPartNumbers(formValues));
      setShowAddSpecialMaterialModal(true);
    },
    [addSpecialMaterialsAllowed, getExistingPartNumbers],
  );

  const handleAddSpecialMaterials = useCallback(
    (items: SpecialMaterial[]) => {
      addMaterialsToForm(
        items.map((item) => ({
          partNumber: item.partNumber,
          description: item.partName,
          unitPrice: null,
          origin: "specialMaterial" as const,
        })),
      );
      hasClaimChangesRef.current = true;
      arePricesValidatedRef.current = false;
    },
    [addMaterialsToForm],
  );

  const handleExplosionDrawingSubmit = useCallback(
    (positions: PositionItem[]) => {
      // Rows added from the explosion drawing / product details default to
      // WARRANTY (per PTBASS product requirement), not the claim's jobType.
      addMaterialsToForm(
        positions
          .filter((p) => p.partNumber)
          .map((p) => ({
            position: "SP",
            partNumber: p.partNumber,
            description: p.partName,
            type: "WARRANTY",
            quantity: p.quantity,
            unitPrice: null,
            origin: "explosionDrawing" as const,
          })),
      );
      hasClaimChangesRef.current = true;
      arePricesValidatedRef.current = false;
    },
    [addMaterialsToForm],
  );

  const onProductDetails = useCallback(() => {
    const updatedMaterials = syncMaterialsWithForm(
      materials,
      formValuesRef.current ?? {},
      SPARE_PARTS_PREFIX,
    );
    setMaterials(updatedMaterials);
    setIsExplosionDrawingModalOpen(true);
  }, [materials, setMaterials]);

  // Parts picked from the explosion drawing are confirmed to belong to the
  useEffect(() => {
    if (materials.length === 0) return;

    const claimsTab = tabs.find((t) => t.name === "claims");
    const sparePartsAreas = (claimsTab?.areas ?? []).filter(
      (a) =>
        a.isMultiple &&
        a.name.includes("claimSpareParts") &&
        !a.name.includes("claimArchivedSpareParts"),
    );

    materials.forEach((material, index) => {
      if (material.origin !== "explosionDrawing") return;

      const area = sparePartsAreas[index];
      const fieldName = area?.fields.find((f) => f.subtype === "diagnosticPartNumber")?.name;
      if (!fieldName) return;

      sparePartNotBelongsToToolRef.current[fieldName] = false;
    });
  }, [tabs, materials]);

  const enableAddingSparePart = useCallback(() => {
    if (allowedPositions.length === 0) return false;
    const positionFields = (allFields ?? []).filter((f) => f.subtype === "diagnosticPosition");
    const positionCounts: Record<string, number> = {};
    positionFields.forEach((f) => {
      const val = formValuesRef.current[f.name] as string;
      if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
    });
    return allowedPositions.some(
      (p) => !blockedPositions.has(p.position) && (positionCounts[p.position] ?? 0) < p.maxCount,
    );
  }, [allowedPositions, blockedPositions, allFields]);

  const enableAddingSpecialMaterials = useCallback(
    () => addSpecialMaterialsAllowed,
    [addSpecialMaterialsAllowed],
  );

  const enableProductDetails = useCallback(() => {
    const spPosition = allowedPositions.find((p) => p.position === "SP");
    if (!spPosition) return false;
    const positionFields = (allFields ?? []).filter((f) => f.subtype === "diagnosticPosition");
    const spCount = positionFields.filter(
      (f) => (formValuesRef.current[f.name] as string) === "SP",
    ).length;
    return spCount < spPosition.maxCount;
  }, [allowedPositions, allFields]);

  // Validate is disabled while the request is in flight and after a successful validate until the
  // next edit. The refs hold the latest values; isPending in the deps re-renders the buttons.
  const isValidatingPrices = validateClaimPricesMutation.isPending;
  const enableValidate = useCallback(
    () => !isValidatingPrices && !(arePricesValidatedRef.current && !hasClaimChangesRef.current),
    [isValidatingPrices],
  );

  // arePricesValidated for requestApproval: validated AND no pending changes
  // Use refs so the callback reads the latest values even if state hasn't re-rendered yet
  const claimPricesValidated = useCallback(
    () => arePricesValidatedRef.current && !hasClaimChangesRef.current && !isRefreshingPurchaseDate,
    [isRefreshingPurchaseDate],
  );

  const handleGenericAction = useCallback(
    (
      actionName: string,
      formValues: unknown,
      helpers: {
        setErrors: (errors: unknown) => void;
        setTouched: (touched: unknown) => void;
        setFieldValue: (field: string, value: unknown) => void;
      },
    ) => {
      const values = formValues as Record<string, unknown>;

      const actionHelpers = {
        setFieldValue: helpers.setFieldValue,
        setErrors: helpers.setErrors,
        setTouched: helpers.setTouched as (
          touched: Record<string, boolean>,
        ) => Promise<void | Record<string, string>>,
      };

      const actionMap: Record<string, () => void> = {
        onSaveNewNote: () => {
          void onSaveNewNote(values, actionHelpers);
        },
        onCancelNewNote: () => onCancelNewNote(values, actionHelpers),
        onRevise: () => {
          setClaimNoteModalAction("Revise");
          setIsClaimNoteModalOpen(true);
        },
        onReject: () => {
          setClaimNoteModalAction("Reject");
          setIsClaimNoteModalOpen(true);
        },
        onApprove: () => {
          setClaimNoteModalAction("Approve");
          setIsClaimNoteModalOpen(true);
        },
        onEditClaim: () => setIsClaimEditMode(true),
        onAddRow: () => {
          onAddSparePart(values);
          hasClaimChangesRef.current = true;
          arePricesValidatedRef.current = false;
        },
        onAddSpecialMaterials: () => {
          onAddSpecialMaterials(values);
          // hasClaimChangesRef is set in handleAddSpecialMaterials after modal confirm
        },
        onProductDetails: () => onProductDetails(),
        onValidate: () => {
          void onValidateClaim(values, actionHelpers);
        },
        onRequestApproval: () => {
          void onRequestApproval(values, actionHelpers);
        },
      };

      const action = actionMap[actionName];
      if (action) {
        action();
      }
    },
    [
      onSaveNewNote,
      onCancelNewNote,
      onAddSparePart,
      onAddSpecialMaterials,
      onProductDetails,
      onValidateClaim,
      onRequestApproval,
    ],
  );

  const { canChangeClaimDecision } = useClaimDecisionPermissions(currentStatus);

  const genericFormContextValue = useMemo(
    () => ({
      allFields: allFields || [],
      setAllFields: (value: React.SetStateAction<Field[]>) => {
        if (typeof value === "function") {
          setAllFields((prev) => value(prev || []));
        } else {
          setAllFields(value);
        }
      },
      mandatoryFields,
      setMandatoryFields: () => {},
      actionCallbacks: {
        onSaveNewNote,
        onCancelNewNote,
        canChangeClaimDecision,
        onSummaryDiscountChange: () => {},
        onSummaryTotalAmountChange: () => {},
        onRecalculatePrices: (fieldName: unknown, value: unknown) => {
          if (typeof fieldName === "string") onRecalculatePrices(fieldName, value);
        },
        onEditClaim: () => setIsClaimEditMode(true),
        onAddRow: (formValues: unknown) => onAddSparePart(formValues as Record<string, unknown>),
        onAddSpecialMaterials: (formValues: unknown) =>
          onAddSpecialMaterials(formValues as Record<string, unknown>),
        onProductDetails: () => onProductDetails(),
        onValidate: (formValues: unknown, helpers: unknown) => {
          void onValidateClaim(
            formValues as Record<string, unknown>,
            helpers as Parameters<typeof onValidateClaim>[1],
          );
        },
        onRequestApproval: (formValues: unknown, helpers: unknown) => {
          void onRequestApproval(
            formValues as Record<string, unknown>,
            helpers as Parameters<typeof onRequestApproval>[1],
          );
        },
        arePricesValidated: claimPricesValidated,
        enableRequestApproval: claimPricesValidated,
        enableValidate,
        enableAddingSparePart,
        enableAddingSpecialMaterials,
        enableProductDetails,
      },
      radioSourceCallbacks: {
        getRadioButtonsForSummaryType: () => summaryTypeOptions,
      },
      sparePartNotBelongsToTool: sparePartNotBelongsToToolRef,
      disabledFields: disabledFieldsRef,
      onDeleteStart: () => setIsDeletingFile(true),
      onDeleteEnd: () => setIsDeletingFile(false),
      resolveDefaultQuantities,
      // Claim rows apply the claim rule on position change (quantity, LA/FR autofill).
      allowedPositions,
    }),
    [
      resolveDefaultQuantities,
      allowedPositions,
      allFields,
      setAllFields,
      mandatoryFields,
      onSaveNewNote,
      onCancelNewNote,
      canChangeClaimDecision,
      onAddSparePart,
      onAddSpecialMaterials,
      onProductDetails,
      onValidateClaim,
      onRequestApproval,
      onRecalculatePrices,
      claimPricesValidated,
      enableValidate,
      enableAddingSparePart,
      enableAddingSpecialMaterials,
      enableProductDetails,
      summaryTypeOptions,
    ],
  );

  // ── DiagnosticsContext for the read-only diagnosticData tab ────────────────
  // SparePartsArea / SparePartsRow rendered inside diagnosticData tab consume
  // DiagnosticsContext.  All values are read-only stubs; the tab is never editable.
  const diagContextValue = useMemo(
    () => ({
      materials: [],
      priceSummaryDetailedByJobType: [],
      setMaterials: () => {},
      setPriceSummaryDetailedByJobType: () => {},
      onAddRow: () => {},
      onAddMaterials: () => {},
      onDeleteRow: () => {},
      onRestoreRow: () => {},
      addSpecialMaterialsAllowed: false,
      positionDropdownOptions: [],
      allowedPositions: [],
      getExistingPartNumbers: () => new Set<string>(),
      arePricesValidated: false,
      setArePricesValidated: () => {},
      hasPricesPopulated: false,
      markAllValidated: () => {},
      markRowDirty: () => {},
      summaryTypeOptions: [{ value: "totalSummary", label: "totalSummary" }],
      setSummaryTypeOptions: () => {},
      isArchivedExpanded: false,
      setIsArchivedExpanded: () => {},
      canArchiveOnDelete: false,
      discountBase,
      automaticRows: [],
      apiMaterialsLoaded: false,
      apiMaterialsEmpty: false,
      hasExistingDiagnostic: false,
      isValidating: false,
    }),
    [discountBase],
  );

  // ── ClaimContext for the editable claims tab ────────────────────────────────
  const noop = useCallback(() => {}, []);

  const claimOnDeleteRow = useCallback(
    (areaName: string) => {
      onDeleteRow(areaName);
      hasClaimChangesRef.current = true;
      arePricesValidatedRef.current = false;
    },
    [onDeleteRow],
  );

  const claimOnRestoreRow = useCallback(
    (areaName: string) => {
      onRestoreRow(areaName);
      hasClaimChangesRef.current = true;
      arePricesValidatedRef.current = false;
    },
    [onRestoreRow],
  );

  const claimContextValue = useMemo(
    () => ({
      materials,
      setMaterials,
      onAddRow: isClaimEditMode ? onAddSparePart : noop,
      onAddMaterials: isClaimEditMode ? addMaterialsToForm : noop,
      onDeleteRow: isClaimEditMode ? claimOnDeleteRow : noop,
      onDeleteArchivedRow: isClaimEditMode ? onDeleteArchivedRow : noop,
      onRestoreRow: isClaimEditMode ? claimOnRestoreRow : noop,
      addSpecialMaterialsAllowed,
      positionDropdownOptions,
      allowedPositions,
      blockedPositions,
      automaticRows,
      getExistingPartNumbers,
      arePricesValidated,
      setArePricesValidated,
      hasPricesPopulated:
        isZeroSummaryShown ||
        materials.some(
          (m) =>
            m.unitPrice !== 0 || m.netAmount !== 0 || m.grossAmount !== 0 || m.totalAmount !== 0,
        ),
      markAllValidated,
      markRowDirty,
      priceSummaryDetailedByJobType: claimFullData?.claimPriceSummaryDetailed?.byJobType ?? [],
      summaryTypeOptions,
      setSummaryTypeOptions,
      discountBase,
      canDeleteRows: isClaimEditMode && currentStatus === "REVISED",
      archivedMaterials,
      isArchivedExpanded,
      setIsArchivedExpanded,
      isClaimPending,
      isValidating: isClaimPricingPending,
    }),
    [
      materials,
      setMaterials,
      isClaimEditMode,
      currentStatus,
      noop,
      claimOnDeleteRow,
      claimOnRestoreRow,
      onDeleteArchivedRow,
      onAddSparePart,
      addMaterialsToForm,
      addSpecialMaterialsAllowed,
      positionDropdownOptions,
      allowedPositions,
      blockedPositions,
      automaticRows,
      getExistingPartNumbers,
      arePricesValidated,
      isZeroSummaryShown,
      claimFullData?.claimPriceSummaryDetailed?.byJobType,
      markAllValidated,
      markRowDirty,
      summaryTypeOptions,
      discountBase,
      archivedMaterials,
      isArchivedExpanded,
      setIsArchivedExpanded,
      isClaimPending,
      isClaimPricingPending,
    ],
  );

  // Auto-expand archived section when items are added
  useEffect(() => {
    if (archivedMaterials?.length > 0) {
      setIsArchivedExpanded(true);
    }
  }, [archivedMaterials?.length]);

  useEffect(() => {
    setFieldValueRef.current?.("discountBase", discountBase);
  }, [discountBase]);

  const buildFaultCodeDropdowns = useCallback((values: Record<string, unknown>) => {
    const faultCode = values.faultCode as string;
    if (faultCode) {
      values.faultCodeDropdown = faultCode;
    }
    const claimFaultCode = values.claimFaultCode as string;
    if (claimFaultCode) {
      values.claimFaultCodeDropdown = claimFaultCode;
    }
  }, []);

  const syncData = useCallback(
    (claimFullData: ClaimItem, allFields?: Field[]) => {
      const dataMapped = convertAPIDataToFormValues(
        claimFullData,
        allFields || [],
        formValuesRef.current,
      );
      dataMapped.discountBase = discountBase;
      buildFaultCodeDropdowns(dataMapped);
      const skipFormReset = skipFormResetRef.current;
      const valuesToMerge = skipFormReset
        ? Object.fromEntries(Object.entries(dataMapped).filter(([key]) => !key.includes("#")))
        : dataMapped;
      setInitialFormValues((prev) => ({
        ...prev,
        ...valuesToMerge,
      }));
      skipFormResetRef.current = false;
    },
    [discountBase, setInitialFormValues, buildFaultCodeDropdowns],
  );
  useEffect(() => {
    const claimDataChanged = claimFullData !== prevClaimDataRef.current;

    if (claimDataChanged && claimFullData && allFields && allFields.length > 0) {
      syncData(claimFullData, allFields || undefined);
      prevClaimDataRef.current = claimFullData;
    } else {
      skipFormResetRef.current = false;
    }
  }, [claimFullData, allFields, setInitialFormValues, discountBase, syncData]);

  if (loading || isLoadingUIConfig) {
    return (
      <div className="loading-container">
        <ActivityIndicatorWithDelay delay={1000} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {t("error")}: {error?.message}
      </div>
    );
  }

  if (isUIConfigError) {
    return <div>{t("error")}</div>;
  }

  if (!claimData) {
    return <div>{t("noClaimFound")}</div>;
  }

  const sectionHasEditableActions = (section: Section): boolean => {
    if (section.actions && section.actions.length > 0) {
      return true;
    }
    return section.areas.some((area) => area.actions && area.actions.length > 0);
  };

  const handleEdit = (sectionName?: string) => {
    if (!sectionName) return;

    if (sectionName !== "notes") return;

    setEditingSections((prev) => {
      const newSet = new Set(prev);
      newSet.add(sectionName);
      return newSet;
    });
  };

  const renderTabContent = (isFormReadOnly: boolean) => {
    return (
      <section>
        {visibleTabs
          .filter((tab) => tab.name === selectedTab)
          .map((tab) => {
            const isEditing = editingSections.has(tab.name);
            const isNotesTab = tab.name === "notes";
            const isClaimsTab = tab.name === "claims";

            let tabWithDisabledState;
            if (isClaimsTab) {
              // Always keep section.isDisabled = false so GenericAction (editClaim button) renders.
              // View mode disables every field. Edit mode, like the job diagnostic tab, opens only
              // the spare-part rows; claim data and summary keep their UI-config (disabled) state.
              const sectionWithFields = isClaimEditMode
                ? withClaimEditState(tab)
                : setSectionDisabledState(tab, true);

              tabWithDisabledState = {
                ...sectionWithFields,
                isDisabled: false,
                areas: orderClaimAreasLikeDiagnostics(sectionWithFields.areas),
              };
            } else if (isFormReadOnly && !isNotesTab) {
              tabWithDisabledState = setSectionDisabledState(tab, true);
            } else if (isEditing) {
              tabWithDisabledState = setSectionDisabledState(tab, false);
            } else {
              tabWithDisabledState = setSectionDisabledState(tab);
            }

            const currentMode: "view" | "edit" =
              (isClaimsTab && isClaimEditMode) || isEditing ? "edit" : "view";

            const canEdit = tab.name === "notes";
            const onEditHandler =
              canEdit && sectionHasEditableActions(tab) ? () => handleEdit(tab.name) : undefined;

            return (
              <GenericSection
                key={tab.name}
                section={tabWithDisabledState}
                onEdit={onEditHandler}
                currentMode={currentMode}
                currentStatus={currentStatus}
              />
            );
          })}
      </section>
    );
  };

  return (
    <div>
      <ClaimOverviewHeader />
      <ClaimNoteModal
        action={claimNoteModalAction}
        claimId={claimId}
        jobId={claimFullData?.jobId}
        isOpen={isClaimNoteModalOpen}
        setIsOpen={setIsClaimNoteModalOpen}
      />
      {isPurchaseDateModalOpen && claimData.jobId && (
        <PurchaseDateModal
          jobId={claimData.jobId}
          isOpen
          onClose={() => setIsPurchaseDateModalOpen(false)}
          manufacturedDate={claimData.job?.asset?.manufacturedDate}
          purpose="claim"
          onSaved={() => {
            setIsRefreshingPurchaseDate(true);
            void queryClient
              .invalidateQueries({ queryKey: ["claim", claimId] }, { throwOnError: true })
              .catch((error: unknown) => {
                setMessages((prev) => [
                  ...prev,
                  {
                    text: getApiErrorMessage(error, t, "claimRefreshError"),
                    type: "error",
                    duration: 8000,
                  },
                ]);
              })
              .finally(() => setIsRefreshingPurchaseDate(false));
          }}
        />
      )}
      <AddSpecialMaterialModal
        jobId={claimFullData?.jobId}
        isOpen={showAddSpecialMaterialModal}
        setIsOpen={setShowAddSpecialMaterialModal}
        onAddMaterials={handleAddSpecialMaterials}
        existingPartNumbers={existingPartNumbersForModal}
      />
      {isExplosionDrawingModalOpen && (
        <ExplosionDrawingModal
          isOpen={isExplosionDrawingModalOpen}
          setIsOpen={setIsExplosionDrawingModalOpen}
          onSubmitParts={handleExplosionDrawingSubmit}
          existingMaterials={materials}
          formValues={formValuesRef.current}
        />
      )}
      <GenericFormContext.Provider value={genericFormContextValue}>
        {/* DiagnosticsContext: used by SparePartsRow inside the read-only diagnosticData tab */}
        <DiagnosticsContext.Provider value={diagContextValue}>
          {/* ClaimContext: used by ClaimSparePartsRow / ClaimSummaryArea inside the claims tab */}
          <ClaimContext.Provider value={claimContextValue}>
            <ScrollableTabNavigation
              className="sticky-tab-navigation"
              selectedValue={selectedTab || visibleTabs[0]?.name}
              onTabSelect={(_, data) => setSelectedTab(data.value as string)}
            >
              {visibleTabs.map((tab) => (
                <Tab
                  key={`${tab.name}_${tab.position}`}
                  as={"a"}
                  href={`#${tab.name}`}
                  value={tab.name}
                >
                  {tab.label === "claimDetails" ? t("claims") : t(tab.label)}
                </Tab>
              ))}
            </ScrollableTabNavigation>

            <Formik
              initialValues={initialFormValues}
              validate={validate}
              onSubmit={() => {}}
              enableReinitialize={true}
              validateOnBlur={false}
            >
              {({
                values,
                setFieldValue,
                setErrors,
                setTouched,
                setFieldError,
                setFieldTouched,
              }) => {
                formValuesRef.current = values;
                setFieldValueRef.current = (field: string, value: unknown) => {
                  void setFieldValue(field, value);
                };
                showFieldErrorsRef.current = (fieldErrors: Record<string, string>) => {
                  Object.entries(fieldErrors).forEach(([field, error]) => {
                    void setFieldTouched(field, true, false);
                    setFieldError(field, error);
                  });
                };
                const currentMode: "view" | "edit" =
                  editingSections.size > 0 || isClaimEditMode ? "edit" : "view";
                const dependencyActionCallbacks: Record<string, (...args: unknown[]) => unknown> =
                  {};
                for (const [key, callback] of Object.entries(
                  genericFormContextValue.actionCallbacks,
                )) {
                  dependencyActionCallbacks[key] = () => {
                    if (typeof callback === "function") {
                      return callback(values, {
                        setFieldValue: (field: string, value: unknown) => {
                          void setFieldValue(field, value);
                        },
                        setErrors: (errors: Record<string, unknown>) => {
                          setErrors(errors as Record<string, string>);
                        },
                        setTouched: (touched: Record<string, boolean>) => setTouched(touched),
                      });
                    }
                    return undefined;
                  };
                }
                const ctx: ActionDependencyContext = {
                  currentMode,
                  currentStatus,
                  formValues: values,
                  user: userData,
                  actionCallbacks: dependencyActionCallbacks,
                };
                const isFormReadOnly = areAllActionsDisabled(claimOverviewForm?.actions ?? [], ctx);

                return (
                  <Form>
                    <FormikClaimSync
                      setCurrentActionType={setCurrentActionType}
                      setCurrentJobType={setCurrentJobType}
                    />

                    {renderTabContent(isFormReadOnly)}

                    <GenericAction
                      actions={claimOverviewForm?.actions || []}
                      onActionClick={(actionName) => {
                        if (!actionName) return;
                        handleGenericAction(actionName, values, {
                          setErrors: (errors: unknown) => {
                            setErrors(errors as Record<string, string>);
                          },
                          setTouched: (touched: unknown) => {
                            void setTouched(touched as Record<string, boolean>);
                          },
                          setFieldValue: (field: string, value: unknown) => {
                            void setFieldValue(field, value);
                          },
                        });
                      }}
                      currentMode={currentMode}
                      currentStatus={currentStatus}
                      isGloballyDisabled={isDeletingFile}
                    />
                  </Form>
                );
              }}
            </Formik>
          </ClaimContext.Provider>
        </DiagnosticsContext.Provider>
      </GenericFormContext.Provider>
    </div>
  );
}
