import { useEffect, useState, useMemo, useCallback, useRef, useContext } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  useAnalytics,
  toJobType,
  toJobStatus,
  toPreApprovalAction,
  toFailureReason,
  toCustomerAnswer,
  NoteContext,
  CompletionType,
  AnalyticsEventName,
  HoldAction,
  JobSection,
  MaterialSource,
  MaterialType,
  DocumentType,
  type ActionFailedPayload,
  type FailedAction,
  type JobContextPayload,
  type JobEventPayload,
} from "@/analytics";
import { trackDocumentDownload } from "utils/trackDocumentDownload";
import { Tab, Notification } from "@bosch/react-frok";
import ScrollableTabNavigation from "components/ui/ScrollableTabNavigation/ScrollableTabNavigation";
import "./JobOverview.scss";
import GenericSection from "components/generics/Section/GenericSection";
import GenericAction from "components/generics/Action/GenericAction";
import {
  convertAPIDataToFormValues,
  setSectionDisabledState,
  mapValuesToAPI,
  syncMaterialsWithForm,
} from "components/generics/utils";
import { getUploadFieldErrors } from "components/generics/Form/formValidation";
import Field, {
  WarrantyInfoPayload,
  WarrantyReasonKey,
} from "components/generics/Field/GenericField.types";
import {
  GenericFormContext,
  WarrantyPanelInfo,
} from "components/generics/Form/GenericForm.context";
import Section from "components/generics/Section/GenericSection.types";
import { Formik, Form, useFormikContext } from "formik";
import { useFormValidation } from "components/generics/Form/useFormValidation";
import type { FieldValueRange } from "components/generics/Form/formValidation";
import { scrollToFirstError, scrollToTop } from "utils/scrollToError";
import { getApiErrorMessage } from "utils/getApiErrorMessage";
import { CreateJobContext } from "../CreateJob/CreateJob.context";
import {
  buildJobOverviewWarrantyCheckPayload,
  updateJobOverviewWarrantyTabs,
  clearNullMaterialValues,
  hasPriceSummary,
  hasServerMaterialPrices,
  extractDiagnosticFromValidateResponse,
  getTotalSummaryTypeValues,
  isPriceSummaryMissing,
  withZeroPriceSummary,
  buildRecalculationChange,
  getRecalculationPayloadErrors,
  isRecalculationValueEmpty,
  mergeRecalculationChanges,
  dropRejectedRecalculationChange,
  getMaterialFieldPath,
  buildHeaderRecalculationChange,
  syncActionTypeChange,
  hasSavedMaterialRow,
  withSectionSaveMandatoryFields,
  type HeaderRecalculationField,
  getSummaryChangeServerValue,
  getValidatedTotalAmountMaterialIds,
  type SentRecalculationChange,
} from "./JobOverview.utils";
import {
  getAllowedWarrantyTypes,
  updateWarrantyFields,
} from "../CreateJob/CreateJob.warranty.utils";
import { useTranslation } from "react-i18next";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { HeaderUserData } from "api/services/header/action";
import { Message } from "contexts/messagescontext";
import { useAccessoriesManager } from "hooks/useAccessoriesManager";
import { useBreadcrumbs } from "hooks/useBreadcrumbs";
import { useDiagnosticData } from "hooks/useDiagnosticData";
import {
  postMessage,
  getCostEstimationPdf,
  type ValidateAndSaveResponse,
} from "api/services/jobs/action";
import JobOverviewHeader from "./JobOverviewHeader/JobOverviewHeader";
import {
  buildWarrantyInfoContent,
  formatWarrantyDate,
  getWarrantyRecommendationText,
  getWarrantyUnavailableMessage,
} from "../warranty.utils";
import { usePostWarrantyCheck } from "api/services/orders/hooks";
import { WarrantyCheckResponse } from "api/services/orders/orders.types";
import {
  useJobById,
  usePatchJobById,
  usePostCustomerData,
  usePostJobStatusStartDiagnostic,
  useToggleJobHold,
  usePostValidateAndSave,
  usePostRepairApproval,
  usePostInternalApprovalRequest,
  usePostStartReview,
  usePostStartRepair,
  usePostFinishRepair,
  usePostToolDelivered,
  usePostCreateCostEstimate,
  usePostCustomerAnswer,
  usePostRecalculatePrices,
} from "api/services/jobs/hooks";
import { useUpdateApprovalStatus } from "api/services/approvals/hooks";
import ApprovalDecisionModal from "../../ClaimManagement/ApprovalList/ApprovalListTable/ApprovalDecisionModal/ApprovalDecisionModal";
import AddSpecialMaterialModal from "./AddSpecialMaterialModal/AddSpecialMaterialModal";
import AnswerModal from "./AnswerModal/AnswerModal";
import {
  CUSTOMER_ANSWER_REPAIR_OPTIONS,
  CUSTOMER_ANSWER_EXCHANGE_OPTIONS,
} from "./AnswerModal/AnswerModal.constants";
import ExplosionDrawingModal from "./ExplosionDiagram/ExplosionDrawingModal";
import { PositionItem } from "./ExplosionDiagram/ExplosionDrawing.types";
import { SpecialMaterial } from "./AddSpecialMaterialModal/SpecialMeterialItem/SpecialMaterialItem";
import {
  useDiagnosticsManager,
  hasWarrantyOrProServiceItems,
  getPendingInfo,
} from "hooks/useDiagnosticsManager";
import { useFormInitialization } from "hooks/useFormInitialization";
import { useResourceUIConfiguration } from "hooks/useUIConfiguration";
import {
  useActionWithValidation,
  type ValidationActionHelpers,
} from "hooks/useActionWithValidation";
import { usePositionDropdownSync } from "hooks/usePositionDropdownSync";
import { useSectionEditing } from "hooks/useSectionEditing";
import { DiagnosticsContext } from "./DiagnosticsContext";
import { MessagesContext } from "../../../contexts/messagescontext";
import { useHasPermission } from "hooks/useHasPermission";
import { PERMISSIONS } from "utils/Permissions";
import {
  areAllActionsDisabled,
  ActionDependencyContext,
} from "components/generics/Action/actionDependency";
import { JobOverviewItem, JobDiagnostic } from "../JobList/JobList.types";
import { useFetchDefaultQuantities } from "api/services/prices/hooks";
import type { ResolveDefaultQuantities } from "api/services/prices/prices.types";
import ActivityIndicatorWithDelay from "../../../components/ui/ActivityIndicatorWithDelay/ActivityIndicatorWithDelay";

const WARRANTY_REASON_KEYS = new Set([
  "UNKNOWN_SERIAL_NUMBER",
  "WARRANTY_EXPIRED",
  "ALLOWED_REPAIR_COUNT_EXCEEDED",
]);
const SPARE_PARTS_PREFIX = "diagnosticData_diagnosticsSpareParts#";

interface WarrantyInfoContentData extends WarrantyInfoPayload {
  reasonKey: WarrantyInfoPayload["reasonKey"];
  fallbackMessage: string;
  validityExpirationDate: string;
  usedWarrantyRepairCount: number;
  allowedWarrantyRepairCount: number;
  recommendation?: string;
}

