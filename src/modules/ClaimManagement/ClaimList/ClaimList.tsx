import { useContext, useMemo, useState } from "react";
import { useListFilterHandlers } from "hooks/useListFilterHandlers";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ActivityIndicator, Button } from "@bosch/react-frok";
import { useQueryClient } from "@tanstack/react-query";
import Filters from "components/ui/List/Filters/Filters";
import Table from "components/ui/List/Table/Table";
import Pagination from "components/ui/Pagination/Pagination";
import { QuickFilter, Filter } from "components/ui/List/List.types";
import GenericForm from "components/generics/Form/GenericForm.types";
import { HeaderUserData } from "api/services/header/action";
import { useBulkApproveClaims, useClaimById, useClaims } from "api/services/claims/hooks";
import { useJobById } from "api/services/jobs/hooks";
import { MessagesContext } from "contexts/messagescontext";
import { useHasPermission } from "hooks/useHasPermission";
import { PERMISSIONS } from "utils/Permissions";
import DocumentsModal from "components/ui/DocumentsModal/DocumentsModal";
import MessagesModal from "components/ui/MessagesModal/MessagesModal";
import CustomizeColumnsPopup from "components/ui/List/Filters/FiltersOptionsPopup/CustomizeColumnsPopup/CustomizeColumnsPopup";
import ClaimActionsFlyout from "./ClaimListTable/ClaimActionsFlyout/ClaimActionsFlyout";
import { getClaimColumns } from "./ClaimListTable/ClaimListColumns.config";
import { Claim } from "./ClaimList.types";
import { filterClaims, getClaimNavigationPath } from "./ClaimList.utils";
import {
  getClaimListColumns,
  getDefaultFixedColumns,
  getVisibleColumns,
  isColumnDisabled,
  saveVisibleColumns,
  ClaimColumnConfiguration,
} from "./ClaimList.columns.utils";
import "./ClaimList.scss";
import ClaimListExportDialog from "./ClaimListExportDialog/ClaimListExportDialog";
import {
  useAnalytics,
  useListTracking,
  toClaimAction,
  toClaimStatus,
  toFailureReason,
  toJobType,
  AnalyticsEventName,
} from "@/analytics";

