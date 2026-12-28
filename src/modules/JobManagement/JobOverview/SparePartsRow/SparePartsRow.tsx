import { Icon } from "@bosch/react-frok";
import { useTranslation } from "react-i18next";
import GenericField from "components/generics/Field/GenericField";
import { useContext, useEffect, useMemo, useState } from "react";
import { useFormikContext } from "formik";
import { getPositionAutofill } from "hooks/useDiagnosticsManager";
import { useParams } from "react-router-dom";
import { useHasPermission } from "hooks/useHasPermission";
import { useQueryClient } from "@tanstack/react-query";
import CustomerMessageModal from "../CustomerMessageModal/CustomerMessageModal";
import ApprovalActionsFlyout from "../../../ClaimManagement/ApprovalList/ApprovalListTable/ApprovalActionsFlyout/ApprovalActionsFlyout";
import "./SparePartsRow.scss";
import Field from "components/generics/Field/GenericField.types";
import type { GenericOptionProps } from "components/generics/Field/GenericField.types";
import { SparePartsMainFields, SparePartsCollapsedSection } from "./SparePartsRow.components";
import { getPriceFieldEditability, isTotalEntryPosition } from "./materialPriceEditability";
import { useTotalAmountRangeEditability } from "./useTotalAmountRangeEditability";
import { POSITION_PERMISSIONS } from "./positionPermissions";
import { PERMISSIONS } from "utils/Permissions";
import { useDiagnosticsContext } from "../DiagnosticsContext";
import { GenericFormContext } from "components/generics/Form/GenericForm.context";
import type { User } from "types/user.type";
import { useSpecialMaterials } from "api/services/jobs/hooks";
import { isSamePartNumber } from "./partNumberUtils";

const EMPTY_JOB_TYPES: string[] = [];

const PROTECTED_POSITIONS = new Set(["LA", "FR", "PC"]);

const STATUSES_BLOCKING_DELETION = new Set([
  "IN_REPAIR",
  "REPAIR_DONE",
  "DELIVERED",
  "COMPLETED",
  "READY_FOR_REPAIR",
  "CUSTOMER_APPROVAL_PENDING",
]);

const STATUSES_DISABLING_ROW = new Set([
  "RETURN_UNASSEMBLY",
  "RETURN_ASSEMBLY",
  "CUSTOMER_APPROVAL_PENDING",
  "MULTIPLE_APPROVAL_PENDING",
]);

const EXCHANGE_ACTION_TYPES = new Set([
  "NEW_TOOL_EXCHANGE",
  "SPARE_PARTS_EXCHANGE",
  "ACCESSORIES_EXCHANGE",
]);
const SPARE_PARTS_EXCHANGE_ACTION_TYPES = new Set(["SPARE_PARTS_EXCHANGE"]);
const TYPE_OPTIONS_DISABLED_FOR_INVALID_SPARE_PART = new Set(["WARRANTY", "SERVICE_OFFERING"]);

const buildPositionCounts = (
  allFormFields: Field[],
  thisFieldName: string,
  values: Record<string, unknown>,
): Record<string, number> => {
  const positionCounts: Record<string, number> = {};
  allFormFields
    .filter((f) => f.subtype === "diagnosticPosition" && f.name !== thisFieldName)
    .forEach((f) => {
      const val = values[f.name] as string;
      if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
    });
  return positionCounts;
};

const computePositionOption = (
  opt: GenericOptionProps,
  positionCounts: Record<string, number>,
  allowedPositions: { position: string; maxCount: number }[],
  userPermissions: string[],
): GenericOptionProps => {
  const optPerms = POSITION_PERMISSIONS[opt.value as keyof typeof POSITION_PERMISSIONS] ?? null;
  if (optPerms && !userPermissions.includes(optPerms.canDelete)) {
    return { ...opt, disabled: true };
  }
  const config = allowedPositions.find((p) => p.position === opt.value);
  if (!config) return opt;
  const usedElsewhere = positionCounts[opt.value as string] ?? 0;
  return { ...opt, disabled: usedElsewhere >= config.maxCount };
};