/** Bridges Formik values → React state for actionType/jobType that drive the manager. */
export function FormikDiagnosticsSync({
  setCurrentActionType,
  setCurrentJobType,
}: {
  setCurrentActionType: (v: string) => void;
  setCurrentJobType: (v: string) => void;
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

export default function JobOverview() {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isDeletingFile, setIsDeletingFile] = useState(false);
  const { setMessages } = useContext(MessagesContext);
  const [arePricesValidated, setArePricesValidated] = useState(false);
  // Last validate / save response had no price summary: show the total row with zeros.
  const [isZeroSummaryShown, setIsZeroSummaryShown] = useState(false);
  const [jobFullData, setJobFullData] = useState<JobOverviewItem | undefined>(undefined);
  // Edits sent to recalculate since the last validate-and-save; validate sends them as `changes`.
  // A ref, not state: Validate clicked while a price field has focus runs on the render before
  // that field's blur records its edit (the blur action runs after an await), so state read in
  // onValidate would still be the empty list.
  const recalculatedPricesChangesRef = useRef<Record<string, unknown>[]>([]);
  // The edit last sent to recalculate; its response may reject it (see onSuccess).
  const sentRecalculationChangeRef = useRef<SentRecalculationChange | null>(null);
  // Recalculate request in flight, settled once its response is applied (or it failed).
  const recalculationInFlightRef = useRef<Promise<void> | null>(null);
  const [summaryTypeOptions, setSummaryTypeOptions] = useState<{ label: string; value: string }[]>([
    { value: "totalSummary", label: "totalSummary" },
  ]);
  const hasSendForReviewPermission = useHasPermission([
    PERMISSIONS.DIAGNOSTICS.CAN_SEND_FOR_REVIEW,
  ]);
  const { jobId } = useParams<{ jobId: string }>();

  useEffect(() => {
    if (!jobId) return;
    void queryClient.invalidateQueries({ queryKey: ["job", jobId] });
    void queryClient.invalidateQueries({ queryKey: ["diagnostic", jobId] });
  }, [jobId, queryClient]);
  const { data: jobData, isLoading: loading, error } = useJobById(jobId || "");
  // The job's own countryCode determines which UI configuration to use, not the
  // user's currently selected/default country (a user can have jobs across
  // multiple accessible countries).
  const {
    uiConfiguration,
    isLoading: isLoadingUIConfig,
    isError: isUIConfigError,
  } = useResourceUIConfiguration(jobData?.order?.countryCode);
  const jobOverviewForm =
    uiConfiguration?.forms.find((form) => form.name === "JobOverview") ?? null;

  const analytics = useAnalytics();
  const tabFromHash = globalThis.location.hash.substring(1);

  const postMessageMutation = useMutation({
    mutationFn: postMessage,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["messages", jobId] });
      setMessages((prev) => [
        ...prev,
        { text: t("successAddNote"), type: "success", duration: 3000 },
      ]);
      analytics.trackNoteAdded({
        noteContext: NoteContext.JOB,
        jobStatus: toJobStatus(currentStatus),
        jobType: toJobType(currentJobType),
      });
    },
    onError: (error) => {
      setMessages((prev) => [...prev, { text: t("errorAddNote"), type: "error", duration: 3000 }]);
      trackJobFlowFailure(AnalyticsEventName.NOTE_ADDED, error);
    },
  });

  const location = useLocation();
  const approvalReferrer = document.referrer && new URL(document.referrer);
  const isFromApprovalList = useRef(
    (location.state as { from?: string } | null)?.from === "approval-list" ||
      (location.key === "default" &&
        !!approvalReferrer &&
        approvalReferrer.origin === window.location.origin &&
        approvalReferrer.pathname === "/approval-list"),
  ).current;
  useBreadcrumbs([
    isFromApprovalList
      ? { label: t("approvalList"), href: "/approval-list" }
      : { label: t("jobList"), href: "/job-list" },
    { label: jobId || "", href: "" },
  ]);

  const {
    initialFormValues,
    setInitialFormValues,
    allFields,
    setAllFields,
    mandatoryFields,
    tabs,
    setTabs,
  } = useFormInitialization(jobOverviewForm);

  const warrantyCheckMutation = usePostWarrantyCheck();
  const lastWarrantyPayloadKeyRef = useRef<string>("");

  // jobData is refetched after validate, cost estimate, start diagnostics, repair etc.
  // Only call warranty-check when the asset payload (incl. purchase date) is new, not on every refetch.
  useEffect(() => {
    const asset = jobData?.job?.asset;
    if (!asset?.purchaseDate) {
      lastWarrantyPayloadKeyRef.current = "";
      return;
    }

    const payload = buildJobOverviewWarrantyCheckPayload(
      {
        brand: asset.brand,
        baretoolNumber: asset.bareToolNumber,
        serialNumber: asset.serialNumber,
        purchaseDate: asset.purchaseDate,
      },
      jobData?.order?.countryCode,
    );
    const payloadKey = payload ? JSON.stringify(payload) : "";
    if (lastWarrantyPayloadKeyRef.current === payloadKey) return;

    lastWarrantyPayloadKeyRef.current = payloadKey;
    if (!payload || asset.warrantyInformation != null) return;

    warrantyCheckMutation.mutate(payload);
    // warrantyCheckMutation.mutate is stable — intentionally excluded from deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobData]);

  const warrantyPanelInfo: WarrantyPanelInfo = useMemo(() => {
    const warrantyInfo = jobData?.job?.asset?.warrantyInformation;
    const checkResult = warrantyInfo == null ? warrantyCheckMutation.data : null;

    if (checkResult != null) {
      const isIneligible =
        checkResult.evaluationStatus === "INELIGIBLE" || !jobData?.job?.asset?.purchaseDate;
      const supportedWarrantyType = checkResult.supportedWarrantyType || "NONE";
      const reasonKey = checkResult.reasonKey || "";
      const unavailableMessage = isIneligible ? getWarrantyUnavailableMessage(reasonKey, t) : "";
      const recommendation = getWarrantyRecommendationText(
        checkResult.proServiceType,
        checkResult.extendedType,
        t,
      );
      const typedReasonKey = WARRANTY_REASON_KEYS.has(reasonKey)
        ? (reasonKey as WarrantyReasonKey)
        : undefined;
      return {
        supportedWarrantyType,
        isIneligible,
        validityExpirationDate: formatWarrantyDate(checkResult.validityExpirationDate),
        unavailableMessage,
        hasPurchaseDate: Boolean(jobData?.job?.asset?.purchaseDate),
        infoPayload: {
          reasonKey: typedReasonKey,
          fallbackMessage: unavailableMessage,
          validityExpirationDate: formatWarrantyDate(checkResult.validityExpirationDate) || "",
          usedWarrantyRepairCount: checkResult.usedWarrantyRepairCount ?? 0,
          allowedWarrantyRepairCount: checkResult.allowedWarrantyRepairCount ?? 0,
          recommendation,
        },
      };
    }

    const isIneligible =
      warrantyInfo?.evaluation?.status === "INELIGIBLE" ||
      (warrantyInfo != null &&
        warrantyInfo.warrantyType == null &&
        warrantyInfo.evaluation?.status !== "SKIPPED") ||
      !jobData?.job?.asset?.purchaseDate;
    const supportedWarrantyType = warrantyInfo?.warrantyType || "NONE";
    const reasonKey = warrantyInfo?.evaluation?.ineligibleReason || "";
    let unavailableMessage = "";
    if (isIneligible) {
      unavailableMessage = getWarrantyUnavailableMessage(reasonKey, t);
    }
    const recommendation = getWarrantyRecommendationText(
      warrantyInfo?.proServiceType,
      warrantyInfo?.extendedType,
      t,
    );

    const typedReasonKey = WARRANTY_REASON_KEYS.has(reasonKey)
      ? (reasonKey as WarrantyReasonKey)
      : undefined;

    return {
      supportedWarrantyType,
      isIneligible,
      validityExpirationDate: formatWarrantyDate(warrantyInfo?.validityExpirationDate),
      unavailableMessage,
      hasPurchaseDate: Boolean(jobData?.job?.asset?.purchaseDate),
      infoPayload: {
        reasonKey: typedReasonKey,
        fallbackMessage: unavailableMessage,
        validityExpirationDate: formatWarrantyDate(warrantyInfo?.validityExpirationDate) || "",
        usedWarrantyRepairCount: warrantyInfo?.usedWarrantyRepairCount ?? 0,
        allowedWarrantyRepairCount: warrantyInfo?.allowedWarrantyRepairCount ?? 0,
        recommendation,
      },
    };
  }, [jobData, warrantyCheckMutation.data, t]);

  const syncWarrantyResultToAssetTab = useCallback(
    (response: WarrantyCheckResponse) => {
      const warrantyInfoPayload = buildWarrantyInfoContent(
        response,
        t,
        formatWarrantyDate,
      ) as WarrantyInfoContentData | null;

      setAllFields((prevFields) => updateWarrantyFields(prevFields, response, warrantyInfoPayload));
      setTabs((prevTabs) => updateJobOverviewWarrantyTabs(prevTabs, response, warrantyInfoPayload));

      const setFieldValue = setFieldValueRef.current;
      if (!setFieldValue) return;

      if (response.evaluationStatus === "INELIGIBLE") {
        setFieldValue("customerWish", "CHARGEABLE");
        setFieldValue("warrantyType", "");
        return;
      }

      if (response.evaluationStatus === "ELIGIBLE") {
        const currentWarrantyType = formValuesRef.current.warrantyType as string;
        const allowedTypes = getAllowedWarrantyTypes(response);
        if (currentWarrantyType && !allowedTypes.has(currentWarrantyType)) {
          setFieldValue("warrantyType", "");
        }
      }
    },
    [setAllFields, setTabs, t],
  );

  const runAssetWarrantyCheck = useCallback(
    async (values: Record<string, unknown>) => {
      const payload = buildJobOverviewWarrantyCheckPayload(values, jobData?.order?.countryCode);
      if (!payload) return;

      const payloadKey = JSON.stringify(payload);
      if (lastWarrantyPayloadKeyRef.current === payloadKey) return;

      lastWarrantyPayloadKeyRef.current = payloadKey;

      try {
        const response = await warrantyCheckMutation.mutateAsync(payload);
        if (!response) return;
        if (lastWarrantyPayloadKeyRef.current !== payloadKey) return;

        syncWarrantyResultToAssetTab(response);
      } catch {
        lastWarrantyPayloadKeyRef.current = "";
      }
    },
    [jobData?.order?.countryCode, syncWarrantyResultToAssetTab, warrantyCheckMutation],
  );
  const { diagnosticData, diagnosticLoading, shouldFetchDiagnostic } = useDiagnosticData({
    jobId: jobId || "",
    jobData,
    tabs: tabs || [],
  });

  // Loaded rows without a summary show only the total row, all amounts 0. A recalculation
  // without one still hides it, so its cache write is flagged here.
  const isRecalculationWriteRef = useRef(false);
  // Saved total amounts (load / validate-and-save, never a recalculation): FR / PC rows with a
  // total amount range unlock their other price fields once the total is validated.
  const [validatedTotalAmountMaterialIds, setValidatedTotalAmountMaterialIds] = useState<
    ReadonlySet<string>
  >(() => new Set<string>());
  // Action type of the saved diagnostic (load / validate-and-save). A recalculation echoes the
  // form's action type, so it must not count as saved.
  const [savedActionType, setSavedActionType] = useState("");
  useEffect(() => {
    const isRecalculation = isRecalculationWriteRef.current;
    isRecalculationWriteRef.current = false;
    if (isRecalculation) {
      setIsZeroSummaryShown(false);
      return;
    }
    setSavedActionType(diagnosticData?.actionType ?? "");
    setValidatedTotalAmountMaterialIds(
      getValidatedTotalAmountMaterialIds(diagnosticData?.materials),
    );
    const hasMaterials = (diagnosticData?.materials?.length ?? 0) > 0;
    if (hasMaterials && isPriceSummaryMissing(diagnosticData?.priceSummaryDetailed)) {
      setIsZeroSummaryShown(true);
    }
  }, [diagnosticData]);

  const currentStatus = jobData?.job?.jobStatus || "";
  const isCustomerApprovalPendingStatus =
    currentStatus === "CUSTOMER_APPROVAL_PENDING" || currentStatus === "MULTIPLE_APPROVAL_PENDING";

  const getDiagnosticFromValidateResponse = useCallback(
    (data: ValidateAndSaveResponse): JobDiagnostic | undefined => {
      return extractDiagnosticFromValidateResponse(data, jobId);
    },
    [jobId],
  );
  useEffect(() => {
    const jobFullDataMemo = () => {
      if (!jobData) return jobData;
      return {
        ...jobData,
        diagnostic: diagnosticData,
      };
    };
    setJobFullData(jobFullDataMemo());
  }, [jobData, diagnosticData]);
  const isRepairAnswerLocked =
    isCustomerApprovalPendingStatus && jobFullData?.diagnostic?.customerAnswer === "REPAIR";

  const patchJobMutation = usePatchJobById({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      setMessages((prev) => [
        ...prev,
        { text: t("successSaveAssetData"), type: "success", duration: 3000 },
      ]);
      analytics.trackJobSectionSaved({ ...getJobContext(), jobSection: JobSection.ASSET_DATA });
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorSaveAssetData"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_SECTION_SAVED, error, {
        jobSection: JobSection.ASSET_DATA,
      });
    },
  });

  const postJobStatusMutation = usePostJobStatusStartDiagnostic({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      setMessages((prev) => [
        ...prev,
        { text: t("successUpdateJobStatus"), type: "success", duration: 3000 },
      ]);
      analytics.trackDiagnosticStarted(getJobContext());
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorUpdateJobStatus"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.DIAGNOSTIC_STARTED, error);
    },
  });

  const toggleJobHoldMutation = useToggleJobHold({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      const messageKey = preToggleHoldStateRef.current
        ? "successResumeJobHold"
        : "successToggleJobHold";
      setMessages((prev) => [...prev, { text: t(messageKey), type: "success", duration: 3000 }]);
      scrollToTop();
      analytics.trackJobHoldChanged({ ...getJobContext(), holdAction: getHoldAction() });
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorToggleJobHold"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_HOLD_CHANGED, error, {
        holdAction: getHoldAction(),
      });
    },
  });

  const postCustomerMutation = usePostCustomerData({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["order", jobData?.order?.orderId] });
      void queryClient.invalidateQueries({ queryKey: ["job", jobId] });
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["autocomplete"] });
      void queryClient.invalidateQueries({ queryKey: ["client"] });
      void queryClient.invalidateQueries({ queryKey: ["clientManagementCustomerDetails"] });
      setMessages((prev) => [
        ...prev,
        { text: t("successCustomerDataUpdate"), type: "success", duration: 3000 },
      ]);
      analytics.trackJobSectionSaved({ ...getJobContext(), jobSection: JobSection.CUSTOMER_DATA });
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorUpdateCustomerData"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_SECTION_SAVED, error, {
        jobSection: JobSection.CUSTOMER_DATA,
      });
    },
  });

  const startRepairMutation = usePostStartRepair({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successStartRepair"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) => analytics.trackRepairStarted(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorStartRepair"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.REPAIR_STARTED, error);
    },
  });

  const finishRepairMutation = usePostFinishRepair({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successFinishRepair"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) => analytics.trackRepairFinished(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorFinishRepair"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.REPAIR_FINISHED, error);
    },
  });

  const toolDeliveredMutation = usePostToolDelivered({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successToolDelivered"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) =>
        analytics.trackJobCompleted({ ...payload, completionType: CompletionType.DELIVERED }),
      );
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorToolDelivered"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_COMPLETED, error);
    },
  });

  const approvePreApprovalMutation = useUpdateApprovalStatus({
    onSuccess: async (_data, variables) => {
      setMessages((prev) => [
        ...prev,
        { text: `${t("successfulJobPreApprovalDecision")}`, type: "success", duration: 3000 },
      ]);

      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["approvals"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      const updatedJob = queryClient.getQueryData<JobOverviewItem>(["job", jobId]);
      const { jobType, jobStatus } = getJobContext();
      const preApprovalAction = toPreApprovalAction(variables.approvalStatus);
      if (preApprovalAction && jobType && jobStatus) {
        analytics.trackPreApprovalReviewed({ jobType, jobStatus, preApprovalAction });
      }
      if (!updatedJob?.job?.pendingApprovals?.includes("BOSCH_INTERNAL")) {
        await navigate("/approval-list");
      }
      scrollToTop();
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: `${t("errorJobPreApprovalDecision")}`, type: "error", duration: 3000 },
      ]);
      scrollToTop();
      trackJobFlowFailure(AnalyticsEventName.PRE_APPROVAL_REVIEWED, error);
    },
  });

  const startReviewMutation = usePostStartReview({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successSubmitForReview"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) => analytics.trackJobSubmittedForReview(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorSubmitForReview"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_SUBMITTED_FOR_REVIEW, error);
    },
  });

  const repairApprovalMutation = usePostRepairApproval({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successApproveForRepair"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) => analytics.trackJobApprovedForRepair(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorApproveForRepair"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.JOB_APPROVED_FOR_REPAIR, error);
    },
  });

  const internalApprovalRequestMutation = usePostInternalApprovalRequest({
    onSuccess: async () => {
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successRequestInternalApproval"), type: "success", duration: 3000 },
      ]);
      emitJobFlowEvent((payload) => analytics.trackPreApprovalRequested(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          text: getApiErrorMessage(error, t, "errorRequestInternalApproval"),
          type: "error",
          duration: 5000,
        },
      ]);
      scrollToTop();
      trackJobFlowFailure(AnalyticsEventName.PRE_APPROVAL_REQUESTED, error);
    },
  });

  const customerAnswerMutation = usePostCustomerAnswer({
    onSuccess: async (_data, variables) => {
      const customerAnswer = toCustomerAnswer(variables.answer);
      if (customerAnswer) {
        analytics.trackCustomerAnswerRecorded({ ...getJobContext(), customerAnswer });
      }
      setArePricesValidated(false);

      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successSubmitCustomerAnswer"), type: "success", duration: 3000 },
      ]);
    },
    onError: (error, variables) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorSubmitCustomerAnswer"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.CUSTOMER_ANSWER_RECORDED, error, {
        customerAnswer: toCustomerAnswer(variables.answer),
      });
    },
  });

  const createCostEstimateMutation = usePostCreateCostEstimate({
    onSuccess: async () => {
      analytics.trackCostEstimateCreated(getJobContext());
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["job", jobId] }),
        queryClient.refetchQueries({ queryKey: ["diagnostic", jobId] }),
        queryClient.refetchQueries({ queryKey: ["jobs"] }),
        queryClient.refetchQueries({ queryKey: ["messages", jobId] }),
      ]);
      setMessages((prev) => [
        ...prev,
        { text: t("successCreateCostEstimate"), type: "success", duration: 3000 },
      ]);
      if (jobId) {
        const blob = await getCostEstimationPdf(jobId);
        trackDocumentDownload(analytics, DocumentType.COST_ESTIMATE_PDF, blob);
        if (blob) {
          const url = URL.createObjectURL(blob);
          const newWindow = window.open(url, "_blank");
          if (newWindow) {
            setTimeout(() => {
              URL.revokeObjectURL(url);
            }, 1000);
          }
        }
      }
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        { text: t("errorCreateCostEstimate"), type: "error", duration: 3000 },
      ]);
      trackJobFlowFailure(AnalyticsEventName.COST_ESTIMATE_CREATED, error);
    },
  });

  const validateAndSaveMutation = usePostValidateAndSave({
    onSuccess: async (data) => {
      const responseDiagnostic = getDiagnosticFromValidateResponse(data);
      // No summary in the response: the total row still shows, totalSummary selected, all 0.
      const isSummaryMissing = isPriceSummaryMissing(responseDiagnostic?.priceSummaryDetailed);
      setIsZeroSummaryShown(isSummaryMissing);
      const validatedDiagnostic =
        responseDiagnostic && withZeroPriceSummary(responseDiagnostic, "priceSummaryDetailed");
      if (validatedDiagnostic && jobId) {
        queryClient.setQueryData(["diagnostic", jobId], {
          ...validatedDiagnostic,
        });
        const updated: JobOverviewItem = {
          ...jobFullData,
          diagnostic: validatedDiagnostic,
        };
        syncData(updated, allFieldsRef.current ?? []);
      } else if (jobId) {
        // No diagnostic data at all: keep the loaded rows, zero the summary.
        queryClient.setQueryData<JobDiagnostic>(["diagnostic", jobId], (prev) =>
          prev
            ? withZeroPriceSummary(
                { ...prev, priceSummaryDetailed: undefined },
                "priceSummaryDetailed",
              )
            : prev,
        );
      }
      if (isSummaryMissing) {
        const summaryTypeValues = getTotalSummaryTypeValues(allFieldsRef.current ?? []);
        setInitialFormValues((prev) => ({ ...prev, ...summaryTypeValues }));
      }
      if (data.errorMessages && data.errorMessages.length > 0) {
        const uniqueErrorKeys = [
          ...new Set(
            data.errorMessages.filter((item) => item.key !== "2004").map((item) => item.key),
          ),
        ];
        const errorText =
          uniqueErrorKeys.length > 0
            ? `${t("priceNotAvailable")}: ${uniqueErrorKeys.join(", ")}`
            : t("orderSimulationFailed");
        setMessages((prev) => [...prev, { text: errorText, type: "error", duration: 5000 }]);
        // Failed validation: rows go back to their unvalidated (collapsed) state.
        setArePricesValidated(false);
        scrollToTop();
        return;
      }
      markAllValidated();
      // Set here too: the cache-write effect can miss this write (e.g. after a recalculation
      // write that changed nothing), and FR / PC price fields must unlock after validate.
      if (validatedDiagnostic) {
        setValidatedTotalAmountMaterialIds(
          getValidatedTotalAmountMaterialIds(validatedDiagnostic.materials),
        );
      }
      setMessages((prev) => [
        ...prev,
        {
          text: t("successValidateAndSave"),
          type: "success",
          duration: 3000,
        },
      ]);
      recalculatedPricesChangesRef.current = [];
      await queryClient.refetchQueries({ queryKey: ["job", jobId] });
      emitJobFlowEvent((payload) => analytics.trackDiagnosticValidated(payload));
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          text: getApiErrorMessage(error, t, "errorValidateAndSave"),
          type: "error",
          duration: 8000,
        },
      ]);
      setArePricesValidated(false);
      scrollToTop();
      trackJobFlowFailure(AnalyticsEventName.DIAGNOSTIC_VALIDATED, error);
    },
  });

  const recalculatePricesMutation = usePostRecalculatePrices({
    onSuccess: (data) => {
      const validatedDiagnostic = getDiagnosticFromValidateResponse(data);
      if (validatedDiagnostic && jobId) {
        isRecalculationWriteRef.current = true;
        queryClient.setQueryData(["diagnostic", jobId], {
          ...validatedDiagnostic,
        });
      }
      const updated: JobOverviewItem = {
        ...jobFullData,
        diagnostic: validatedDiagnostic,
      };
      const responseValues = syncData(updated, allFieldsRef.current ?? []);
      // The backend may reject an edit (e.g. a too-large total) and return the previous value:
      // that change must not be sent again with validate-and-save.
      const sentChange = sentRecalculationChangeRef.current;
      sentRecalculationChangeRef.current = null;
      recalculatedPricesChangesRef.current = dropRejectedRecalculationChange(
        recalculatedPricesChangesRef.current,
        sentChange,
        responseValues,
        validatedDiagnostic?.priceSummaryDetailed,
        validatedDiagnostic?.materials,
      );

      if (data.errorMessages && data.errorMessages.length > 0) {
        const uniqueErrorKeys = [
          ...new Set(
            data.errorMessages.filter((item) => item.key !== "2004").map((item) => item.key),
          ),
        ];
        const errorText =
          uniqueErrorKeys.length > 0
            ? `${t("priceNotAvailable")}: ${uniqueErrorKeys.join(", ")}`
            : t("orderSimulationFailed");
        setMessages((prev) => [...prev, { text: errorText, type: "error", duration: 5000 }]);
        scrollToTop();
        return;
      }
      analytics.trackPricesRecalculated(getJobContext());
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          text: getApiErrorMessage(error, t, "errorRecalculatePrices"),
          type: "error",
          duration: 8000,
        },
      ]);
      sentRecalculationChangeRef.current = null;
      setArePricesValidated(false);
      scrollToTop();
      trackJobFlowFailure(AnalyticsEventName.PRICES_RECALCULATED, error);
    },
  });
  const [selectedTab, setSelectedTab] = useState<string>("");
  const [showAddSpecialMaterialModal, setShowAddSpecialMaterialModal] = useState(false);
  const [isAnswerModalOpen, setIsAnswerModalOpen] = useState(false);
  const [preApprovalDecision, setPreApprovalDecision] = useState<
    "approved" | "rejected" | "revised" | null
  >(null);
  const [isExplosionDrawingModalOpen, setIsExplosionDrawingModalOpen] = useState(false);
  const [existingPartNumbersForModal, setExistingPartNumbersForModal] = useState<Set<string>>(
    new Set(),
  );

  const skipFormResetRef = useRef(false);
  const formValuesRef = useRef<Record<string, unknown>>({});
  const allFieldsRef = useRef<Field[] | null>(null);
  allFieldsRef.current = allFields;
  /** Fields excluding archived spare-parts areas — used for type/status checks that must not include archived rows. */
  const materialsFieldsRef = useRef<Field[]>([]);
  materialsFieldsRef.current = (allFields ?? []).filter(
    (f) => !f.name.includes("archivedSpareParts"),
  );
  const setFieldValueRef = useRef<((field: string, value: unknown) => void) | null>(null);
  const showFieldErrorsRef = useRef<((errors: Record<string, string>) => void) | null>(null);

  const preToggleHoldStateRef = useRef(false);
  const getHoldAction = (): HoldAction =>
    preToggleHoldStateRef.current ? HoldAction.RELEASED : HoldAction.PLACED;
  const prevjobFullDataRef = useRef<typeof jobFullData>(undefined);
  const hashTabAppliedRef = useRef(false);
  const autocompleteValidationRef = useRef<Record<string, boolean>>({});
  const sparePartNotBelongsToToolRef = useRef<Record<string, boolean>>({});
  const disabledFieldsRef = useRef<Record<string, boolean>>({});
  const fieldValueRangesRef = useRef<Record<string, FieldValueRange>>({});

  const validationMandatoryFields = useMemo(
    () => withSectionSaveMandatoryFields(mandatoryFields, jobOverviewForm),
    [mandatoryFields, jobOverviewForm],
  );

  const { validate, validateByAction, startValidation, stopValidation, setCurrentAction } =
    useFormValidation({
      allFields,
      mandatoryFieldsMap: validationMandatoryFields,
      autocompleteValidationRef,
      sparePartNotBelongsToToolRef,
      disabledFieldsRef,
      valueRangesRef: fieldValueRangesRef,
    });

  const visibleTabs = useMemo(() => {
    return tabs.filter((tab) => {
      return !tab.hiddenForStatuses?.includes(currentStatus);
    });
  }, [tabs, currentStatus]);

  useEffect(() => {
    if (visibleTabs.length === 0) return;

    const hashMatchedTab = visibleTabs.find((tab) => tab.name === tabFromHash)?.name;

    if (!selectedTab) {
      const initialTab = hashMatchedTab ?? visibleTabs[0].name;
      setSelectedTab(initialTab);
      if (initialTab === tabFromHash) {
        hashTabAppliedRef.current = true;
      }
    } else if (!hashTabAppliedRef.current && hashMatchedTab) {
      setSelectedTab(hashMatchedTab);
      hashTabAppliedRef.current = true;
    }
  }, [visibleTabs, selectedTab, tabFromHash]);

  const [currentActionType, setCurrentActionType] = useState(
    (initialFormValues?.actionType as string) || "",
  );
  const [currentJobType, setCurrentJobType] = useState(
    (initialFormValues?.jobType as string) || "",
  );

  const emitJobFlowEvent = useCallback(
    (emit: (payload: JobEventPayload) => void): void => {
      const jobType = toJobType(currentJobType);
      const jobStatus = toJobStatus(
        queryClient.getQueryData<JobOverviewItem>(["job", jobId])?.job?.jobStatus,
      );
      if (jobType && jobStatus) emit({ jobType, jobStatus });
    },
    [currentJobType, jobId, queryClient],
  );
  const getJobContext = useCallback(
    (): JobContextPayload => ({
      jobType: toJobType(currentJobType),
      jobStatus: toJobStatus(
        queryClient.getQueryData<JobOverviewItem>(["job", jobId])?.job?.jobStatus,
      ),
    }),
    [currentJobType, jobId, queryClient],
  );
  const trackJobFlowFailure = useCallback(
    (failedAction: FailedAction, error: unknown, detail: Partial<ActionFailedPayload> = {}) => {
      analytics.trackActionFailed({
        ...getJobContext(),
        ...detail,
        failedAction,
        failureReason: toFailureReason(error),
      });
    },
    [analytics, getJobContext],
  );
  const trackMaterialAdded = useCallback(
    (materialType: MaterialType, materialSource: MaterialSource) => {
      analytics.trackMaterialAdded({ ...getJobContext(), materialType, materialSource });
    },
    [analytics, getJobContext],
  );
  useEffect(() => {
    setCurrentActionType((initialFormValues?.actionType as string) || "");
    setCurrentJobType((initialFormValues?.jobType as string) || "");
  }, [initialFormValues]);

  // A changed action type goes into the validate-and-save changes (no recalculate: the rows are
  // rebuilt without prices); changing it back to the saved one removes it again.
  useEffect(() => {
    recalculatedPricesChangesRef.current = syncActionTypeChange(
      recalculatedPricesChangesRef.current,
      savedActionType,
      currentActionType,
    );
  }, [savedActionType, currentActionType]);

  // Default quantity of protected spare-parts rows (LA, FR, PC) comes from the backend.
  const fetchDefaultQuantities = useFetchDefaultQuantities();
  const jobCountryCode = jobData?.order?.countryCode;
  const jobAscId = jobData?.job?.ascId ?? jobData?.order?.ascId;
  const resolveDefaultQuantities = useCallback<ResolveDefaultQuantities>(
    (values) =>
      fetchDefaultQuantities({
        countryCode: jobCountryCode,
        ascId: jobAscId,
        jobId,
        actionType: values.actionType,
        jobType: values.jobType,
        faultCode: values.faultCode,
        faultCodeLabourQuantity: values.faultCodeLabourQuantity,
        exchangeReason: values.exchangeReason,
      }),
    [fetchDefaultQuantities, jobCountryCode, jobAscId, jobId],
  );
  const defaultParameterJobSource = useMemo(
    () => ({ countryCode: jobCountryCode, ascId: jobAscId, jobId }),
    [jobCountryCode, jobAscId, jobId],
  );

  const {
    materials,
    priceSummaryDetailedByJobType,
    apiMaterialsLoaded,
    apiMaterialsEmpty,
    hasExistingDiagnostic,
    setMaterials,
    setPriceSummaryDetailedByJobType,
    allowedPositions,
    addSpecialMaterialsAllowed,
    positionDropdownOptions,
    getPositionConfig,
    onAddRow: onAddSparePart,
    onDeleteRow: onDeleteSparePart,
    onRestoreRow: onRestoreSparePart,
    onAddMaterials: addMaterialsToForm,
    getExistingPartNumbers,
    markAllValidated,
    markRowDirty,
    enableValidate: managerEnableValidate,
    canArchiveOnDelete,
    discountBase,
    automaticRows,
    rowsChangedVersion,
  } = useDiagnosticsManager({
    resolveDefaultQuantities,
    diagnosticData: tabs.length > 0 ? diagnosticData : undefined,
    currentActionType,
    currentJobType,
    tabs,
    setTabs,
    allFields,
    setAllFields,
    setInitialFormValues,
    skipFormResetRef,
    formValuesRef,
    arePricesValidated,
    setArePricesValidated,
    jobStatus: currentStatus,
    sparePartNotBelongsToToolRef,
    autocompleteValidationRef,
  });

  const { assetsAccessories, setAssetsAccessories } = useAccessoriesManager({
    mode: "view",
    allFields,
    setAllFields,
    setInitialFormValues,
    apiJobsAccessories: jobData?.job?.asset?.accessories
      ? [{ accessories: jobData.job.asset.accessories }] // Single job: jobIndex is undefined
      : [],
    convertAPIDataToFormValues,
    apiData: jobFullData,
  });

  const { editingSections, setEditingSections, enableSectionEditing, disableSectionEditing } =
    useSectionEditing({
      tabs,
      allFields,
      setAllFields,
      assetsAccessories,
      setAssetsAccessories,
      jobFullData,
      setInitialFormValues,
    });

  usePositionDropdownSync({
    allFields,
    setAllFields,
    setTabs,
    allowedPositions,
    getPositionConfig,
    formValuesRef,
    skipFormResetRef,
  });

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

  const onSaveNewNote = useCallback(
    (
      formValues?: Record<string, unknown>,
      helpers?: { setFieldValue: (field: string, value: unknown) => void },
    ) => {
      if (!jobId) return;

      const noteValue = (formValues?.note as string)?.trim() || "";
      if (!noteValue) return;

      const messageData = {
        jobId,
        messageId: null,
        messageType: "GENERAL" as const,
        decision: null,
        message: noteValue,
      };

      postMessageMutation.mutate(messageData);
      onCancelNewNote(formValues, helpers);
    },
    [jobId, postMessageMutation, onCancelNewNote],
  );

  type ActionHelpers = ValidationActionHelpers;

  const handleActionWithValidation = useActionWithValidation({
    allFields,
    validateByAction,
    startValidation,
    stopValidation,
    setCurrentAction,
  });

  const onSaveCustomer = useCallback(
    async (formValues?: Record<string, unknown>, helpers?: ActionHelpers) => {
      const orderId = jobData?.order?.orderId;
      if (!allFields || !formValues || !helpers || !orderId) return;

      const mappedValues = mapValuesToAPI(formValues, allFields) as Record<string, unknown>;
      const mappedOrder = mappedValues["order"] as Record<string, unknown>;
      const mappedCustomer = mappedOrder["customer"] as Record<string, unknown>;

      // mapValuesToAPI strips empty/null/undefined values. Without this, clearing
      // a customer field (e.g. lastName) would leave it absent from the payload,
      // letting the backend keep the previous (removed) value instead of clearing it.
      allFields.forEach((field) => {
        if (field.fieldMapping?.parentMap?.at(-1) !== "customer" || !field.fieldMapping.map) return;
        const formValue = formValues[field.name || ""];
        const isCleared = formValue === "" || formValue === null || formValue === undefined;
        if (isCleared && !(field.fieldMapping.map in mappedCustomer)) {
          mappedCustomer[field.fieldMapping.map] = "";
        }
      });

      if (mappedCustomer["useBillingAddressForDelivery"]) {
        mappedCustomer["deliveryAddress"] = null;
      }
      const payload: Record<string, any> = mappedCustomer;
      const onSaveCustomerError = () => {
        setMessages((prev) => [
          ...prev,
          { text: t("errorUpdateCustomerData"), type: "error", duration: 3000 },
        ]);
      };
      const doMutate = () => {
        postCustomerMutation.mutate(
          { orderId, payload },
          {
            onSuccess: () => {
              disableSectionEditing("customerAndPaymentData");
            },
            onError: onSaveCustomerError,
          },
        );
        disableSectionEditing("customerAndPaymentData");
      };

      if (helpers) {
        await handleActionWithValidation("onSaveCustomer", formValues, helpers, doMutate);
      } else {
        doMutate();
      }
    },
    [
      jobData?.order?.orderId,
      allFields,
      postCustomerMutation,
      disableSectionEditing,
      handleActionWithValidation,
      setMessages,
      t,
    ],
  );

  const onCancelSaveCustomer = useCallback(() => {
    disableSectionEditing("customerAndPaymentData", true);
  }, [disableSectionEditing]);

  const onCancelEditAsset = useCallback(() => {
    disableSectionEditing("assetData", true);
  }, [disableSectionEditing]);

  const onSaveAsset = useCallback(
    async (formValues?: Record<string, unknown>, helpers?: ActionHelpers) => {
      if (!jobId || !allFields || !formValues) return;

      const mappedData = mapValuesToAPI(formValues, allFields) as Record<string, unknown>;
      const mappedJob = (mappedData["job"] as Record<string, unknown> | undefined) ?? {};
      const mappedAsset = (mappedJob["asset"] as Record<string, unknown> | undefined) ?? {};

      if (!mappedAsset["hasAccessories"]) {
        mappedAsset["accessories"] = null;
      }
      mappedAsset["isBareTool"] = !!mappedAsset["isBareTool"];

      mappedJob["asset"] = mappedAsset;
      const payload: Record<string, unknown> = mappedJob;
      const doMutate = () => {
        patchJobMutation.mutate(
          { jobId, data: payload },
          {
            onSuccess: () => {
              disableSectionEditing("assetData", true);
            },
          },
        );
      };

      if (helpers) {
        await handleActionWithValidation("onSaveAsset", formValues, helpers, doMutate);
      } else {
        doMutate();
      }
    },
    [jobId, allFields, patchJobMutation, disableSectionEditing, handleActionWithValidation],
  );

  const handleAddSpecialMaterials = useCallback(
    (materials: SpecialMaterial[]) => {
      const jobType = (formValuesRef.current?.jobType as string) || "";
      addMaterialsToForm(
        materials.map((m) => ({
          position: "SM",
          partNumber: m.partNumber,
          description: [m.partName.trim(), m.unitOfMeasurement?.trim()].filter(Boolean).join(" "),
          type: m.possibleJobTypes.includes(jobType) ? jobType : m.possibleJobTypes[0],
          possibleJobTypes: m.possibleJobTypes,
          quantity: 1,
          unitPrice: m.unitPrice.l1,
          origin: "specialMaterial" as const,
        })),
      );
      trackMaterialAdded(MaterialType.SPECIAL_MATERIAL, MaterialSource.MANUAL);
    },
    [addMaterialsToForm, trackMaterialAdded],
  );

  const handleExplosionDrawingSubmit = useCallback(
    (positions: PositionItem[]) => {
      const jobType = (formValuesRef.current?.jobType as string) || "";
      addMaterialsToForm(
        positions
          .filter((p) => !!p.partNumber)
          .map((p) => ({
            position: "SP",
            partNumber: p.partNumber,
            notBelongsToTool: false,
            description: p.partName,
            type: jobType,
            quantity: p.quantity,
            unitPrice: null,
            origin: "explosionDrawing" as const,
          })),
      );
      trackMaterialAdded(MaterialType.SPARE_PART, MaterialSource.DRAWING);
    },
    [addMaterialsToForm, trackMaterialAdded],
  );

  const getExistingMaterialsAsPositionItems = useCallback((): PositionItem[] => {
    return materials.map((item) => ({
      position: item.position,
      partNumber: item.partNumber,
      partName: item.description,
      type: item.type,
      positionType: "",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));
  }, [materials]);

  const onAddSpecialMaterials = useCallback(
    (formValues?: Record<string, unknown>) => {
      if (!formValues || !addSpecialMaterialsAllowed) {
        if (!addSpecialMaterialsAllowed) {
          console.warn("Adding special materials is not allowed for this country configuration.");
        }
        return;
      }
      setExistingPartNumbersForModal(getExistingPartNumbers(formValues));
      setShowAddSpecialMaterialModal(true);
    },
    [getExistingPartNumbers, addSpecialMaterialsAllowed],
  );

  const onProductDetails = useCallback(() => {
    const updatedMaterials = syncMaterialsWithForm(
      materials,
      formValuesRef.current ?? {},
      SPARE_PARTS_PREFIX,
      { syncServerOwnedFields: true },
    );
    setMaterials(updatedMaterials);
    setIsExplosionDrawingModalOpen(true);
  }, [materials, setMaterials]);
  useEffect(() => {
    if (!allFields || materials.length === 0) return;

    const sparePartNumberFields = allFields.filter(
      (field) => field.subtype === "diagnosticPartNumber",
    );

    materials.forEach((material, index) => {
      if (material.origin !== "explosionDrawing") return;

      const fieldName = sparePartNumberFields[index]?.name;
      if (!fieldName) return;

      sparePartNotBelongsToToolRef.current[fieldName] = false;
    });
  }, [allFields, materials]);

  const isProductPhotoForExchangeActionValid = useCallback(
    (withInvoice = false) => {
      const attachments = jobData?.job?.asset?.attachments ?? jobFullData?.job?.asset?.attachments;
      const hasProductPhoto = attachments?.some((file) => file?.type === "PRODUCT_PHOTO");
      const actionType =
        (formValuesRef.current.actionType as string | undefined) ??
        diagnosticData?.actionType ??
        jobFullData?.diagnostic?.actionType;
      const isExchangeAction =
        actionType === "NEW_TOOL_EXCHANGE" ||
        actionType === "SPARE_PARTS_EXCHANGE" ||
        actionType === "ACCESSORIES_EXCHANGE";
      const serialNumber =
        jobFullData?.job?.asset?.serialNumber ?? jobData?.job?.asset?.serialNumber;
      if ((isExchangeAction || serialNumber === "999") && !hasProductPhoto) {
        setMessages(() => [
          {
            text: withInvoice
              ? t("errorMissingProductPhotoAndInvoice")
              : t("errorMissingProductPhoto"),
            type: "error",
            duration: 6000,
          },
        ]);
        setSelectedTab("documents");
        scrollToTop();
        return false;
      }
      return true;
    },
    [diagnosticData, jobData, jobFullData, t, setMessages],
  );

  const onSubmitForReview = useCallback(() => {
    if (!jobId) return;
    if (!isProductPhotoForExchangeActionValid()) return;

    startReviewMutation.mutate({ jobId });
  }, [jobId, startReviewMutation, isProductPhotoForExchangeActionValid]);

  const onStartRepair = useCallback(() => {
    if (!jobId) return;
    startRepairMutation.mutate({ jobId });
  }, [jobId, startRepairMutation]);

  const onFinishRepair = useCallback(() => {
    if (!jobId) return;

    const uploadField = (allFieldsRef.current ?? []).find(
      (f) => f.fieldMapping?.originalName === "upload",
    );
    if (uploadField) {
      const existingAttachments = jobData?.job?.asset?.attachments ?? [];
      const FormikFormatValues = {
        ...formValuesRef.current,
        [uploadField.name]: existingAttachments,
      };
      const uploadErrors = new Set(getUploadFieldErrors(uploadField, FormikFormatValues));
      const hasPurchaseDate = Boolean(formValuesRef.current.purchaseDate);
      const hasWarrantyOrProServiceItem = hasWarrantyOrProServiceItems(
        allFieldsRef.current ?? [],
        formValuesRef.current,
      );
      const hasInvoiceAttachment = existingAttachments.some(
        (file) => file?.type?.toLowerCase() === "invoice",
      );

      if (hasPurchaseDate && hasWarrantyOrProServiceItem && !hasInvoiceAttachment) {
        setSelectedTab("documents");
        if (isProductPhotoForExchangeActionValid(true)) {
          uploadErrors.add("InvoiceWarrantyValidation");
        } else {
          return;
        }
      }

      if (!isProductPhotoForExchangeActionValid()) {
        return;
      }

      if (uploadErrors.size > 0) {
        setMessages((prev) => [
          ...prev,
          ...Array.from(uploadErrors).map(
            (key): Message => ({
              text: t(key),
              type: "error",
              duration: 6000,
            }),
          ),
        ]);
        scrollToTop();
        return;
      }
    }

    finishRepairMutation.mutate({ jobId });
  }, [
    jobId,
    finishRepairMutation,
    jobData?.job?.asset?.attachments,
    setMessages,
    t,
    isProductPhotoForExchangeActionValid,
  ]);

  const onToolDelivered = useCallback(() => {
    if (!jobId) return;
    toolDeliveredMutation.mutate({ jobId });
  }, [jobId, toolDeliveredMutation]);

  const onApprovePreApproval = useCallback(() => {
    if (!jobId) return;
    setPreApprovalDecision("approved");
  }, [jobId]);

  const onRejectPreApproval = useCallback(() => {
    if (!jobId) return;
    setPreApprovalDecision("rejected");
  }, [jobId]);

  const onRevisePreApproval = useCallback(() => {
    if (!jobId) return;
    setPreApprovalDecision("revised");
  }, [jobId]);

  const handlePreApprovalConfirm = useCallback(
    (comments: string) => {
      if (!jobId || !preApprovalDecision) return;
      let approvalStatus = "REVISED";
      if (preApprovalDecision === "approved") approvalStatus = "APPROVED";
      else if (preApprovalDecision === "rejected") approvalStatus = "REJECTED";

      const currentValues = formValuesRef.current;
      const currentAllFields = allFieldsRef.current ?? [];
      const materialIds = currentAllFields
        .filter(
          (field) =>
            field.fieldMapping?.originalName === "preApprovalCheckbox" &&
            currentValues[field.name] === true,
        )
        .map((field) => {
          const materialIdFieldName = field.name.replace("preApprovalCheckbox", "materialId");
          return currentValues[materialIdFieldName] as string;
        })
        .filter(Boolean);

      approvePreApprovalMutation.mutate({
        jobId,
        materialIds,
        approvalStatus,
        message: comments || null,
      });
      setPreApprovalDecision(null);
    },
    [jobId, preApprovalDecision, approvePreApprovalMutation],
  );

  const getPreApprovalModalTitle = useCallback(() => {
    switch (preApprovalDecision) {
      case "approved":
        return t("approvePreApproval");
      case "rejected":
        return t("rejectPreApproval");
      case "revised":
        return t("revisePreApproval");
      default:
        return "";
    }
  }, [preApprovalDecision, t]);

  const buildDiagnosticPayload = useCallback(
    (formValues: Record<string, unknown>, currentAllFields: Field[]): Record<string, unknown> => {
      const mappedData = mapValuesToAPI(formValues, currentAllFields) as Record<string, unknown>;
      const payload = (mappedData["diagnostic"] as Record<string, unknown>) ?? {};

      if (Array.isArray(payload.materials)) {
        const normalizedMaterials = (payload.materials as Record<string, unknown>[])
          .filter((m) => m !== null && m !== undefined)
          .map((m, index) => {
            const order = Number(m.order);
            let partNumber = m.partNumber as string | undefined;
            partNumber = partNumber?.replaceAll(/[^a-zA-Z0-9]/g, "");
            return {
              material: {
                ...m,
                partNumber,
                ...(m.position === "SM" ? { quantity: Number(m.quantity) } : {}),
              },
              sortOrder: Number.isFinite(order) && order > 0 ? order : index + 1,
              index,
            };
          })
          // Equal orders (e.g. after delete + add) keep form row order.
          .sort((a, b) => a.sortOrder - b.sortOrder || a.index - b.index)
          // Renumber 1..n so the payload has no gaps or duplicate orders.
          .map(({ material }, index) => ({ ...material, order: index + 1 }));

        payload.materials = normalizedMaterials;

        const partNumberFields = currentAllFields.filter(
          (f) => f.subtype === "diagnosticPartNumber",
        );
        (payload.materials as Record<string, unknown>[]).forEach((m, i) => {
          const fieldName = partNumberFields[i]?.name;
          if (fieldName !== undefined) {
            const val = sparePartNotBelongsToToolRef.current[fieldName];
            if (val !== undefined) {
              m.notBelongsToTool = val;
            }
          }
        });
        const newDiagnostic = (payload.materials as unknown[]).some((m) => {
          const id = (m as Record<string, unknown>)["id"];
          return !id;
        });

        if (newDiagnostic) {
          (payload.materials as unknown[]).forEach((m) => {
            payload.status = "DRAFT";
            (m as Record<string, unknown>)["price"] = null;
          });
          payload.priceSummary = null;
          payload.priceSummaryDetailed = null;
        }
      }

      if (Array.isArray(payload.archivedMaterials)) {
        payload.archivedMaterials = (payload.archivedMaterials as Record<string, unknown>[]).filter(
          (m) => m !== null && m !== undefined && Boolean(m.partNumber),
        );
      }

      if (!Array.isArray(payload.archivedMaterials) || payload.archivedMaterials.length === 0) {
        delete payload.archivedMaterials;
      }
      return payload;
    },
    [],
  );

  const onApproveForRepair = useCallback(() => {
    if (!jobId) return;
    repairApprovalMutation.mutate({ jobId });
  }, [jobId, repairApprovalMutation]);

  const onRequestInternalApproval = useCallback(() => {
    if (!jobId) return;
    if (!isProductPhotoForExchangeActionValid()) return;
    internalApprovalRequestMutation.mutate({ jobId });
  }, [jobId, internalApprovalRequestMutation, isProductPhotoForExchangeActionValid]);

  // Sends a recalculation and settles after onSuccess applied the response (or onError showed the
  // failure), so a caller can send a follow-up recalculation on the updated rows.
  const sendRecalculation = useCallback(
    async (payload: Record<string, unknown>): Promise<void> => {
      const request = recalculatePricesMutation.mutateAsync(payload).then(
        () => undefined,
        () => undefined,
      );
      recalculationInFlightRef.current = request;
      await request;
      if (recalculationInFlightRef.current === request) recalculationInFlightRef.current = null;
    },
    [recalculatePricesMutation],
  );

  // Server summary before a summary edit: tells a rejected edit from a rounded one.
  const previousSummaryDetailed = jobFullData?.diagnostic?.priceSummaryDetailed;
  const onRecalculatePrices = useCallback(
    async (fieldName: string, value: unknown): Promise<void> => {
      if (recalculationInFlightRef.current !== null) return;
      if (!allFieldsRef.current) return;
      const field = allFieldsRef.current?.find((f) => f.name === fieldName);
      if (!field) return;
      const isMaterial = field.fieldMapping?.originalName?.endsWith("Material");

      setArePricesValidated(false);
      // A cleared field (e.g. type back to "Select") is not recalculated, but it is a change:
      // Validate re-enables above and the field's own error shows right away.
      if (isRecalculationValueEmpty(value)) {
        const fieldError = validateByAction("validate", {
          ...formValuesRef.current,
          [fieldName]: value,
        })[fieldName];
        if (fieldError) showFieldErrorsRef.current?.({ [fieldName]: fieldError });
        return;
      }
      const matrerialIdFieldName =
        allFieldsRef.current?.find(
          (f) =>
            f.fieldMapping?.nameStartsWith === field.fieldMapping?.nameStartsWith &&
            f.subtype === "diagnosticMaterialId",
        )?.name ?? "";

      const materialId = formValuesRef.current?.[matrerialIdFieldName];
      if (!materialId && !isMaterial) return;
      // Validate-and-save rules on every payload field; an invalid payload is not sent.
      const payloadErrors = getRecalculationPayloadErrors(
        allFieldsRef.current,
        validateByAction("validate", formValuesRef.current),
      );
      if (Object.keys(payloadErrors).length > 0) {
        showFieldErrorsRef.current?.(payloadErrors);
        scrollToFirstError(Object.keys(payloadErrors));
        return;
      }
      const payload = buildDiagnosticPayload(formValuesRef.current, allFieldsRef.current);
      payload.countryCode = jobData?.order?.countryCode;
      const changes = [
        buildRecalculationChange(
          field.fieldMapping?.originalName ?? "",
          (materialId as string) || "",
          value,
        ),
      ];
      recalculatedPricesChangesRef.current = mergeRecalculationChanges(
        recalculatedPricesChangesRef.current,
        changes,
      );
      sentRecalculationChangeRef.current = {
        fieldName,
        change: changes[0],
        previousValue: getSummaryChangeServerValue(changes[0], previousSummaryDetailed),
        materialPath: getMaterialFieldPath(field),
      };
      payload.changes = changes;
      await sendRecalculation(payload);
    },
    [
      buildDiagnosticPayload,
      jobData?.order?.countryCode,
      previousSummaryDetailed,
      sendRecalculation,
      validateByAction,
    ],
  );

  // A fault code or exchange reason change re-prices the saved rows: one recalculate whose change
  // names the header field. No line, so the response is never checked for a rejected value.
  // A recalculation still in flight is waited for (not dropped), so the header change is sent
  // on the rows of its response.
  const onRecalculatePricesForHeaderChange = useCallback(
    async (field: HeaderRecalculationField, value: unknown): Promise<void> => {
      while (recalculationInFlightRef.current !== null) await recalculationInFlightRef.current;
      const currentAllFields = allFieldsRef.current;
      const formValues = formValuesRef.current;
      if (!currentAllFields) return;
      if (!hasSavedMaterialRow(currentAllFields, formValues)) return;
      setArePricesValidated(false);
      const payloadErrors = getRecalculationPayloadErrors(
        currentAllFields,
        validateByAction("validate", formValues),
      );
      if (Object.keys(payloadErrors).length > 0) {
        showFieldErrorsRef.current?.(payloadErrors);
        scrollToFirstError(Object.keys(payloadErrors));
        return;
      }
      const payload = buildDiagnosticPayload(formValues, currentAllFields);
      payload.countryCode = jobData?.order?.countryCode;
      const changes = [buildHeaderRecalculationChange(field, value)];
      recalculatedPricesChangesRef.current = mergeRecalculationChanges(
        recalculatedPricesChangesRef.current,
        changes,
      );
      sentRecalculationChangeRef.current = null;
      payload.changes = changes;
      await sendRecalculation(payload);
    },
    [buildDiagnosticPayload, jobData?.order?.countryCode, sendRecalculation, validateByAction],
  );

  // Deleting a spare-parts row or restoring one from archived recalculates prices with an empty
  // `changes` list. It runs on the settled rows (rowsChangedVersion bumps once they settle).
  // An invalid payload is skipped without showing errors; validate reports them.
  const onRecalculatePricesAfterRowsChange = useCallback(
    (formValues: Record<string, unknown>) => {
      const currentAllFields = allFieldsRef.current;
      if (recalculationInFlightRef.current !== null || !currentAllFields) return;
      const payloadErrors = getRecalculationPayloadErrors(
        currentAllFields,
        validateByAction("validate", formValues),
      );
      if (Object.keys(payloadErrors).length > 0) return;
      const payload = buildDiagnosticPayload(formValues, currentAllFields);
      payload.countryCode = jobData?.order?.countryCode;
      payload.materials ??= [];
      payload.changes = [];
      sentRecalculationChangeRef.current = null;
      void sendRecalculation(payload);
    },
    [buildDiagnosticPayload, jobData?.order?.countryCode, sendRecalculation, validateByAction],
  );

  const handledRowsChangedVersionRef = useRef(0);
  useEffect(() => {
    if (rowsChangedVersion === handledRowsChangedVersionRef.current) return;
    handledRowsChangedVersionRef.current = rowsChangedVersion;
    onRecalculatePricesAfterRowsChange(initialFormValues);
  }, [rowsChangedVersion, initialFormValues, onRecalculatePricesAfterRowsChange]);

  const onValidate = useCallback(
    async (formValues?: Record<string, unknown>, helpers?: ActionHelpers) => {
      const currentAllFields = allFieldsRef.current;
      if (!jobId || !currentAllFields || !formValues) return;
      const activeElement = document.activeElement as HTMLElement;
      if (activeElement && typeof activeElement.blur === "function") {
        activeElement.blur();
        // Wait for blur event to propagate and Formik to update
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      // The blur may have sent the field's edit to recalculate: validate after its response, so
      // a rejected edit is dropped and the recalculation cannot overwrite the validated prices.
      while (recalculationInFlightRef.current !== null) await recalculationInFlightRef.current;

      const payload = buildDiagnosticPayload(formValues, currentAllFields);
      // Action or job type changed: existing line ids no longer apply, so send rows as new.
      // payload.materials is absent when the form has no spare-part rows.
      if (
        Array.isArray(payload.materials) &&
        (currentActionType !== jobFullData?.diagnostic?.actionType ||
          currentJobType !== jobFullData?.diagnostic?.jobType)
      ) {
        payload.materials = payload.materials.map((m: Record<string, unknown>) => ({
          ...m,
          id: null,
        }));
      }
      payload.changes = recalculatedPricesChangesRef.current;
      if (helpers) {
        await handleActionWithValidation("validate", formValues, helpers, () =>
          validateAndSaveMutation.mutate({ jobId, payload }),
        );
      } else {
        validateAndSaveMutation.mutate({ jobId, payload });
      }
    },
    [
      jobId,
      validateAndSaveMutation,
      buildDiagnosticPayload,
      handleActionWithValidation,
      jobFullData?.diagnostic?.actionType,
      jobFullData?.diagnostic?.jobType,
      currentActionType,
      currentJobType,
    ],
  );
  const onHold = useCallback(() => {
    if (!jobId) return;
    preToggleHoldStateRef.current = jobFullData?.job?.isOnHold ?? false;
    setEditingSections(new Set());
    toggleJobHoldMutation.mutate({ jobId });
  }, [jobId, toggleJobHoldMutation, jobFullData?.job?.isOnHold, setEditingSections]);

  const onGoToNextStep = useCallback(() => {
    if (!jobId) return;
    postJobStatusMutation.mutate(
      {
        jobId,
      },
      {
        onSuccess: () => {
          setSelectedTab("diagnosticData");
        },
      },
    );
  }, [jobId, postJobStatusMutation, setSelectedTab]);

  const onCreateCostEstimate = useCallback(() => {
    if (!jobId) return;
    createCostEstimateMutation.mutate({ jobId });
  }, [jobId, createCostEstimateMutation]);

  const onCustomerAnswer = useCallback(() => {
    setIsAnswerModalOpen(true);
  }, []);

  const onAnswerModalSave = useCallback(
    (selectedAnswer: string) => {
      if (!jobId) return;
      customerAnswerMutation.mutate(
        { jobId, answer: selectedAnswer },
        { onSuccess: () => setIsAnswerModalOpen(false) },
      );
    },
    [jobId, customerAnswerMutation],
  );

  const onAnswerModalClose = useCallback(() => {
    setIsAnswerModalOpen(false);
  }, []);

  const customerAnswerOptions = useMemo(() => {
    if (currentActionType === "REPAIR") {
      return CUSTOMER_ANSWER_REPAIR_OPTIONS;
    }

    return CUSTOMER_ANSWER_EXCHANGE_OPTIONS;
  }, [currentActionType]);

  const handleGenericAction = useCallback(
    (
      actionName: string,
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: Record<string, unknown>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, unknown>>;
        setFieldValue: (field: string, value: unknown) => void;
      },
    ) => {
      const values = formValues;

      const actionHelpers = {
        setFieldValue: helpers.setFieldValue,
        setErrors: helpers.setErrors,
        setTouched: helpers.setTouched,
      };

      const actionMap: Record<string, () => void> = {
        onHold: () => onHold(),
        onGoToNextStep: () => onGoToNextStep(),
        onCustomerAnswer: () => onCustomerAnswer(),
        onSaveCustomer: () => {
          onSaveCustomer(values, actionHelpers);
        },
        onCancelSaveCustomer: () => onCancelSaveCustomer(),
        onSaveAsset: () => {
          onSaveAsset(values, actionHelpers);
        },
        onCancelEditAsset: () => onCancelEditAsset(),
        onAddSparePart: () => {
          onAddSparePart(values);
          trackMaterialAdded(MaterialType.SPARE_PART, MaterialSource.MANUAL);
        },
        onAddSpecialMaterials: () => onAddSpecialMaterials(values),
        onProductDetails: () => onProductDetails(),
        onValidate: () => {
          onValidate(values, actionHelpers);
        },
        onApproveForRepair: () => {
          onApproveForRepair();
        },
        onRequestInternalApproval: () => {
          onRequestInternalApproval();
        },
        onSubmitForReview: () => onSubmitForReview(),
        onStartRepair: () => onStartRepair(),
        onFinishRepair: () => onFinishRepair(),
        onToolDelivered: () => onToolDelivered(),
        onCreateCostEstimate: () => {
          onCreateCostEstimate();
        },
        onApprovePreApproval: () => onApprovePreApproval(),
        onRejectPreApproval: () => onRejectPreApproval(),
        onRevisePreApproval: () => onRevisePreApproval(),
      };

      const action = actionMap[actionName];
      if (action) {
        action();
      }
    },
    [
      onHold,
      onGoToNextStep,
      onCustomerAnswer,
      onSaveCustomer,
      onCancelSaveCustomer,
      onSaveAsset,
      onCancelEditAsset,
      onAddSparePart,
      trackMaterialAdded,
      onAddSpecialMaterials,
      onProductDetails,
      onValidate,
      onApproveForRepair,
      onRequestInternalApproval,
      onSubmitForReview,
      onStartRepair,
      onFinishRepair,
      onToolDelivered,
      onCreateCostEstimate,
      onApprovePreApproval,
      onRejectPreApproval,
      onRevisePreApproval,
    ],
  );

  useEffect(() => {
    setFieldValueRef.current?.("discountBase", discountBase);
  }, [discountBase]);

  const enableValidate = useCallback(() => {
    if (validateAndSaveMutation.isPending) return false;
    if (isCustomerApprovalPendingStatus) return false;
    const { pendingTypeFields } = getPendingInfo(materialsFieldsRef.current, formValuesRef.current);
    if (pendingTypeFields.length === 0) return false;
    if (!managerEnableValidate()) return false;
    return true;
  }, [validateAndSaveMutation.isPending, isCustomerApprovalPendingStatus, managerEnableValidate]);

  const enableAddingSparePart = useCallback(() => {
    if (allowedPositions.length === 0) return false;
    const positionFields = (allFields ?? []).filter((f) => f.subtype === "diagnosticPosition");
    const positionCounts: Record<string, number> = {};
    positionFields.forEach((f) => {
      const val = formValuesRef.current[f.name] as string;
      if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
    });
    return allowedPositions.some((p) => (positionCounts[p.position] ?? 0) < p.maxCount);
  }, [allowedPositions, allFields]);

  const enableAddingSpecialMaterials = useCallback(
    () => addSpecialMaterialsAllowed,
    [addSpecialMaterialsAllowed],
  );

  const enableGoToNextStep = useCallback(
    () => !postJobStatusMutation.isPending,
    [postJobStatusMutation.isPending],
  );

  const enableHold = useCallback(
    () => !toggleJobHoldMutation.isPending,
    [toggleJobHoldMutation.isPending],
  );

  const enableStartRepair = useCallback(
    () => !startRepairMutation.isPending,
    [startRepairMutation.isPending],
  );

  const enableFinishRepair = useCallback(
    () => !finishRepairMutation.isPending,
    [finishRepairMutation.isPending],
  );

  const enableSubmitForReview = useCallback(
    () => !startReviewMutation.isPending && arePricesValidated,
    [startReviewMutation.isPending, arePricesValidated],
  );

  const enableToolDelivered = useCallback(
    () => !toolDeliveredMutation.isPending,
    [toolDeliveredMutation.isPending],
  );

  const enableSaveCustomer = useCallback(
    () => !postCustomerMutation.isPending,
    [postCustomerMutation.isPending],
  );

  const enableSaveAsset = useCallback(
    () => !patchJobMutation.isPending,
    [patchJobMutation.isPending],
  );

  const enableSaveNote = useCallback(
    () => !postMessageMutation.isPending,
    [postMessageMutation.isPending],
  );

  const enableProductDetails = useCallback(() => {
    const spPosition = allowedPositions.find((p) => p.position === "SP");
    if (isRepairAnswerLocked) return false;
    if (!spPosition) return false;
    const positionFields = (allFields ?? []).filter((f) => f.subtype === "diagnosticPosition");
    const spCount = positionFields.filter(
      (f) => (formValuesRef.current[f.name] as string) === "SP",
    ).length;
    return spCount < spPosition.maxCount;
  }, [allowedPositions, allFields, isRepairAnswerLocked]);

  const showProductDetails = useCallback(() => !isRepairAnswerLocked, [isRepairAnswerLocked]);
  const showAddRow = useCallback(() => !isRepairAnswerLocked, [isRepairAnswerLocked]);
  const showAddSpecialMaterials = useCallback(
    () => !isRepairAnswerLocked && addSpecialMaterialsAllowed,
    [isRepairAnswerLocked, addSpecialMaterialsAllowed],
  );
  // The summary hides when a recalculation returns priceSummaryDetailed null. A validate / save
  // response, or a loaded diagnostic with rows, without one shows the total row with all
  // amounts 0 (isZeroSummaryShown).
  const isPriceSummaryAvailable = hasPriceSummary(diagnosticData);
  const hasPricesPopulated = useMemo(
    () =>
      isZeroSummaryShown ||
      (isPriceSummaryAvailable &&
        (hasServerMaterialPrices(diagnosticData) ??
          materials.some(
            (m) =>
              m.unitPrice !== 0 || m.netAmount !== 0 || m.grossAmount !== 0 || m.totalAmount !== 0,
          ))),
    [materials, isPriceSummaryAvailable, isZeroSummaryShown, diagnosticData],
  );

  const showStartRepair = useCallback(() => {
    const { pendingTypeFields } = getPendingInfo(materialsFieldsRef.current, formValuesRef.current);
    if (pendingTypeFields.length === 0) return true;
    return (
      hasSendForReviewPermission ||
      pendingTypeFields.every((tf) => {
        const type = formValuesRef.current[tf.name] as string;
        return type === "WARRANTY" || type === "SERVICE_OFFERING";
      })
    );
  }, [formValuesRef, hasSendForReviewPermission]);
  const enableRequestApproval = useCallback(() => {
    if (internalApprovalRequestMutation.isPending) return false;
    if (materials.some((m) => m.status === "REVISED" || m.status === "REJECTED")) return false;
    if (!arePricesValidated) return false;
    if (currentStatus === "REVISED") {
      const { hasBoschInternalPending } = getPendingInfo(
        materialsFieldsRef.current,
        formValuesRef.current,
      );
      return hasBoschInternalPending && materials.every((m) => m.status !== "REVISED");
    }
    if (currentStatus === "REJECTED") {
      const { hasBoschInternalPending } = getPendingInfo(
        materialsFieldsRef.current,
        formValuesRef.current,
      );
      return hasBoschInternalPending && materials.every((m) => m.status !== "REJECTED");
    }
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasBoschInternalPending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasBoschInternalPending && !pendingApprovals.includes("BOSCH_INTERNAL");
  }, [
    internalApprovalRequestMutation.isPending,
    formValuesRef,
    jobFullData?.job?.pendingApprovals,
    currentStatus,
    materials,
    arePricesValidated,
  ]);

  const showApproveForRepair = useCallback(() => {
    if (enableRequestApproval()) return false;
    const { hasChargeablePending, hasBoschInternalPending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );

    return !hasChargeablePending && !hasBoschInternalPending;
  }, [formValuesRef, enableRequestApproval]);

  const enableApproveForRepair = useCallback(() => {
    if (repairApprovalMutation.isPending) return false;
    const { pendingTypeFields, hasChargeablePending, hasBoschInternalPending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    if (!hasChargeablePending && !hasBoschInternalPending && pendingTypeFields.length === 0)
      return true;
    return (
      arePricesValidated &&
      pendingTypeFields.every((tf) => {
        const type = formValuesRef.current[tf.name] as string;
        return type === "WARRANTY" || type === "SERVICE_OFFERING";
      })
    );
  }, [repairApprovalMutation.isPending, formValuesRef, arePricesValidated]);

  const showRequestApproval = useCallback(() => {
    if (currentStatus === "REVISED" || currentStatus === "REJECTED") {
      const { hasBoschInternalPending } = getPendingInfo(
        materialsFieldsRef.current,
        formValuesRef.current,
      );
      return hasBoschInternalPending;
    }
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasBoschInternalPending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasBoschInternalPending && !pendingApprovals.includes("BOSCH_INTERNAL");
  }, [formValuesRef, jobFullData?.job?.pendingApprovals, currentStatus]);

  const showCreateCostEstimate = useCallback(() => {
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasChargeablePending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasChargeablePending && !pendingApprovals.includes("CUSTOMER");
  }, [jobFullData?.job?.pendingApprovals]);

  const enableCreateCostEstimate = useCallback(() => {
    if (createCostEstimateMutation.isPending) return false;
    if (!arePricesValidated) return false;
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasChargeablePending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasChargeablePending && !pendingApprovals.includes("CUSTOMER");
  }, [
    createCostEstimateMutation.isPending,
    jobFullData?.job?.pendingApprovals,
    arePricesValidated,
    formValuesRef,
  ]);

  const showCustomerAnswer = useCallback(() => {
    if (currentStatus === "CUSTOMER_APPROVAL_PENDING") return true;
    if (currentStatus === "MULTIPLE_APPROVAL_PENDING" && !isFromApprovalList) return true;
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasChargeablePending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasChargeablePending && pendingApprovals.includes("CUSTOMER");
  }, [currentStatus, isFromApprovalList, jobFullData?.job?.pendingApprovals]);

  const enableCustomerAnswer = useCallback(() => {
    if (customerAnswerMutation.isPending) return false;
    if (currentStatus === "CUSTOMER_APPROVAL_PENDING") return true;
    if (currentStatus === "MULTIPLE_APPROVAL_PENDING" && !isFromApprovalList) return true;
    const pendingApprovals: string[] = jobFullData?.job?.pendingApprovals ?? [];
    const { hasChargeablePending } = getPendingInfo(
      materialsFieldsRef.current,
      formValuesRef.current,
    );
    return hasChargeablePending && pendingApprovals.includes("CUSTOMER");
  }, [
    customerAnswerMutation.isPending,
    currentStatus,
    isFromApprovalList,
    jobFullData?.job?.pendingApprovals,
  ]);

  const handleAreaValueChange = useCallback(
    (areaName: string, formValues?: Record<string, unknown>) => {
      if (areaName === "asset" && formValues && editingSections.has("assetData")) {
        void runAssetWarrantyCheck(formValues);
      }

      if (!arePricesValidated) return;
      if (!areaName.startsWith("diagnosticData")) return;
      setArePricesValidated(false);
    },
    [arePricesValidated, editingSections, runAssetWarrantyCheck],
  );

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
        onSaveAsset,
        onCancelEditAsset,
        onSaveCustomer,
        onCancelSaveCustomer,
        onAddSparePart,
        onAddSpecialMaterials,
        onProductDetails,
        onValidate,
        onHold,
        onGoToNextStep,
        onCustomerAnswer,
        enableAddingSparePart,
        enableAddingSpecialMaterials,
        enableProductDetails,
        showProductDetails,
        showAddRow,
        showAddSpecialMaterials,
        enableValidate,
        enableGoToNextStep,
        enableHold,
        enableStartRepair,
        enableFinishRepair,
        enableSubmitForReview,
        enableToolDelivered,
        enableSaveCustomer,
        enableSaveAsset,
        enableSaveNote,
        showStartRepair,
        showApproveForRepair,
        enableApproveForRepair,
        showCreateCostEstimate,
        enableCreateCostEstimate,
        showRequestApproval,
        enableRequestApproval,
        showCustomerAnswer,
        enableCustomerAnswer,
        onApproveForRepair,
        onRequestInternalApproval,
        onSubmitForReview,
        onStartRepair,
        onFinishRepair,
        onToolDelivered,
        onCreateCostEstimate,
        // Two named params keep arity 2 so invokeFieldAction passes (name, value).
        // Both return the request, so a field can wait for it before a follow-up recalculation.
        onRecalculatePrices: (fieldName: unknown, value: unknown) => {
          if (typeof fieldName !== "string") return undefined;
          return onRecalculatePrices(fieldName, value);
        },
        onRecalculatePricesForHeaderChange: (field: unknown, value: unknown) => {
          if (field !== "faultCode" && field !== "exchangeReason") return undefined;
          return onRecalculatePricesForHeaderChange(field, value);
        },
      },
      radioSourceCallbacks: {
        getRadioButtonsForSummaryType: () => summaryTypeOptions,
      },
      onAreaValueChange: handleAreaValueChange,
      onDeleteStart: () => setIsDeletingFile(true),
      onDeleteEnd: () => setIsDeletingFile(false),
      autocompleteValidation: autocompleteValidationRef,
      sparePartNotBelongsToTool: sparePartNotBelongsToToolRef,
      disabledFields: disabledFieldsRef,
      fieldValueRanges: fieldValueRangesRef,
      warrantyPanelInfo,
      isRepairAnswerLocked,
      resolveDefaultQuantities,
    }),
    [
      resolveDefaultQuantities,
      allFields,
      setAllFields,
      mandatoryFields,
      onSaveNewNote,
      onCancelNewNote,
      onSaveAsset,
      onCancelEditAsset,
      onSaveCustomer,
      onCancelSaveCustomer,
      onAddSparePart,
      onAddSpecialMaterials,
      onProductDetails,
      onValidate,
      onHold,
      onGoToNextStep,
      onCustomerAnswer,
      enableAddingSparePart,
      enableAddingSpecialMaterials,
      enableProductDetails,
      showProductDetails,
      showAddRow,
      showAddSpecialMaterials,
      enableValidate,
      enableGoToNextStep,
      enableHold,
      enableStartRepair,
      enableFinishRepair,
      enableSubmitForReview,
      enableToolDelivered,
      enableSaveCustomer,
      enableSaveAsset,
      enableSaveNote,
      showStartRepair,
      showApproveForRepair,
      enableApproveForRepair,
      showCreateCostEstimate,
      enableCreateCostEstimate,
      showRequestApproval,
      enableRequestApproval,
      showCustomerAnswer,
      enableCustomerAnswer,
      handleAreaValueChange,
      onApproveForRepair,
      onRequestInternalApproval,
      onSubmitForReview,
      onStartRepair,
      onFinishRepair,
      onToolDelivered,
      onCreateCostEstimate,
      summaryTypeOptions,
      warrantyPanelInfo,
      isRepairAnswerLocked,
      onRecalculatePrices,
      onRecalculatePricesForHeaderChange,
    ],
  );

  const createJobContextValue = useMemo(
    () => ({
      assetsAccessories: assetsAccessories,
      setAssetsAccessories: setAssetsAccessories,
    }),
    [assetsAccessories, setAssetsAccessories],
  );

  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);

  const diagnosticsContextValue = useMemo(
    () => ({
      materials,
      priceSummaryDetailedByJobType,
      apiMaterialsLoaded,
      apiMaterialsEmpty,
      hasExistingDiagnostic,
      setMaterials,
      setPriceSummaryDetailedByJobType,
      onAddRow: onAddSparePart,
      onAddMaterials: addMaterialsToForm,
      onDeleteRow: onDeleteSparePart,
      onRestoreRow: onRestoreSparePart,
      addSpecialMaterialsAllowed,
      positionDropdownOptions,
      allowedPositions,
      getExistingPartNumbers,
      getExistingMaterialsAsPositionItems,
      summaryTypeOptions,
      setSummaryTypeOptions,
      arePricesValidated,
      setArePricesValidated,
      hasPricesPopulated,
      markAllValidated,
      markRowDirty,
      isArchivedExpanded,
      setIsArchivedExpanded,
      canArchiveOnDelete,
      jobStatus: currentStatus,
      discountBase,
      automaticRows,
      isValidating: validateAndSaveMutation.isPending || recalculatePricesMutation.isPending,
      validatedTotalAmountMaterialIds,
      defaultParameterJobSource,
    }),
    [
      materials,
      priceSummaryDetailedByJobType,
      apiMaterialsLoaded,
      apiMaterialsEmpty,
      hasExistingDiagnostic,
      setMaterials,
      setPriceSummaryDetailedByJobType,
      onAddSparePart,
      addMaterialsToForm,
      onDeleteSparePart,
      onRestoreSparePart,
      addSpecialMaterialsAllowed,
      positionDropdownOptions,
      allowedPositions,
      getExistingPartNumbers,
      getExistingMaterialsAsPositionItems,
      summaryTypeOptions,
      setSummaryTypeOptions,
      arePricesValidated,
      hasPricesPopulated,
      markAllValidated,
      markRowDirty,
      isArchivedExpanded,
      setIsArchivedExpanded,
      canArchiveOnDelete,
      currentStatus,
      discountBase,
      automaticRows,
      validateAndSaveMutation.isPending,
      recalculatePricesMutation.isPending,
      validatedTotalAmountMaterialIds,
      defaultParameterJobSource,
    ],
  );

  const buildFaultCodeDropdowns = useCallback((values: Record<string, unknown>) => {
    const faultCode = values.faultCode as string;
    if (faultCode) {
      values.faultCodeDropdown = faultCode;
    }
  }, []);

  const syncData = useCallback(
    (jobFullData: JobOverviewItem, allFields?: Field[]) => {
      const dataMapped = convertAPIDataToFormValues(
        clearNullMaterialValues(jobFullData),
        allFields || [],
        formValuesRef.current,
      );
      dataMapped.discountBase = discountBase;
      buildFaultCodeDropdowns(dataMapped);
      setInitialFormValues((prev) => ({
        ...prev,
        ...dataMapped,
      }));
      return dataMapped;
    },
    [discountBase, setInitialFormValues, buildFaultCodeDropdowns],
  );

  useEffect(() => {
    const jobFullDataChanged = jobFullData !== prevjobFullDataRef.current;
    if (jobFullDataChanged && jobFullData && allFields && allFields.length > 0) {
      syncData(jobFullData, allFields || undefined);
      prevjobFullDataRef.current = jobFullData;
    }
  }, [
    jobFullData,
    allFields,
    discountBase,
    setInitialFormValues,
    buildFaultCodeDropdowns,
    syncData,
  ]);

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

  if (!jobData) {
    return <div>{t("noJobFound")}</div>;
  }

  const sectionHasEditableActions = (section: Section): boolean => {
    return (section.actions?.length ?? 0) > 0;
  };

  const handleEdit = (sectionName?: string) => {
    if (jobId && sectionName) {
      enableSectionEditing(sectionName);
    }
  };
  const renderTabContent = (isFormReadOnly: boolean) => {
    return (
      <section>
        {visibleTabs
          .filter((tab) => tab.name === selectedTab)
          .map((tab) => {
            const isEditing = editingSections.has(tab.name);
            let tabWithDisabledState: Section;
            if (isEditing) {
              tabWithDisabledState = setSectionDisabledState(tab, false);
            } else if (isFormReadOnly && sectionHasEditableActions(tab)) {
              tabWithDisabledState = setSectionDisabledState(tab, true);
            } else if (jobFullData?.job?.isOnHold) {
              tabWithDisabledState = setSectionDisabledState(tab, true);
            } else {
              tabWithDisabledState = setSectionDisabledState(tab);
            }
            const currentMode: "view" | "edit" = isEditing ? "edit" : "view";
            const canEdit =
              currentStatus === "READY_FOR_DIAGNOSTIC" &&
              !(jobFullData?.job?.isOnHold ?? false) &&
              sectionHasEditableActions(tab);
            const onEditHandler = canEdit ? () => handleEdit(tab.name) : undefined;
            if (tab.name === "diagnosticData" && shouldFetchDiagnostic && diagnosticLoading) {
              return (
                <div key={`${tab.name}_loading`} className="loading-container">
                  <ActivityIndicatorWithDelay delay={1000} />
                </div>
              );
            }
            return (
              <GenericSection
                key={`${tab.name}`}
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
      {jobFullData?.job?.isOnHold && (
        <Notification type="warning" className="on-hold-banner">
          {t("jobOnHoldBanner")}
        </Notification>
      )}
      <JobOverviewHeader />
      <DiagnosticsContext.Provider value={diagnosticsContextValue}>
        <GenericFormContext.Provider value={genericFormContextValue}>
          <CreateJobContext.Provider value={createJobContextValue}>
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
                  {t(tab.label)}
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
                const currentMode: "view" | "edit" = editingSections.size > 0 ? "edit" : "view";
                const dependencyActionCallbacks: Record<string, (...args: unknown[]) => unknown> =
                  {};
                for (const [key, callback] of Object.entries(
                  genericFormContextValue.actionCallbacks,
                )) {
                  dependencyActionCallbacks[key] = () => {
                    if (typeof callback === "function") {
                      // Explicit helpers slot satisfies every ActionCallback signature; same as omitting it.
                      return callback(values, undefined);
                    }
                    return undefined;
                  };
                }

                const ctx: ActionDependencyContext = {
                  currentMode,
                  currentStatus,
                  formValues: values,
                  user: queryClient.getQueryData<HeaderUserData>(["user"]),
                  actionCallbacks: dependencyActionCallbacks,
                };
                const isFormReadOnly =
                  areAllActionsDisabled(jobOverviewForm?.actions ?? [], ctx) ||
                  (jobFullData?.job?.isOnHold ?? false);

                return (
                  <Form>
                    <FormikDiagnosticsSync
                      setCurrentActionType={setCurrentActionType}
                      setCurrentJobType={setCurrentJobType}
                    />
                    {renderTabContent(isFormReadOnly)}
                    <GenericAction
                      actions={jobOverviewForm?.actions || []}
                      onActionClick={(actionName) => {
                        if (!actionName) return;
                        handleGenericAction(actionName, values, {
                          setErrors: (errors: Record<string, unknown>) =>
                            setErrors(errors as Record<string, string>),
                          setTouched: (touched: Record<string, boolean>) => {
                            return setTouched(touched);
                          },
                          setFieldValue: (field: string, value: unknown) => {
                            void setFieldValue(field, value);
                          },
                        });
                      }}
                      currentMode={currentMode}
                      currentStatus={currentStatus}
                      isGloballyDisabled={isDeletingFile}
                      isOnHold={jobFullData?.job?.isOnHold ?? false}
                    />
                  </Form>
                );
              }}
            </Formik>
          </CreateJobContext.Provider>
        </GenericFormContext.Provider>
      </DiagnosticsContext.Provider>
      <AnswerModal
        isOpen={isAnswerModalOpen}
        onClose={onAnswerModalClose}
        onSave={onAnswerModalSave}
        title={t("customerAnswer")}
        options={customerAnswerOptions}
      />
      <ApprovalDecisionModal
        isOpen={!!preApprovalDecision}
        onClose={() => setPreApprovalDecision(null)}
        onConfirm={handlePreApprovalConfirm}
        title={getPreApprovalModalTitle()}
        decisionType={preApprovalDecision}
        jobId={jobId}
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
      <AddSpecialMaterialModal
        jobId={jobId}
        countryCode={jobCountryCode}
        isOpen={showAddSpecialMaterialModal}
        setIsOpen={setShowAddSpecialMaterialModal}
        onAddMaterials={handleAddSpecialMaterials}
        existingPartNumbers={existingPartNumbersForModal}
        existingRows={materials}
        jobType={
          typeof formValuesRef.current.jobType === "string" ? formValuesRef.current.jobType : ""
        }
      />
    </div>
  );
}