function ClaimList() {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const navigate = useNavigate();

  const QUICK_FILTERS: QuickFilter[] = [
    { key: "recentRequests", label: "recentRequests", selected: false },
    { key: "PENDING", label: "pendingApprovals", selected: false },
  ];
  const storedQuickFilters = JSON.parse(sessionStorage.getItem("claim-quickFilters") || "null");

  const queryClient = useQueryClient();
  const user = queryClient.getQueryData<HeaderUserData>(["user"]);
  const uiConfiguration = queryClient.getQueryData<{ forms: GenericForm[] }>([
    "UIConfiguration",
    user?.countryCode,
  ]);
  const claimFiltersSection =
    uiConfiguration?.forms.find((f) => f.name === "claimFilters")?.sections[0] ?? null;
  const { setMessages } = useContext(MessagesContext);
  const analytics = useAnalytics();
  const { data: claims = [], isLoading: isClaimsLoading } = useClaims();
  const [quickFilters, setQuickFilters] = useState(storedQuickFilters ?? QUICK_FILTERS);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [showDocumentModal, setShowDocumentModal] = useState(false);
  const [showMessagesModal, setShowMessagesModal] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const appliedFiltersFromSessionStorage = JSON.parse(
    sessionStorage.getItem(`${claimFiltersSection?.name}-claim-advancedFilters`) || "[]",
  );
  const [advancedFilters, setAdvancedFilters] = useState<Filter[]>(
    appliedFiltersFromSessionStorage,
  );
  const [pagination, setPagination] = useState({
    page: Number(sessionStorage.getItem("claimList-currentPage")) || 1,
    pageSize: Number(sessionStorage.getItem("claimList-pageSize")) || 10,
  });
  const [columnConfig, setColumnConfig] = useState<ClaimColumnConfiguration[]>(
    user?.preferences?.claimColumnView ?? getDefaultFixedColumns(),
  );
  const [isExportOpen, setIsExportOpen] = useState(false);

  const canPerformClaimDecision = useHasPermission([
    PERMISSIONS.APPROVAL.CAN_PERFORM_CLAIM_DECISION,
  ]);
  const canDownloadClaimList = useHasPermission([PERMISSIONS.CLAIM.CAN_DOWNLOAD_CLAIM_LIST]);

  const selectedClaim = claims.find((c) => c.claimId === selectedClaimId);

  const documentClaimId = showDocumentModal ? (selectedClaimId ?? "") : "";
  const { data: claimDetail } = useClaimById(documentClaimId);
  const { data: documentJob } = useJobById(showDocumentModal ? (claimDetail?.jobId ?? "") : "");
  const selectedClaimAttachments =
    documentJob?.job?.asset?.attachments ?? claimDetail?.job?.asset?.attachments ?? [];

  const CLAIM_COLUMNS = useMemo(() => getClaimListColumns(t), [t]);

  const visibleColumns = useMemo(
    () => getVisibleColumns(columnConfig).map((key) => key as string),
    [columnConfig],
  );

  const { handleToggleFilter, applyAdvancedFilters, resetAdvancedFilters } = useListFilterHandlers(
    setQuickFilters,
    setAdvancedFilters,
    setPagination,
    "claim",
  );

  const filteredClaims = useMemo(
    () => filterClaims(claims, quickFilters, searchValue, advancedFilters),
    [claims, quickFilters, searchValue, advancedFilters],
  );

  const activeFilterKeys = useMemo(
    () => [
      ...quickFilters
        .filter((filter: QuickFilter) => filter.selected)
        .map((filter: QuickFilter) => filter.key),
      ...advancedFilters.map((filter) => filter.name),
    ],
    [quickFilters, advancedFilters],
  );

  useListTracking({
    searchValue,
    activeFilterKeys,
    resultCount: filteredClaims.length,
    isLoading: isClaimsLoading,
  });

  const paginatedClaims = useMemo(() => {
    const startIndex = (pagination.page - 1) * pagination.pageSize;
    return filteredClaims.slice(startIndex, startIndex + pagination.pageSize);
  }, [filteredClaims, pagination.page, pagination.pageSize]);

  const handlePageChange = (page: number) => {
    sessionStorage.setItem("claimList-currentPage", page.toString());
    setPagination((prev) => ({ ...prev, page }));
  };

  const handlePageSizeChange = (option: string) => {
    sessionStorage.setItem("claimList-pageSize", option);
    sessionStorage.setItem("claimList-currentPage", "1");
    setPagination({ page: 1, pageSize: Number(option) });
  };

  const handleRowClick = (row: Claim) => {
    const navigateResult = navigate(getClaimNavigationPath(row.claimId));
    if (navigateResult instanceof Promise) {
      navigateResult.catch(() => undefined);
    }
  };

  const findClaim = (claimId: string) => claims.find((claim) => claim.claimId === claimId);

  const bulkApproveClaimsMutation = useBulkApproveClaims({
    onSuccess: (_, variables) => {
      setSelectedRows([]);
      queryClient.invalidateQueries({ queryKey: ["claims"] }).catch(() => undefined);
      queryClient.removeQueries({ queryKey: ["claim"] });
      const successTextMap = {
        APPROVED: t("successfulClaimsBulkApprove"),
        REJECTED: t("successfulClaimsBulkReject"),
        REVISED: t("successfulClaimsBulkRevise"),
      };
      setMessages((prev) => [
        ...prev,
        {
          type: "success",
          text: successTextMap[variables.decision] ?? t("successfulClaimsBulkApprove"),
          duration: 3000,
        },
      ]);
      const claimAction = toClaimAction(variables.decision);
      const claimStatus = toClaimStatus(variables.decision);
      if (claimAction && claimStatus) {
        for (const claimId of variables.claimIds) {
          const jobType = toJobType(findClaim(claimId)?.jobType);
          analytics.trackClaimReviewed({ claimStatus, claimAction, jobType });
        }
      }
    },
    onError: (error, variables) => {
      const errorTextMap = {
        APPROVED: t("errorClaimsBulkApprove"),
        REJECTED: t("errorClaimsBulkReject"),
        REVISED: t("errorClaimsBulkRevise"),
      };
      setMessages((prev) => [
        ...prev,
        {
          type: "error",
          text: errorTextMap[variables.decision] ?? t("errorClaimsBulkApprove"),
          duration: 3000,
        },
      ]);
      const failureReason = toFailureReason(error);
      for (const claimId of variables.claimIds) {
        const claim = findClaim(claimId);
        analytics.trackActionFailed({
          failedAction: AnalyticsEventName.CLAIM_REVIEWED,
          failureReason,
          claimStatus: toClaimStatus(claim?.status),
          jobType: toJobType(claim?.jobType),
        });
      }
    },
  });

  const handleBulkDecision = (decision: "APPROVED" | "REJECTED" | "REVISED") => {
    const messageMap = {
      APPROVED: "Approved after bulk review",
      REJECTED: "Rejected after bulk review",
      REVISED: "Revision requested after bulk review",
    };

    bulkApproveClaimsMutation.mutate({
      claimIds: selectedRows,
      decision,
      message: messageMap[decision],
    });
  };

  const splitActionButton = canPerformClaimDecision
    ? {
        primaryLabel: t("approve"),
        primaryAction: () => handleBulkDecision("APPROVED"),
        primaryDisabled: selectedRows.length === 0,
        optionsDisabled: selectedRows.length === 0,
        options: [
          {
            label: t("reject"),
            onClick: () => handleBulkDecision("REJECTED"),
            disabled: selectedRows.length === 0,
          },
          {
            label: t("revise"),
            onClick: () => handleBulkDecision("REVISED"),
            disabled: selectedRows.length === 0,
          },
        ],
      }
    : undefined;

  if (isClaimsLoading) {
    return (
      <div className="loading-container">
        <ActivityIndicator size="large" />
      </div>
    );
  }

  return (
    <div className="claims-list-container">
      <Filters
        quickFilters={quickFilters}
        filters={claimFiltersSection ?? undefined}
        applyAdvancedFilters={applyAdvancedFilters}
        resetAdvancedFilters={resetAdvancedFilters}
        onToggleFilter={handleToggleFilter}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        onSearchReset={() => setSearchValue("")}
        splitActionButton={splitActionButton}
        optionsContent={
          <>
            <CustomizeColumnsPopup
              columnConfig={columnConfig}
              setColumnConfig={setColumnConfig}
              getColumnOptions={getClaimColumns}
              isColumnDisabled={isColumnDisabled}
              getDefaultFixedColumns={getDefaultFixedColumns}
              saveVisibleColumns={saveVisibleColumns}
              saveErrorMessage={t("failedToSaveClaimColumnPreferences")}
              type="claims"
              isExportOpen={isExportOpen}
              setIsExportOpen={setIsExportOpen}
            />
            {canDownloadClaimList && (
              <>
                <div className="popover-divider"></div>
                <Button
                  icon="export"
                  mode="integrated"
                  as="button"
                  className="popover-button-primary"
                  onClick={() => setIsExportOpen?.(!isExportOpen)}
                >
                  {t("exportClaimList")}
                </Button>
              </>
            )}
          </>
        }
        type={"claim"}
      />
      <Table<Claim>
        data={paginatedClaims}
        columns={CLAIM_COLUMNS}
        visibleColumns={visibleColumns}
        getRowKey={(row) => row.claimId}
        getRowHref={(row) => getClaimNavigationPath(row.claimId)}
        onRowClick={handleRowClick}
        renderRowActions={(claim) => (
          <ClaimActionsFlyout
            claim={claim}
            setSelectedClaimId={setSelectedClaimId}
            setShowDocumentModal={setShowDocumentModal}
            setShowMessagesModal={setShowMessagesModal}
          />
        )}
        selectable={canPerformClaimDecision}
        selectedRows={selectedRows}
        onSelectionChange={setSelectedRows}
        isRowSelectable={(claim) => claim.status === "PENDING"}
        emptyListMessage="noClaimsFound"
      />
      <Pagination
        page={pagination.page}
        pageSize={pagination.pageSize}
        onPageChange={handlePageChange}
        onDropdownOptionChange={handlePageSizeChange}
        totalResults={filteredClaims.length}
      />
      {showMessagesModal && (
        <MessagesModal
          type="claim"
          jobId={selectedClaim?.jobId ?? ""}
          claimId={selectedClaimId ?? ""}
          isOpen={showMessagesModal}
          onClose={() => setShowMessagesModal(false)}
        />
      )}
      {showDocumentModal && (
        <DocumentsModal
          isOpen={showDocumentModal}
          attachments={selectedClaimAttachments}
          jobId={selectedClaim?.jobId ?? ""}
          onClose={() => setShowDocumentModal(false)}
          hideDelete={true}
        />
      )}
      {isExportOpen && <ClaimListExportDialog setIsExportOpen={setIsExportOpen} />}
    </div>
  );
}

export default ClaimList;
