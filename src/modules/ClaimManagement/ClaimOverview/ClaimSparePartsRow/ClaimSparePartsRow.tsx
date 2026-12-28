import { Icon } from "@bosch/react-frok";
import { useTranslation } from "react-i18next";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useFormikContext } from "formik";
import { useHasPermission } from "hooks/useHasPermission";
import Field from "components/generics/Field/GenericField.types";
import {
  SparePartsMainFields,
  SparePartsCollapsedSection,
} from "modules/JobManagement/JobOverview/SparePartsRow/SparePartsRow.components";
import { PERMISSIONS } from "utils/Permissions";
import { getQuantityEditPermission } from "modules/JobManagement/JobOverview/SparePartsRow/positionPermissions";
import { isProtectedPosition } from "modules/JobManagement/JobOverview/SparePartsRow/materialPriceEditability";
import { getPositionAutofill } from "hooks/useDiagnosticsManager";
import { useClaimContext } from "../ClaimContext";
import { GenericFormContext } from "components/generics/Form/GenericForm.context";
import { getClaimRowMaterialIndex } from "./ClaimSparePartsRow.utils";
import "modules/JobManagement/JobOverview/SparePartsRow/SparePartsRow.scss";

const TYPE_OPTIONS_DISABLED_FOR_INVALID_SPARE_PART = new Set(["WARRANTY", "SERVICE_OFFERING"]);