function SparePartsRow({
  fields,
  onDeleteRow,
  isDisabled = false,
}: Readonly<{
  fields: Field[];
  onDeleteRow?: () => void;
  isDisabled?: boolean;
}>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const hasPriceViewPermission = useHasPermission([PERMISSIONS.DIAGNOSTICS.CAN_VIEW_PRICES]);
  const hasApproveCommercialGoodwillPermission = useHasPermission([
    PERMISSIONS.APPROVAL.CAN_APPROVE_COMMERCIAL_GOODWILL_ITEMS,
  ]);
  const {
    allFields: allFormFields,
    sparePartNotBelongsToTool,
    warrantyPanelInfo,
    isRepairAnswerLocked,
    fieldValueRanges,
    autocompleteValidation,
  } = useContext(GenericFormContext);
  const {
    arePricesValidated,
    allowedPositions,
    canArchiveOnDelete,
    jobStatus,
    discountBase,
    automaticRows,
    isValidating,
    materials,
    defaultParameterJobSource,
  } = useDiagnosticsContext();
  const [isRowCollapsed, setIsRowCollapsed] = useState(arePricesValidated);

  const queryClient = useQueryClient();
  const userPermissions = useMemo(
    () => queryClient.getQueryData<User>(["user"])?.permissions ?? [],
    [queryClient],
  );
  const isAscTechnician = useMemo(
    () => queryClient.getQueryData<User>(["user"])?.roles?.includes("ASC_TECHNICIAN") ?? false,
    [queryClient],
  );
  const hasPermission = (permission: string): boolean => userPermissions.includes(permission);
  const [isCustomerMessageModalOpen, setIsCustomerMessageModalOpen] = useState(false);
  const { jobId } = useParams<{ jobId: string }>();

  const positionField = fields.find((field) => field.subtype === "diagnosticPosition");
  const statusField = fields.find((field) => field.subtype === "diagnosticMaterialStatus");
  const typeField = fields.find((field) => field.subtype === "diagnosticType");
  const partNumberField = fields.find((field) => field.subtype === "diagnosticPartNumber");
  const partNumberFieldName = partNumberField?.name || "";

  const { values } = useFormikContext<Record<string, unknown>>();
  const positionValue = (values[positionField?.name || ""] as string) ?? "";
  const rowTypeValue = (values[typeField?.name || ""] as string) ?? "";
  const partNumberValue = (values[partNumberFieldName] as string) ?? "";
  const materialIdField = fields.find(
    (field) =>
      field.subtype === "diagnosticMaterialId" || field.fieldMapping?.originalName === "materialId",
  );
  const materialId = values[materialIdField?.name || ""] as string | undefined;
  const isSpecialMaterialRow = positionValue === "SM";
  const { data: specialMaterials } = useSpecialMaterials(
    isSpecialMaterialRow
      ? (defaultParameterJobSource?.countryCode ??
          queryClient.getQueryData<User>(["user"])?.countryCode ??
          "")
      : "",
  );
  const possibleJobTypes =
    specialMaterials?.find((material) => isSamePartNumber(material.partNumber, partNumberValue))
      ?.possibleJobTypes ??
    materials.find(
      (material) =>
        material.position === "SM" && isSamePartNumber(material.partNumber, partNumberValue),
    )?.possibleJobTypes ??
    EMPTY_JOB_TYPES;
  const quantityField = fields.find((field) => field.subtype === "diagnosticQuantity");
  const quantityFieldName = quantityField?.name;
  const quantityMaxValue = quantityField?.maxValue ?? 0;
  useEffect(() => {
    const ranges = fieldValueRanges?.current;
    if (!isSpecialMaterialRow || !ranges || !quantityFieldName) return;
    ranges[quantityFieldName] = { minValue: 0, maxValue: quantityMaxValue };
    return () => {
      delete ranges[quantityFieldName];
    };
  }, [fieldValueRanges, isSpecialMaterialRow, quantityFieldName, quantityMaxValue]);
  useEffect(() => {
    if (!isSpecialMaterialRow || !partNumberFieldName || !partNumberValue) return;
    if (autocompleteValidation) autocompleteValidation.current[partNumberFieldName] = true;
    if (sparePartNotBelongsToTool) sparePartNotBelongsToTool.current[partNumberFieldName] = false;
  }, [
    isSpecialMaterialRow,
    partNumberFieldName,
    partNumberValue,
    autocompleteValidation,
    sparePartNotBelongsToTool,
  ]);

  const isAutomaticRow = PROTECTED_POSITIONS.has(positionValue);
  // FR / PC: unit price and quantity are never edited; the user enters the total amount.
  const isTotalEntryRow = isTotalEntryPosition(positionValue);
  const isPnRow = positionValue === "PN";
  const hasHardcodedAutofill = !!getPositionAutofill(t)[positionValue];
  const isJobOnHold = values["isOnHold"] === true;
  const positionPerms =
    POSITION_PERMISSIONS[positionValue as keyof typeof POSITION_PERMISSIONS] ?? null;
  // Positions without a permission mapping are always deletable / editable.
  const canDeleteRow = !positionPerms || hasPermission(positionPerms.canDelete);
  const canEditQuantity = !positionPerms || hasPermission(positionPerms.canEditUnits);

  const isApproved = values[statusField?.name ?? ""] === "APPROVED";
  const isPending = values[statusField?.name ?? ""] === "PENDING";
  const isStatusDisabled = STATUSES_DISABLING_ROW.has(jobStatus ?? "");
  const isRowFullyDisabled = isDisabled || isApproved || isStatusDisabled || isValidating;

  const collapsableFieldNames = fields
    .filter((field) => field.type === "price")
    .map((field) => field.fieldMapping?.originalName);
  const collapsableFieldNamesSet = new Set(collapsableFieldNames);

  // A part picked in this session sets the ref; a row loaded from the API only has its
  // notBelongsToTool field, so fall back to that until the user resolves a part.
  const notBelongsToToolField = fields.find((field) => field.subtype === "notBelongsToTool");
  const loadedNotBelongsToTool = values[notBelongsToToolField?.name ?? ""];
  const sessionNotBelongsToTool = sparePartNotBelongsToTool?.current[partNumberFieldName];
  const partNotBelongsToTool =
    sessionNotBelongsToTool ??
    (loadedNotBelongsToTool === true || loadedNotBelongsToTool === "true");
  const isSparePartTypeRestricted =
    positionValue.toUpperCase() === "SP" &&
    (partNumberValue.trim().length === 0 || partNotBelongsToTool);
  const effectiveDiscountBase = discountBase ?? "GROSS_PRICE";
  const basePriceFieldEditability = getPriceFieldEditability(
    positionValue,
    rowTypeValue,
    effectiveDiscountBase,
  );

  const priceFieldEditability = useTotalAmountRangeEditability({
    fields,
    values,
    position: positionValue,
    rowType: rowTypeValue,
    materialId,
    baseEditability: basePriceFieldEditability,
  });

  const isAutofilledRow = (isAutomaticRow || isPnRow) && hasHardcodedAutofill;
  const mappedPositionOptions: Record<string, boolean> = {
    // Position locks once a part number is set, but only after a position was chosen:
    // a row still on "Select" keeps the dropdown open so the user can pick one.
    diagnosticPosition: partNumberValue !== "" && positionValue.trim() !== "",
    diagnosticQuantity: !canEditQuantity || isTotalEntryRow,
    // The unit price comes from the server on every row; FR / PC users edit the total instead.
    diagnosticUnitPrice: true,
    diagnosticPartNumber: isAutofilledRow || isSpecialMaterialRow,
    diagnosticDescription: isAutofilledRow || isSpecialMaterialRow,
  };

  const PRICE_FIELD_SUBTYPE_TO_EDITABILITY_KEY = {
    diagnosticDiscount: "discount",
    diagnosticTotalAmount: "totalAmount",
    diagnosticNetAmount: "netAmount",
  } as const;

  const applyFieldPermissions = (originalField: Field): Field => {
    const field =
      isSpecialMaterialRow && originalField.subtype === "diagnosticQuantity"
        ? { ...originalField, minValue: 0 }
        : originalField;
    if (isRowFullyDisabled) {
      return { ...field, isDisabled: true };
    }

    if (!field.subtype) {
      return field;
    }

    const editabilityKey =
      PRICE_FIELD_SUBTYPE_TO_EDITABILITY_KEY[
        field.subtype as keyof typeof PRICE_FIELD_SUBTYPE_TO_EDITABILITY_KEY
      ];
    if (editabilityKey) {
      return { ...field, isDisabled: !priceFieldEditability[editabilityKey] };
    }

    const isDisabledBySubtype = mappedPositionOptions[field.subtype] ?? false;
    if (isDisabledBySubtype) {
      return { ...field, isDisabled: true };
    }

    return field;
  };

  const isWarrantyIneligible = Boolean(
    warrantyPanelInfo?.isIneligible || !warrantyPanelInfo?.hasPurchaseDate,
  );
  const actionType = (values["actionType"] as string) ?? "";
  const isSparepartExchangeRow = SPARE_PARTS_EXCHANGE_ACTION_TYPES.has(actionType);
  const fieldsWithTypeOptionsDisabled = useMemo(
    () =>
      fields.map((field) => {
        if (field.subtype !== "diagnosticType" || !field.options?.length) return field;
        if (!isSpecialMaterialRow && !isSparePartTypeRestricted && !isWarrantyIneligible)
          return field;

        return {
          ...field,
          options: field.options.map((option) => {
            const optionValue = String(option.value ?? "").toUpperCase();
            if (isSpecialMaterialRow && !possibleJobTypes.includes(optionValue)) {
              return { ...option, disabled: true };
            }
            if (
              (!isSparePartTypeRestricted && !isWarrantyIneligible) ||
              !TYPE_OPTIONS_DISABLED_FOR_INVALID_SPARE_PART.has(optionValue) ||
              isSparepartExchangeRow
            )
              return option;
            return { ...option, disabled: true };
          }),
        };
      }),
    [
      fields,
      isSpecialMaterialRow,
      possibleJobTypes,
      isSparePartTypeRestricted,
      isWarrantyIneligible,
      isSparepartExchangeRow,
    ],
  );

  const mainFields = fieldsWithTypeOptionsDisabled.filter(
    (field) =>
      !collapsableFieldNamesSet.has(field.fieldMapping?.originalName || "") &&
      field.fieldMapping?.originalName !== "preApprovalCheckbox",
  );

  const checkboxField = fieldsWithTypeOptionsDisabled.find(
    (field) => field.fieldMapping?.originalName === "preApprovalCheckbox",
  );

  const collapsableFields = fieldsWithTypeOptionsDisabled.filter((field) =>
    collapsableFieldNamesSet.has(field.fieldMapping?.originalName || ""),
  );

  const hasPricesPopulated = collapsableFields.some((field) => {
    const val = Number(values[field.name]);
    return Number.isFinite(val);
  });
  const hasExpandablePrices = hasPricesPopulated || Boolean(materialId);
  // A saved row whose prices came back null (shown as 0, e.g. failed validation) stays collapsed
  // like an unvalidated row instead of opening on its materialId.
  const hasNonZeroPrice = collapsableFields.some((field) => {
    const val = Number(values[field.name]);
    return Number.isFinite(val) && val !== 0;
  });

  const areaPrefix = hasExpandablePrices ? collapsableFields[0]?.fieldMapping?.nameStartsWith : "";
  useEffect(() => {
    if (!hasPriceViewPermission) return;
    if (materialId && hasNonZeroPrice) {
      setIsRowCollapsed(true);
      return;
    }
    setIsRowCollapsed(arePricesValidated);
  }, [arePricesValidated, hasPriceViewPermission, materialId, hasNonZeroPrice]);

  const positionFieldsWithDisabledOptions = useMemo(() => {
    return fieldsWithTypeOptionsDisabled.map((field) => {
      if (field.subtype !== "diagnosticPosition") return field;
      const options =
        isSpecialMaterialRow && !field.options?.some((option) => option.value === "SM")
          ? [...(field.options ?? []), { value: "SM", name: "SM" }]
          : (field.options ?? []).filter((option) => isSpecialMaterialRow || option.value !== "SM");
      const positionCounts = buildPositionCounts(allFormFields, field.name, values);
      const updatedOptions = options.map((opt) =>
        computePositionOption(opt, positionCounts, allowedPositions, userPermissions),
      );
      return { ...field, options: updatedOptions };
    });
  }, [
    fieldsWithTypeOptionsDisabled,
    isSpecialMaterialRow,
    allFormFields,
    values,
    allowedPositions,
    userPermissions,
  ]);

  const isDeletionBlocked = jobStatus ? STATUSES_BLOCKING_DELETION.has(jobStatus) : false;
  const isExchangeAutoRow =
    EXCHANGE_ACTION_TYPES.has(actionType) && (automaticRows ?? []).includes(positionValue);

  const canShowDeleteIcon = () => {
    return (
      !isRepairAnswerLocked &&
      !isJobOnHold &&
      !isApproved &&
      canDeleteRow &&
      (!isDisabled || canArchiveOnDelete) &&
      !isDeletionBlocked &&
      positionValue !== "LA" &&
      !(isAscTechnician && jobStatus === "WAITING_FOR_APPROVAL")
    );
  };

  const renderRowActions = () => {
    if (isExchangeAutoRow) return null;

    if (hasApproveCommercialGoodwillPermission) {
      return isPending ? (
        <ApprovalActionsFlyout jobId={jobId} materialId={materialId} showJobDetailsAction={false} />
      ) : null;
    }

    if (canShowDeleteIcon()) {
      return (
        <Icon
          className="spare-part-action"
          iconName="delete"
          title={t("delete")}
          onClick={() => onDeleteRow?.()}
        />
      );
    }

    return null;
  };
  return (
    <div className="spare-parts-row-wrapper">
      <div className={`spare-parts-row ${hasPriceViewPermission ? "admin" : ""}`}>
        {checkboxField && (
          <GenericField
            field={{
              ...checkboxField,
              isDisabled: !isPending,
            }}
          />
        )}
        {hasPriceViewPermission && (
          <Icon
            iconName={`${isRowCollapsed ? "up" : "down"}`}
            className="arrow"
            data-testid={`${areaPrefix}arrow${isRowCollapsed ? "Up" : "Down"}`}
            aria-hidden="true"
            onClick={() => {
              if (!hasExpandablePrices) {
                return;
              }
              setIsRowCollapsed(!isRowCollapsed);
            }}
          />
        )}
        <SparePartsMainFields
          mainFields={mainFields}
          positionFieldsWithDisabledOptions={positionFieldsWithDisabledOptions}
          applyFieldPermissions={applyFieldPermissions}
        />
        {renderRowActions()}
      </div>
      <SparePartsCollapsedSection
        isRowCollapsed={isRowCollapsed}
        hasPriceViewPermission={hasPriceViewPermission}
        collapsableFields={collapsableFields}
        applyFieldPermissions={applyFieldPermissions}
      />
      {jobId && (
        <CustomerMessageModal
          jobId={jobId}
          isOpen={isCustomerMessageModalOpen}
          onClose={() => setIsCustomerMessageModalOpen(false)}
          title={t("areYouSureYouWantToRejectThisRepair?")}
          placeholder={t("ReasonForRejection")}
        />
      )}
    </div>
  );
}

export default SparePartsRow;