function ClaimSparePartsRow({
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
  const { allFields: allFormFields, sparePartNotBelongsToTool } = useContext(GenericFormContext);
  const {
    arePricesValidated,
    markRowDirty,
    allowedPositions,
    blockedPositions,
    positionDropdownOptions,
    canDeleteRows,
    automaticRows,
    materials,
    isClaimPending,
    isValidating,
  } = useClaimContext();

  const [isRowCollapsed, setIsRowCollapsed] = useState(arePricesValidated);

  const { values } = useFormikContext<Record<string, unknown>>();

  const collapsableFieldNames = new Set(
    fields
      .filter((field) => field.type === "price")
      .map((field) => field.fieldMapping?.originalName),
  );

  const areaNamePrefix = fields[0]?.fieldMapping?.nameStartsWith ?? "";
  const areaIndex = useMemo(
    () => getClaimRowMaterialIndex(areaNamePrefix, allFormFields ?? []),
    [areaNamePrefix, allFormFields],
  );

  const positionField = fields.find((f) => f.subtype === "diagnosticPosition");
  const positionValue = positionField ? ((values[positionField.name] as string) ?? "") : "";
  const isAutomaticRow = (automaticRows ?? []).includes(positionValue);
  const isNewRow = materials[areaIndex]?.isNew === true;

  // Quantity follows the job diagnostics rules: position-specific units permission,
  // and never on an approved row. A position blocked by the claim status (REVISED claim:
  // FR, PC; see claimPositionRestrictions) keeps its quantity fixed too.
  const quantityPermission = getQuantityEditPermission(positionValue);
  const hasQuantityPermission = useHasPermission(quantityPermission ? [quantityPermission] : []);
  const statusField = fields.find((f) => f.subtype === "diagnosticMaterialStatus");
  const isApprovedRow = statusField ? values[statusField.name] === "APPROVED" : false;
  const isBlockedPosition = blockedPositions.has(positionValue);
  const canEditQuantity = hasQuantityPermission && !isApprovedRow && !isBlockedPosition;

  const partNumberField = fields.find((f) => f.subtype === "diagnosticPartNumber");
  const partNumberValue = partNumberField ? ((values[partNumberField.name] as string) ?? "") : "";
  const isSparePartTypeRestricted =
    positionValue.toUpperCase() === "SP" &&
    (partNumberValue.trim().length === 0 ||
      sparePartNotBelongsToTool?.current[partNumberField?.name ?? ""] === true);

  // Same locks as a job diagnostics row: the position is fixed once both it and a part number
  // are set (still "Select" -> stays selectable), and LA / FR part number & description are fixed.
  const hasFixedPartNumber =
    isProtectedPosition(positionValue) && Boolean(getPositionAutofill(t)[positionValue]);
  const lockedNewRowSubtypes: Record<string, boolean> = {
    diagnosticPosition: partNumberValue !== "" && positionValue.trim() !== "",
    diagnosticPartNumber: hasFixedPartNumber,
    diagnosticDescription: hasFixedPartNumber,
  };

  const applyFieldPermissions = (field: Field): Field => {
    if (isDisabled || isClaimPending || isValidating) return { ...field, isDisabled: true };

    // The spare-part "type" dropdown stays editable for every row while the
    // claim is in edit mode, regardless of whether the row is newly added.
    if (field.subtype === "diagnosticType") return { ...field, isDisabled: false };

    if (field.subtype === "diagnosticQuantity") return { ...field, isDisabled: !canEditQuantity };

    if (isNewRow) {
      if (field.type === "price") return { ...field, isDisabled: true };
      return { ...field, isDisabled: lockedNewRowSubtypes[field.subtype ?? ""] ?? false };
    }

    return { ...field, isDisabled: true };
  };

  const isFirstRowRender = useRef(true);
  useEffect(() => {
    if (isFirstRowRender.current) {
      isFirstRowRender.current = false;
      return;
    }
    if (!arePricesValidated) return;
    markRowDirty(areaIndex);
  }, [markRowDirty, areaIndex, arePricesValidated]);

  const mainFields = fields.filter(
    (field) => !collapsableFieldNames.has(field.fieldMapping?.originalName || ""),
  );

  const collapsableFields = fields.filter((field) =>
    collapsableFieldNames.has(field.fieldMapping?.originalName || ""),
  );

  const hasPricesPopulated = collapsableFields.some((field) => {
    const val = Number(values[field.name]);
    return Number.isFinite(val) && val !== null;
  });
  const hasExpandablePrices = hasPricesPopulated;

  const areaPrefix = hasExpandablePrices ? collapsableFields[0]?.fieldMapping?.nameStartsWith : "";

  useEffect(() => {
    if (!hasPriceViewPermission) return;
    setIsRowCollapsed(arePricesValidated);
  }, [arePricesValidated, hasPriceViewPermission]);

  const positionFieldsWithDisabledOptions = useMemo(() => {
    const allowedMap = new Map(allowedPositions.map((p) => [p.position, p]));
    return fields.map((field) => {
      if (field.subtype !== "diagnosticPosition") return field;

      // Use options from country config if UIConfig doesn't define them
      const baseOptions =
        (field.options ?? []).length > 0 ? (field.options ?? []) : positionDropdownOptions;
      if (!baseOptions.length) return field;
      const options =
        positionValue === "SM" && !baseOptions.some((option) => option.value === "SM")
          ? [...baseOptions, { value: "SM", name: "SM" }]
          : baseOptions.filter((option) => positionValue === "SM" || option.value !== "SM");

      const thisFieldName = field.name;
      const positionCounts: Record<string, number> = {};
      allFormFields
        .filter(
          (f) =>
            f.subtype === "diagnosticPosition" &&
            f.name !== thisFieldName &&
            f.name.startsWith("claims_"),
        )
        .forEach((f) => {
          const val = values[f.name] as string;
          if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
        });

      const updatedOptions = options.map((opt) => {
        // A blocked position (REVISED claim: FR, PC) stays visible but can't be picked;
        // a row that already holds it keeps it.
        if (blockedPositions.has(opt.value as string) && opt.value !== values[thisFieldName]) {
          return { ...opt, disabled: true };
        }
        const config = allowedMap.get(opt.value as string);
        if (!config) return opt;
        const usedElsewhere = positionCounts[opt.value as string] ?? 0;
        return { ...opt, disabled: usedElsewhere >= config.maxCount };
      });

      // Prepend a disabled "Select" placeholder so the user must pick a real position
      const withSelect = [{ value: "", name: "SelectAnOption", disabled: true }, ...updatedOptions];

      return { ...field, options: withSelect };
    });
  }, [
    fields,
    allFormFields,
    values,
    allowedPositions,
    blockedPositions,
    positionDropdownOptions,
    positionValue,
  ]);

  const fieldsWithTypeOptionsDisabled = useMemo(
    () =>
      positionFieldsWithDisabledOptions.map((field) => {
        if (field.subtype !== "diagnosticType" || !field.options?.length) return field;
        if (!isSparePartTypeRestricted) return field;

        return {
          ...field,
          options: field.options.map((option) => {
            const optionValue = String(option.value ?? "").toUpperCase();
            if (!TYPE_OPTIONS_DISABLED_FOR_INVALID_SPARE_PART.has(optionValue)) return option;
            return { ...option, disabled: true };
          }),
        };
      }),
    [positionFieldsWithDisabledOptions, isSparePartTypeRestricted],
  );

  return (
    <div className="spare-parts-row-wrapper">
      <div className={`spare-parts-row ${hasPriceViewPermission ? "admin" : ""}`}>
        {hasPriceViewPermission && (
          <Icon
            iconName={`${isRowCollapsed ? "up" : "down"}`}
            className="arrow"
            data-testid={`${areaPrefix}arrow${isRowCollapsed ? "Up" : "Down"}`}
            aria-hidden="true"
            onClick={() => {
              if (!hasExpandablePrices) return;
              setIsRowCollapsed(!isRowCollapsed);
            }}
          />
        )}
        <SparePartsMainFields
          mainFields={mainFields}
          positionFieldsWithDisabledOptions={fieldsWithTypeOptionsDisabled}
          applyFieldPermissions={applyFieldPermissions}
        />
        {canDeleteRows && !isAutomaticRow && (
          <Icon
            className="spare-part-action"
            iconName="delete"
            title={t("delete")}
            onClick={() => onDeleteRow?.()}
          />
        )}
      </div>
      <SparePartsCollapsedSection
        isRowCollapsed={isRowCollapsed}
        hasPriceViewPermission={hasPriceViewPermission}
        collapsableFields={collapsableFields}
        applyFieldPermissions={applyFieldPermissions}
      />
    </div>
  );
}

export default ClaimSparePartsRow;
