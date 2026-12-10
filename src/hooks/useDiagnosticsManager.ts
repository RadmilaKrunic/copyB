import { useState, useEffect, useCallback, useRef, useMemo, useContext } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type {
  CountryConfig,
  AllowedPosition,
  discountBase,
} from "api/services/countryConfiguration/countryConfiguration";
import type { GenericOptionProps } from "components/generics/Field/GenericField.types";
import Field from "components/generics/Field/GenericField.types";
import Section from "components/generics/Section/GenericSection.types";
import Area from "components/generics/Area/GenericArea.types";
import type { RefObject, Dispatch, SetStateAction } from "react";
import {
  setDuplicatedArea,
  mapFieldToFieldMapping,
  syncFieldsToTabs,
  syncMaterialsWithForm,
} from "components/generics/utils";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { PERMISSIONS } from "utils/Permissions";
import type { HeaderUserData } from "api/services/header/action";
import type { Material } from "modules/ClaimManagement/ClaimOverview/Claims.types";
import { MessagesContext } from "../contexts/messagescontext";
import type { DefaultQuantities, ResolveDefaultQuantities } from "api/services/prices/prices.types";
import { isProtectedPosition } from "modules/JobManagement/JobOverview/SparePartsRow/materialPriceEditability";
import {
  isSamePartNumber,
  normalizePartNumber,
} from "modules/JobManagement/JobOverview/SparePartsRow/partNumberUtils";
import { resolveDiscountOnJobTypeChange } from "modules/JobManagement/JobOverview/SparePartsRow/jobTypeDiscountRepopulation";
import { scrollToTop } from "../utils/scrollToError";
import {
  SummaryDetail,
  SummaryDetailAll,
  SummaryPrice,
} from "@/modules/JobManagement/JobList/JobList.types";

// ── Types ──────────────────────────────────────────────────────────────────

export interface MaterialItem {
  position: string;
  partNumber: string;
  description: string;
  type: string;
  quantity: number;
  unitPrice: number;
  netAmount: number;
  tax: number;
  grossAmount: number;
  discount: number;
  discountAmount?: number;
  taxAmount: number;
  totalAmount: number;
  suggestedNetPrice?: number;
  /** null = backend has not decided the row status yet (shown as PENDING). */
  status?: string | null;
  materialId?: string;
  origin?: "specialMaterial" | "explosionDrawing";
  possibleJobTypes?: string[];
  isValidated?: boolean;
  /** True for rows added manually by the user (not loaded from API) */
  isNew?: boolean;
  order?: number;
  notBelongsToTool?: boolean;
  isPriceSetManually?: boolean;
  reimbursementPaymentMethod?: string | null;
  /**
   * Claims only: the API material this row was loaded from. Rows keep it through delete,
   * archive and restore, so the claim payload pairs each row with its own original.
   */
  sourceMaterial?: Material;
}

/** Status of a spare-part row in the archive. */
export const ARCHIVED_STATUS = "ARCHIVED";

const ZERO_SUMMARY_PRICE: SummaryPrice = {
  discount: 0,
  grossAmount: 0,
  netAmount: 0,
  suggestedNetPrice: 0,
  taxAmount: 0,
  totalAmount: 0,
  discountAmount: 0,
};

// ── Diagnostic field helpers ───────────────────────────────────────────────

export function computeIsChargeable(
  allFields: Field[],
  values: Record<string, unknown>,
): boolean | null {
  const typeFields = allFields.filter((f) => f.subtype === "diagnosticType");
  if (typeFields.length === 0) return null;
  return typeFields.some((f) => (values[f.name] as string) === "CHARGEABLE");
}

export function hasWarrantyOrProServiceItems(
  allFields: Field[],
  values: Record<string, unknown>,
): boolean {
  const typeFields = allFields.filter((f) => f.subtype === "diagnosticType");
  return typeFields.some((f) => {
    const type = (values[f.name] as string) ?? "";
    return type === "WARRANTY" || type === "SERVICE_OFFERING";
  });
}

export function getPendingInfo(
  fields: Field[],
  values: Record<string, unknown>,
): { pendingTypeFields: Field[]; hasChargeablePending: boolean; hasBoschInternalPending: boolean } {
  const typeFields = fields.filter((f) => f.subtype === "diagnosticType");
  const statusFields = fields.filter((f) => f.subtype === "diagnosticMaterialStatus");
  const actionType = (values.actionType as string) ?? "";
  const pendingTypeFields = typeFields.filter((_, i) => {
    const statusField = statusFields[i];
    return !statusField || (values[statusField.name] as string) !== "APPROVED";
  });
  const hasBoschInternalPending = pendingTypeFields.some((tf) => {
    const type = (values[tf.name] as string) ?? "";
    if (type === "COMMERCIAL_GOODWILL") return true;
    if (PREAPPROVAL_ACTION_TYPES.has(actionType) && PREAPPROVAL_JOB_TYPES.has(type)) return true;
    return false;
  });
  const hasChargeablePending = pendingTypeFields.some(
    (tf) =>
      (values[tf.name] as string) === "CHARGEABLE" ||
      (values[tf.name] as string) === "SPECIAL_CONTRACT",
  );
  return { pendingTypeFields, hasChargeablePending, hasBoschInternalPending };
}

const PREAPPROVAL_ACTION_TYPES = new Set([
  "NEW_TOOL_EXCHANGE",
  "SPARE_PARTS_EXCHANGE",
  "ACCESSORIES_EXCHANGE",
]);

const PREAPPROVAL_JOB_TYPES = new Set(["WARRANTY", "SERVICE_OFFERING"]);

export const getPositionAutofill = (
  t: TFunction<"translation", "app">,
): Record<string, { partNumber: string; description: string }> => ({
  LA: { partNumber: "1609888887", description: t("labourCost") },
  FR: { partNumber: "1609888888", description: t("freightCost") },
  PC: { partNumber: "1609888886", description: t("packagingCost") },
});

const POSITION_ORDER: Record<string, number> = {
  LA: 0,
  PN: 1,
  SP: 2,
  AC: 3,
  FR: 4,
  PC: 5,
};
const ARCHIVED_POSITION_OPTIONS: GenericOptionProps[] = Object.keys(POSITION_ORDER).map(
  (position) => ({ value: position, name: position }),
);
const SPECIAL_MATERIAL_POSITION_OPTION: GenericOptionProps = { value: "SM", name: "SM" };
const POSITION_VIEW_PERMISSIONS = {
  FR: PERMISSIONS.DIAGNOSTICS.CAN_VIEW_FREIGHT_ITEMS,
  PC: PERMISSIONS.DIAGNOSTICS.CAN_VIEW_PACKAGING_ITEMS,
} as const;

const POSITION_INSERT_PERMISSIONS = {
  FR: PERMISSIONS.DIAGNOSTICS.CAN_INSERT_AND_DELETE_FREIGHT_ITEMS,
  PC: PERMISSIONS.DIAGNOSTICS.CAN_INSERT_AND_DELETE_PACKAGING_ITEMS,
} as const;

const sortByPositionOrder = (positions: string[]): string[] =>
  [...positions].sort(
    (a, b) =>
      (POSITION_ORDER[a] ?? Number.MAX_SAFE_INTEGER) -
      (POSITION_ORDER[b] ?? Number.MAX_SAFE_INTEGER),
  );

const getOrderValue = (item: MaterialItem, fallbackIndex: number): number => {
  const parsed = Number(item.order);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallbackIndex + 1;
  return parsed;
};

const normalizeMaterialOrders = (items: MaterialItem[]): MaterialItem[] =>
  items.map((item, index) => ({ ...item, order: getOrderValue(item, index) }));

const sortMaterialsByOrder = (items: MaterialItem[]): MaterialItem[] =>
  [...normalizeMaterialOrders(items)].sort((a, b) => {
    const byOrder = getOrderValue(a, 0) - getOrderValue(b, 0);
    if (byOrder !== 0) return byOrder;
    return (
      (POSITION_ORDER[a.position] ?? Number.MAX_SAFE_INTEGER) -
      (POSITION_ORDER[b.position] ?? Number.MAX_SAFE_INTEGER)
    );
  });

enum QuantitySource {
  DEFAULT = "DEFAULT",
  FAULT_CODES = "FAULT_CODES",
  USER = "USER",
}

const resolveFaultCodesQuantity = (
  position: string,
  faultCodeValue: string | undefined,
  faultCodeLabourQuantity: number | undefined,
  defaultQuantity: number,
): number => {
  if (position === "LA" && faultCodeLabourQuantity !== undefined && faultCodeLabourQuantity !== 0)
    return faultCodeLabourQuantity;
  if (!faultCodeValue) return defaultQuantity;
  const parts = faultCodeValue.split(":");
  if (parts.length > 1) {
    const parsed = Number(parts[1]);
    return Number.isNaN(parsed) ? defaultQuantity : parsed;
  }
  return defaultQuantity;
};

/**
 * Quantity the matched diagnostic rule prescribes for a position, or undefined when the
 * position is not configured or its quantity is user-entered (quantitySource USER).
 */
export const resolveQuantityForPosition = (
  allowedPositions: AllowedPosition[],
  position: string,
  faultCodeValue?: string,
  faultCodeLabourQuantity?: number,
): number | undefined => {
  const posConfig = allowedPositions.find((p) => p.position === position);
  if (!posConfig) return undefined;
  // A rule without a quantity block (incomplete config) falls back to 1.
  const source = posConfig.quantity?.quantitySource;
  if (source === (QuantitySource.USER as string)) return 1;
  if (source === (QuantitySource.FAULT_CODES as string)) {
    return resolveFaultCodesQuantity(
      position,
      faultCodeValue,
      faultCodeLabourQuantity,
      posConfig.quantity.defaultQuantity,
    );
  }
  return posConfig.quantity?.defaultQuantity || 1;
};

/**
 * Type for a row added via "add row": the diagnostic-level jobType, else the
 * first enabled option of the row type dropdown.
 */
export function resolveNewRowType(
  allFields: Field[],
  formValues: Record<string, unknown>,
  currentJobType = "",
): string {
  const fromForm = typeof formValues.jobType === "string" ? formValues.jobType : "";
  const selected = fromForm || currentJobType;
  if (selected) return selected;
  const typeField = allFields.find((f) => f.subtype === "diagnosticType");
  const firstEnabled = typeField?.options?.find((o) => !o.disabled);
  return firstEnabled ? String(firstEnabled.value ?? "") : "";
}

const buildEmptyMaterial = (
  position: string,
  jobType: string,
  quantity: number,
  t: TFunction<"translation", "app">,
): MaterialItem => {
  const autofill = getPositionAutofill(t)[position];
  const base: MaterialItem = {
    position,
    partNumber: autofill?.partNumber ?? "",
    description: autofill?.description ?? "",
    type: jobType,
    quantity,
    unitPrice: 0,
    netAmount: 0,
    suggestedNetPrice: 0,
    tax: 0,
    taxAmount: 0,
    grossAmount: 0,
    discount: 0,
    totalAmount: 0,
    order: 0,
    isPriceSetManually: false,
  };
  return base;
};

/** Write a MaterialItem's values into the duplicate area's fields via subtype. */
export const buildRowValues = (
  areaFields: Field[],
  item: MaterialItem,
): Record<string, unknown> => {
  const mappingSubtype: Record<string, unknown> = {
    diagnosticPosition: item.position,
    archivedPosition: item.position,
    diagnosticPartNumber: item.partNumber,
    archivedPartNumber: item.partNumber,
    diagnosticDescription: item.description,
    archivedDescription: item.description,
    diagnosticType: item.type,
    archivedType: item.type,
    diagnosticQuantity: item.quantity,
    archivedQuantity: item.quantity,
    diagnosticUnitPrice: item.unitPrice,
    archivedUnitPrice: item.unitPrice,
    diagnosticNetAmount: item.netAmount,
    archivedNetAmount: item.netAmount,
    diagnosticSuggestedNetPrice: item.suggestedNetPrice || item.quantity * item.unitPrice,
    archivedSuggestedNetPrice: item.suggestedNetPrice || item.quantity * item.unitPrice,
    diagnosticTax: item.tax,
    archivedTax: item.tax,
    diagnosticTaxAmount: item.taxAmount,
    archivedTaxAmount: item.taxAmount,
    diagnosticGrossAmount: item.grossAmount,
    archivedGrossAmount: item.grossAmount,
    diagnosticDiscount: item.discount ?? 0,
    diagnosticDiscountHidden: item.discount ?? 0,
    diagnosticDiscountAmountHidden: item.discountAmount ?? 0,
    archivedDiscount: item.discount ?? 0,
    archivedDiscountAmountHidden: item.discountAmount ?? 0,
    diagnosticTotalAmount: item.totalAmount ?? 0,
    archivedTotalAmount: item.totalAmount ?? 0,
    diagnosticMaterialStatus: item.status ?? "PENDING",
    archivedMaterialStatus: item.status ?? ARCHIVED_STATUS,
    diagnosticMaterialId: item.materialId ?? "",
    notBelongsToTool: item.notBelongsToTool ?? "",
  };
  return areaFields.reduce(
    (acc, field) => {
      acc[field.name] = mappingSubtype[field.subtype ?? ""] ?? field.defaultValue ?? "";
      return acc;
    },
    {} as Record<string, unknown>,
  );
};
/** subtype → value for the fields shared by diagnosticsSummaryTotal and each
 *  diagnosticsSummaryDetailed row's own "total" breakdown. */
const mapSummaryPriceSubtypes = (price: Partial<SummaryPrice>): Record<string, unknown> => ({
  diagnosticSummarySuggestedNetPrice: price.suggestedNetPrice,
  diagnosticSummaryDiscountNet: price.discount,
  diagnosticSummaryNetAmount: price.netAmount,
  diagnosticSummaryTaxAmount: price.taxAmount,
  diagnosticSummaryGrossAmount: price.grossAmount,
  diagnosticSummaryDiscount: price.discount,
  diagnosticSummaryTotalAmount: price.totalAmount,
});

const mapAreaFields = (
  areaFields: Field[],
  mappingSubtype: Record<string, unknown>,
): Record<string, unknown> =>
  areaFields.reduce(
    (acc, field) => {
      acc[field.name] = mappingSubtype[field.subtype ?? ""] ?? field.defaultValue ?? "";
      return acc;
    },
    {} as Record<string, unknown>,
  );

export const getSummaryDetailedRowValues = (
  areaFields: Field[],
  item: SummaryDetail,
): Record<string, unknown> => {
  const total = item.total ?? ({} as Partial<SummaryPrice>);
  const materialRelated = item.materialRelated ?? ({} as Partial<SummaryPrice>);
  return mapAreaFields(areaFields, {
    ...mapSummaryPriceSubtypes(total),
    summaryDetailedJobType: item.jobType,
    diagnosticSummarySuggestedNetMaterial: materialRelated.suggestedNetPrice,
    diagnosticSummaryDiscountNetMaterial: materialRelated.discount,
    diagnosticSummaryNetAmountMaterial: materialRelated.netAmount,
    diagnosticSummaryTaxAmountMaterial: materialRelated.taxAmount,
    diagnosticSummaryGrossAmountMaterial: materialRelated.grossAmount,
    diagnosticSummaryDiscountMaterial: materialRelated.discount,
    diagnosticSummaryTotalAmountMaterial: materialRelated.totalAmount,
  });
};

/** Maps priceSummaryDetailed.total onto the single, non-duplicated diagnosticsSummaryTotal area. */
export const getSummaryTotalRowValues = (
  areaFields: Field[],
  total?: SummaryPrice,
): Record<string, unknown> => mapAreaFields(areaFields, mapSummaryPriceSubtypes(total ?? {}));

/** Repeated-row keys written by the materials effects; never restored from the Formik snapshot. */
const MANAGED_ROW_KEY_PREFIXES = [
  "diagnosticData_diagnosticsSpareParts",
  "claims_claimSpareParts",
  "claims_claimArchivedSpareParts",
];

/** Server-owned row and summary values a forced rebuild must not take from the form. */
const SERVER_ROW_KEY_PREFIXES = [
  ...MANAGED_ROW_KEY_PREFIXES,
  "diagnosticData_archivedSpareParts",
  "diagnosticData_diagnosticsSummary",
];

/**
 * The user's current, non-empty form values outside the given row lists. Initial-values
 * rebuilds keep them: Formik re-initializes from the initial values, so a stale action type
 * there would undo the user's change.
 */
function getFormValuesOutside(
  formValues: Record<string, unknown>,
  excludedPrefixes: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(formValues).filter(
      ([key, value]) =>
        !excludedPrefixes.some((prefix) => key.startsWith(prefix)) &&
        value !== "" &&
        value !== null &&
        value !== undefined,
    ),
  );
}

/**
 * Status shown on a reused row. undefined = keep the row's current status;
 * null = backend has not decided yet (new rows), so always PENDING, never the stale form value.
 * Explicit checks on purpose: `??` would treat null like undefined.
 */
function resolveRowStatus(apiStatus: string | null | undefined, currentStatus: unknown): string {
  if (apiStatus === undefined) {
    return typeof currentStatus === "string" && currentStatus !== "" ? currentStatus : "PENDING";
  }
  if (apiStatus === null || apiStatus === "") return "PENDING";
  return apiStatus;
}

/** Overlay status and type fields onto an existing values map from the current form state. */
function applyStatusAndTypeOverrides(
  baseValues: Record<string, unknown>,
  areaFields: Field[],
  item: Pick<MaterialItem, "status" | "type">,
  faultCodeDropdown: unknown,
): Record<string, unknown> {
  const result = { ...baseValues };
  const statusField = areaFields.find((f) => f.subtype === "diagnosticMaterialStatus");
  if (statusField) {
    result[statusField.name] = resolveRowStatus(item.status, result[statusField.name]);
  }
  const typeField = areaFields.find((f) => f.subtype === "diagnosticType");
  if (typeField && !faultCodeDropdown) {
    result[typeField.name] = item.type;
  }
  return result;
}

function shouldReuseExistingRowValues(params: {
  rowIndex: number;
  currentCount: number;
  livePosition: string;
  expectedPosition: string;
  forceRebuild: boolean;
  rowHasNoPrices: boolean;
}): boolean {
  const { rowIndex, currentCount, livePosition, expectedPosition, forceRebuild, rowHasNoPrices } =
    params;
  if (rowIndex >= currentCount) return false;
  if (livePosition !== expectedPosition) return false;
  if (forceRebuild) return false;
  return !rowHasNoPrices;
}

export function buildSummaryDetailedRowValues(params: {
  details?: SummaryDetail[];
  areas: Area[];
  fields: Field[];
}): Record<string, unknown> {
  const { details, areas, fields } = params;
  let rowValues: Record<string, unknown> = {};
  details?.forEach((item, idx) => {
    const area = areas[idx];
    if (!area) return;

    const areaFieldNameSet = new Set(area.fields.map((af) => af.name));
    const areaFields = fields.filter((f) => areaFieldNameSet.has(f.name));
    rowValues = { ...rowValues, ...getSummaryDetailedRowValues(areaFields, item) };
  });

  return rowValues;
}

export function buildMaterialsRowValues(params: {
  materials: MaterialItem[];
  areas: Area[];
  fields: Field[];
  formValues: Record<string, unknown>;
  currentCount: number;
  forceRebuild: boolean;
}): Record<string, unknown> {
  const { materials, areas, fields, formValues, currentCount, forceRebuild } = params;
  let rowValues: Record<string, unknown> = {};

  materials.forEach((item, idx) => {
    const area = areas[idx];
    if (!area) return;

    const areaFieldNameSet = new Set(area.fields.map((af) => af.name));
    const areaFields = fields.filter((f) => areaFieldNameSet.has(f.name));
    const positionField = areaFields.find((f) => f.subtype === "diagnosticPosition");
    const livePosition = positionField ? ((formValues[positionField.name] as string) ?? "") : "";
    const hasApiPrices = item.netAmount > 0 || item.grossAmount > 0 || item.totalAmount > 0;
    const rowHasNoPrices =
      Boolean(item.materialId) &&
      hasApiPrices &&
      areaFields
        .filter(
          (f) =>
            f.subtype === "diagnosticNetAmount" ||
            f.subtype === "diagnosticGrossAmount" ||
            f.subtype === "diagnosticTotalAmount" ||
            f.subtype === "diagnosticSuggestedNetPrice",
        )
        .every((f) => !Number(formValues[f.name]));

    const reuseExistingValues = shouldReuseExistingRowValues({
      rowIndex: idx,
      currentCount,
      livePosition,
      expectedPosition: item.position,
      forceRebuild,
      rowHasNoPrices,
    });

    if (reuseExistingValues) {
      const baseValues = Object.fromEntries(
        areaFields.filter((f) => f.name in formValues).map((f) => [f.name, formValues[f.name]]),
      );
      const existingValues = applyStatusAndTypeOverrides(
        baseValues,
        areaFields,
        item,
        formValues.faultCodeDropdown,
      );
      const descriptionField = areaFields.find((f) => f.subtype === "diagnosticDescription");
      if (descriptionField) {
        const currentDescription = existingValues[descriptionField.name];
        if (
          (typeof currentDescription !== "string" || !currentDescription.trim()) &&
          item.description
        ) {
          existingValues[descriptionField.name] = item.description;
        }
      }
      if (item.position === "LA") {
        const qtyField = areaFields.find((f) => f.subtype === "diagnosticQuantity");
        if (qtyField) {
          existingValues[qtyField.name] = item.quantity;
        }
      }
      rowValues = { ...rowValues, ...existingValues };
      return;
    }

    rowValues = { ...rowValues, ...buildRowValues(areaFields, item) };
  });

  return rowValues;
}

function withSpecialMaterialSpOption(params: {
  fields: Field[];
  rowValues: Record<string, unknown>;
  allowedPositions: AllowedPosition[];
  addSpecialMaterialsAllowed: boolean;
}): Field[] {
  const { fields, rowValues, allowedPositions, addSpecialMaterialsAllowed } = params;
  const spInAllowed = allowedPositions.some((p) => p.position === "SP");
  if (spInAllowed || !addSpecialMaterialsAllowed) {
    return fields;
  }

  const spPositionFieldNames = new Set(
    Object.entries(rowValues)
      .filter(([, v]) => v === "SP")
      .map(([k]) => k),
  );

  if (spPositionFieldNames.size === 0) {
    return fields;
  }

  const spOption: GenericOptionProps = { value: "SP", name: "SP" };
  return fields.map((f) => {
    if (f.subtype !== "diagnosticPosition" || !spPositionFieldNames.has(f.name)) return f;
    return { ...f, options: [...(f.options ?? []), spOption] };
  });
}

/** Areas and fields to add or remove so the spare-parts rows match `targetCount`. */
interface SparePartsAreaPlan {
  needed: number;
  newAreas: Area[];
  removeAreaNames: Set<string>;
  removeFieldNames: Set<string>;
  updatedFields: Field[];
  finalAreas: Area[];
}

function planSparePartsAreas(
  sparePartsAreas: Area[],
  targetCount: number,
  currentFields: Field[],
  tabName: string,
): SparePartsAreaPlan {
  const needed = targetCount - sparePartsAreas.length;
  const newAreas: Area[] = [];
  let removeAreaNames = new Set<string>();
  let removeFieldNames = new Set<string>();
  let updatedFields = [...currentFields];

  if (needed > 0) {
    const maxIndex = sparePartsAreas.reduce((max, a) => Math.max(max, a.index ?? 0), 0);
    for (let i = 0; i < needed; i++) {
      const cloned = structuredClone(sparePartsAreas[0]);
      cloned.label = "";
      const area = setDuplicatedArea(cloned, maxIndex + 1 + i, tabName);
      newAreas.push(area);
      updatedFields = [...updatedFields, ...area.fields.map((f) => mapFieldToFieldMapping(f))];
    }
  } else if (needed < 0) {
    // Remove excess areas (from the end, beyond index 0)
    const toRemove = sparePartsAreas.slice(targetCount);
    removeAreaNames = new Set(toRemove.map((a) => a.name));
    removeFieldNames = new Set(toRemove.flatMap((a) => a.fields.map((f) => f.name)));
    updatedFields = currentFields.filter((f) => !removeFieldNames.has(f.name));
  }

  return {
    needed,
    newAreas,
    removeAreaNames,
    removeFieldNames,
    updatedFields,
    finalAreas: computeFinalSparePartsAreas(needed, sparePartsAreas, newAreas, removeAreaNames),
  };
}

/**
 * Writes a plan to fields and tabs with functional updaters, so it composes with any other
 * hook (e.g. useClaimMaterialsManager) that shares the same setAllFields / setTabs.
 */
function applySparePartsAreaPlan(
  plan: SparePartsAreaPlan,
  addedFields: Field[],
  setters: {
    setAllFields: Dispatch<SetStateAction<Field[] | null>>;
    setTabs: Dispatch<SetStateAction<Section[]>>;
  },
): void {
  const { setAllFields, setTabs } = setters;
  if (plan.needed > 0) {
    setAllFields((prev) => [...(prev ?? []), ...addedFields]);
    setTabs((prev) =>
      prev.map((tab) =>
        tab.name === "diagnosticData" ? { ...tab, areas: [...tab.areas, ...plan.newAreas] } : tab,
      ),
    );
  } else if (plan.needed < 0) {
    setAllFields((prev) => (prev ?? []).filter((f) => !plan.removeFieldNames.has(f.name)));
    setTabs((prev) => prev.map((tab) => removeDiagnosticsAreas(tab, plan.removeAreaNames)));
  }
}

function computeFinalSparePartsAreas(
  needed: number,
  oldAreas: Area[],
  newAreas: Area[],
  removeAreaNames: Set<string>,
): Area[] {
  if (needed > 0) return [...oldAreas, ...newAreas];
  if (needed < 0) return oldAreas.filter((a) => !removeAreaNames.has(a.name));
  return oldAreas;
}

/** Blank values for every field of an area (used for the kept-but-unused summary template). */
function clearAreaValues(area: Area): Record<string, unknown> {
  return Object.fromEntries(area.fields.map((f) => [f.name, ""]));
}

function removeDiagnosticsAreas(tab: Section, removeAreaNames: Set<string>): Section {
  if (tab.name !== "diagnosticData") return tab;
  return {
    ...tab,
    areas: tab.areas.filter((area) => !removeAreaNames.has(area.name)),
  };
}

function removeArchivedArea(tab: Section, areaName: string): Section {
  if (tab.name !== "diagnosticData") return tab;
  return {
    ...tab,
    areas: tab.areas.filter((area) => area.name !== areaName),
  };
}

const SPARE_PARTS_PREFIX = "diagnosticData_diagnosticsSpareParts#";
/** Diagnostics rows are named #0..n-1 in row order, so form prices and ids map back by index. */
const SYNC_SERVER_OWNED = { syncServerOwnedFields: true };

/**
 * Copies the server status onto materials matched by materialId.
 * Returns `materials` unchanged when no status differs.
 */
export function syncMaterialStatusesFromAPI(
  materials: MaterialItem[],
  apiMaterials: Array<Record<string, unknown>>,
): MaterialItem[] {
  const statusById = new Map<string, string>();
  apiMaterials.forEach((m) => {
    if (typeof m.id === "string" && typeof m.status === "string") statusById.set(m.id, m.status);
  });

  let changed = false;
  const next = materials.map((item) => {
    if (!item.materialId) return item;
    const apiStatus = statusById.get(item.materialId);
    if (!apiStatus || apiStatus === item.status) return item;
    changed = true;
    return { ...item, status: apiStatus };
  });
  return changed ? next : materials;
}

/**
 * Returns the shifted key after deleting row `deletedIndex`.
 * Returns null  → key belonged to the deleted row (drop it).
 * Returns same  → key index < deletedIndex (keep as-is).
 * Returns new   → key index > deletedIndex (shift down by 1).
 */
const shiftSparePartsKey = (key: string, deletedIndex: number): string | null => {
  if (!key.startsWith(SPARE_PARTS_PREFIX)) return key;

  const tail = key.slice(SPARE_PARTS_PREFIX.length);
  let endOfIndex = 0;
  while (endOfIndex < tail.length && tail[endOfIndex] >= "0" && tail[endOfIndex] <= "9") {
    endOfIndex += 1;
  }

  if (endOfIndex === 0) return key;

  const currentIndex = Number(tail.slice(0, endOfIndex));
  const suffix = tail.slice(endOfIndex);
  if (currentIndex === deletedIndex) return null;
  if (currentIndex < deletedIndex) return key;
  return `${SPARE_PARTS_PREFIX}${currentIndex - 1}${suffix}`;
};

const shiftSparePartsArea = (area: Area, deletedIndex: number): Area => {
  const shiftedAreaName = shiftSparePartsKey(area.name, deletedIndex);
  if (!shiftedAreaName || shiftedAreaName === area.name) return area;
  const shiftedFields = area.fields.map((field) => {
    const shifted = shiftSparePartsKey(field.name, deletedIndex);
    if (!shifted || shifted === field.name) return field;
    return mapFieldToFieldMapping({ ...field, name: shifted });
  });
  return {
    ...area,
    name: shiftedAreaName,
    index: area.index !== undefined && area.index > deletedIndex ? area.index - 1 : area.index,
    fields: shiftedFields,
  };
};

/** Re-keys every spare-parts form value, dropping the deleted row. */
const reindexSparePartsValues = (
  values: Record<string, unknown>,
  deletedIndex: number,
): Record<string, unknown> => {
  const next: Record<string, unknown> = {};
  Object.entries(values).forEach(([key, value]) => {
    const shifted = shiftSparePartsKey(key, deletedIndex);
    if (shifted !== null) next[shifted] = value;
  });
  return next;
};

/**
 * Re-keys a per-field flag map (keyed by spare-parts field name) in place after a row delete,
 * so a flag set for the deleted row neither stays on its index nor lands on the row that moves up.
 */
const reindexSparePartsFlagsInPlace = (
  flags: Record<string, boolean> | null | undefined,
  deletedIndex: number,
): void => {
  if (!flags) return;
  const next = reindexSparePartsValues(flags, deletedIndex) as Record<string, boolean>;
  Object.keys(flags).forEach((key) => {
    delete flags[key];
  });
  Object.assign(flags, next);
};

// ── Hook ───────────────────────────────────────────────────────────────────

interface UseDiagnosticsManagerProps {
  diagnosticData:
    | {
        jobId?: string;
        materials?: unknown[];
        archivedMaterials?: unknown[];
        priceSummaryDetailed?: unknown;
      }
    | undefined;
  currentActionType: string;
  currentJobType: string;
  tabs: Section[];
  setTabs: React.Dispatch<React.SetStateAction<Section[]>>;
  allFields: Field[] | null;
  setAllFields: React.Dispatch<React.SetStateAction<Field[] | null>>;
  setInitialFormValues: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  skipFormResetRef: RefObject<boolean>;
  formValuesRef: RefObject<Record<string, unknown>>;
  arePricesValidated: boolean;
  setArePricesValidated: React.Dispatch<React.SetStateAction<boolean>>;
  /** When true, Effect 2 (rule-change rebuild) is skipped so API-loaded materials are preserved. */
  readOnly?: boolean;
  jobStatus?: string;
  /** Per part-number field "does not belong to tool" flags; re-keyed on row delete. */
  sparePartNotBelongsToToolRef?: RefObject<Record<string, boolean>>;
  /**
   * Backend default quantity of protected rows (LA, FR, PC). When it resolves null, the
   * country-config quantity stays.
   */
  resolveDefaultQuantities?: ResolveDefaultQuantities;
  /** Per autocomplete field validity flags; re-keyed on row delete. */
  autocompleteValidationRef?: RefObject<Record<string, boolean>>;
}

export interface UseDiagnosticsManagerReturn {
  materials: MaterialItem[];
  priceSummaryDetailedByJobType: SummaryDetail[];
  setPriceSummaryDetailedByJobType: React.Dispatch<React.SetStateAction<SummaryDetail[]>>;
  apiMaterialsLoaded: boolean;
  apiMaterialsEmpty: boolean;
  hasExistingDiagnostic: boolean;
  setMaterials: React.Dispatch<React.SetStateAction<MaterialItem[]>>;
  allowedPositions: AllowedPosition[];
  automaticRows: string[];
  positionDropdownOptions: GenericOptionProps[];
  addSpecialMaterialsAllowed: boolean;
  discountBase: discountBase;
  getPositionConfig: (position: string) => AllowedPosition | undefined;
  getQuantityForPosition: (
    position: string,
    faultCodeValue?: string,
    faultCodeLabourQuantity?: number,
  ) => number | undefined;
  onAddRow: (formValues?: Record<string, unknown>) => void;
  onDeleteRow: (areaName: string) => void;
  onRestoreRow: (areaName: string) => void;
  onAddMaterials: (items: ImportedMaterial[]) => void;
  getExistingPartNumbers: (formValues: Record<string, unknown>) => Set<string>;
  markAllValidated: () => void;
  markRowDirty: (areaIndex: number) => void;
  enableValidate: () => boolean;
  // resyncMaterialsFromAPI: (markValidated?: boolean) => void;
  canArchiveOnDelete: boolean;
  /**
   * Bumped once per deleted or restored spare-parts row, in the commit where rows, fields and
   * archived rows have settled. Consumers react to it to recalculate prices.
   */
  rowsChangedVersion: number;
}

export interface ImportedMaterial {
  position?: string;
  partNumber: string;
  description?: string;
  type?: string;
  quantity?: number;
  unitPrice?: number | null;
  origin?: "specialMaterial" | "explosionDrawing";
  possibleJobTypes?: string[];
}

/** Statuses where row deletion is permanent (no archiving). */
export const STATUSES_WITH_PERMANENT_DELETE = ["IN_DIAGNOSTICS"];

export const useDiagnosticsManager = ({
  diagnosticData,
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
  readOnly = false,
  jobStatus = "",
  sparePartNotBelongsToToolRef,
  autocompleteValidationRef,
  resolveDefaultQuantities,
}: UseDiagnosticsManagerProps): UseDiagnosticsManagerReturn => {
  const queryClient = useQueryClient();
  const { setMessages } = useContext(MessagesContext);

  // ── Country config ───────────────────────────────────────────────────────
  const userData = queryClient.getQueryData<HeaderUserData>(["user"]);
  const countryConfiguration = queryClient.getQueryData<CountryConfig>([
    "countryConfiguration",
    userData?.countryCode,
  ]);
  const diagnosticsConfiguration = countryConfiguration?.diagnosticsConfiguration;

  const hasDiagnosticsConfig = Boolean(diagnosticsConfiguration);
  const discountBase: discountBase =
    countryConfiguration?.diagnosticsConfiguration?.discountBase ?? "NET_PRICE";

  const matchedRule = (diagnosticsConfiguration?.rules ?? []).find(
    (e) => e.actionType === currentActionType && e.jobType === currentJobType,
  )?.rule;

  const userPermissions = userData?.permissions ?? [];
  const hasPermission = (permission: string): boolean => userPermissions.includes(permission);

  const allowedPositions: AllowedPosition[] = (matchedRule?.allowedPositions ?? []).filter((p) => {
    const requiredPermission =
      POSITION_VIEW_PERMISSIONS[p.position as keyof typeof POSITION_VIEW_PERMISSIONS];
    if (!requiredPermission) return true;
    return hasPermission(requiredPermission);
  });
  const automaticRows: string[] = matchedRule?.automaticRows ?? [];
  const addSpecialMaterialsAllowed =
    (diagnosticsConfiguration?.addSpecialMaterialsAllowed &&
      formValuesRef.current["actionType"] !== "NEW_TOOL_EXCHANGE" &&
      formValuesRef.current["actionType"] !== "SPARE_PARTS_EXCHANGE" &&
      formValuesRef.current["actionType"] !== "ACCESSORIES_EXCHANGE") ??
    false;

  const positionDropdownOptions = useMemo<GenericOptionProps[]>(
    () =>
      [...allowedPositions]
        .sort(
          (a, b) =>
            (POSITION_ORDER[a.position] ?? Number.MAX_SAFE_INTEGER) -
            (POSITION_ORDER[b.position] ?? Number.MAX_SAFE_INTEGER),
        )
        .map((p) => ({ value: p.position, name: p.position })),
    [allowedPositions],
  );

  const getPositionConfig = useCallback(
    (position: string) => allowedPositions.find((p) => p.position === position),
    [allowedPositions],
  );

  const getQuantityForPosition = useCallback(
    (
      position: string,
      faultCodeValue?: string,
      faultCodeLabourQuantity?: number,
    ): number | undefined =>
      resolveQuantityForPosition(
        allowedPositions,
        position,
        faultCodeValue,
        faultCodeLabourQuantity,
      ),
    [allowedPositions],
  );

  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [archivedMaterials, setArchivedMaterials] = useState<MaterialItem[]>([]);
  const [priceSummaryDetailed, setPriceSummaryDetailed] = useState<SummaryDetailAll>();

  const [apiMaterialsLoaded, setApiMaterialsLoaded] = useState(false);
  const [apiMaterialsEmpty, setApiMaterialsEmpty] = useState(false);
  const hasExistingDiagnostic = Boolean(diagnosticData?.jobId);

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const allFieldsRef = useRef(allFields);
  allFieldsRef.current = allFields;
  const allowedPositionsRef = useRef(allowedPositions);
  allowedPositionsRef.current = allowedPositions;
  const userPermissionsRef = useRef(userPermissions);
  userPermissionsRef.current = userPermissions;
  const automaticRowsRef = useRef(automaticRows);
  automaticRowsRef.current = automaticRows;
  const getQuantityForPositionRef = useRef(getQuantityForPosition);
  getQuantityForPositionRef.current = getQuantityForPosition;
  const resolveDefaultQuantitiesRef = useRef(resolveDefaultQuantities);
  resolveDefaultQuantitiesRef.current = resolveDefaultQuantities;
  const addSpecialMaterialsAllowedRef = useRef(addSpecialMaterialsAllowed);
  addSpecialMaterialsAllowedRef.current = addSpecialMaterialsAllowed;
  const discountBaseRef = useRef(discountBase);
  discountBaseRef.current = discountBase;
  const currentJobTypeRef = useRef(currentJobType);
  currentJobTypeRef.current = currentJobType;

  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const tRef = useRef(t);
  tRef.current = t;

  const hasSyncedFromAPIRef = useRef(false);
  const hasSyncedArchivedRef = useRef(false);
  const hasSyncedSummaryDetailedRef = useRef(false);
  const forceRebuildRef = useRef(false);
  /** Set by a rule change (Effect 2): an empty rebuilt list then clears the old rows. */
  const isRuleRebuildRef = useRef(false);
  const archivedForceRebuildRef = useRef(false);
  const jobStatusRef = useRef(jobStatus);
  jobStatusRef.current = jobStatus;
  /** Counts rows archived by user deletion since the last validate call. */
  const pendingArchivedDeletionsRef = useRef(0);
  /** Set by onDeleteRow (row archived) and onRestoreRow; Effect 3b bumps rowsChangedVersion. */
  const notifyAfterArchiveRebuildRef = useRef(false);
  const [rowsChangedVersion, setRowsChangedVersion] = useState(0);
  const shouldMarkValidatedRef = useRef(false);
  const prevRuleKeyRef = useRef("");
  const materialsRef = useRef(materials);
  materialsRef.current = materials;
  const archivedMaterialsRef = useRef(archivedMaterials);
  archivedMaterialsRef.current = archivedMaterials;
  const archivedTemplateRef = useRef<Area | null>(null);
  const priceSummaryDetailedRef = useRef(priceSummaryDetailed);
  priceSummaryDetailedRef.current = priceSummaryDetailed;

  const mapPrice = (
    m: Record<string, unknown>,
    position: string,
    description: string,
    price: Record<string, unknown>,
  ) => {
    const quantity = Number(m.quantity) || 1;
    const unitPrice = Number(price.unitPrice) || 0;
    const taxPercent = Number(price.tax) || 0;
    const discount = Number(price.discount) || 0;
    const netAmount = Number(price.netAmount) || 0;
    const taxAmount = Number(price.taxAmount) || 0;
    const grossAmount = Number(price.grossAmount) || 0;
    const discountAmount = Number(price.discountAmount) || 0;
    const totalAmount = Number(price.totalAmount) || 0;
    const suggestedNetPrice = Number(price.suggestedNetPrice) || 0;

    return {
      position,
      partNumber: (m.partNumber as string) ?? "",
      description,
      type: (m.jobType as string) ?? "",
      quantity,
      unitPrice,
      netAmount,
      tax: taxPercent,
      taxAmount,
      grossAmount,
      discount,
      discountAmount,
      totalAmount,
      suggestedNetPrice,
      status: (m.status as string) ?? undefined,
      materialId: (m.id as string) ?? undefined,
      isValidated: shouldMarkValidatedRef.current,
      order: Number(m.order) || 0,
      notBelongsToTool: (m.notBelongsToTool as boolean) ?? undefined,
      isPriceSetManually: false,
      ...(position === "SM" && {
        origin: "specialMaterial" as const,
        possibleJobTypes:
          Array.isArray(m.possibleJobTypes) &&
          m.possibleJobTypes.every((type) => typeof type === "string")
            ? m.possibleJobTypes
            : materialsRef.current.find(
                (item) =>
                  item.position === "SM" &&
                  isSamePartNumber(item.partNumber, m.partNumber as string),
              )?.possibleJobTypes,
      }),
    };
  };
  // Reset on new job
  //needs work
  useEffect(() => {
    hasSyncedFromAPIRef.current = false;
    hasSyncedArchivedRef.current = false;
    hasSyncedSummaryDetailedRef.current = false;
    prevRuleKeyRef.current = "";
    setApiMaterialsLoaded(false);
    setApiMaterialsEmpty(false);
    setMaterials([]);
    setArchivedMaterials([]);
    setPriceSummaryDetailed(undefined);
  }, [diagnosticData?.jobId]);

  //this is OK
  useEffect(() => {
    if (!diagnosticData) return;
    setApiMaterialsLoaded(true);
    const apiMaterials = diagnosticData.materials;
    setApiMaterialsEmpty(!apiMaterials || apiMaterials.length === 0);
  }, [diagnosticData]);

  /** Maps raw API material records into MaterialItem[] (Bug 6 tax-preservation merge
   *  included), sorted by order/position. Shared by Effect 1's diagnosticData-driven sync
   *  and applyRecalculatedMaterials's direct, immediate apply from a mutation response. */
  const buildMaterialsFromAPI = useCallback(
    (apiMaterials: Array<Record<string, unknown>>): MaterialItem[] => {
      const autofill = getPositionAutofill(tRef.current);
      const items: MaterialItem[] = apiMaterials.map((m) => {
        const position = (m.position as string) ?? "";
        const price = (m.price as Record<string, unknown>) ?? {};
        const description = autofill[position]?.description ?? (m.description as string) ?? "";
        return mapPrice(m, position, description, price);
      });
      shouldMarkValidatedRef.current = false;

      const allHaveIds = items.every((item) => !!item.materialId);
      if (allHaveIds) {
        items.forEach((item) => {
          item.isValidated = true;
        });
      }

      // Bug 6 fix: preserve tax for in-progress rows not yet returned by the API
      const mergedItems = items.map((item) => {
        if (item.materialId) return item; // API-sourced, use API tax
        const existing = materialsRef.current.find(
          (m) => m.position === item.position && !m.materialId,
        );
        if (existing && existing.tax > 0 && item.tax === 0) {
          return { ...item, tax: existing.tax };
        }
        return item;
      });

      const sorted = sortMaterialsByOrder(mergedItems);

      return sorted;
    },
    [],
  );

  // ── Effect 1: API data → materials list ───────────────────────────────────
  useEffect(() => {
    const apiMaterials = diagnosticData?.materials as Array<Record<string, unknown>> | undefined;
    if (!apiMaterials?.length || hasSyncedFromAPIRef.current) return;

    hasSyncedFromAPIRef.current = true;

    forceRebuildRef.current = false;
    setMaterials(buildMaterialsFromAPI(apiMaterials));
  }, [diagnosticData, buildMaterialsFromAPI, setArePricesValidated]);

  // ── Effect 1a: later API data → keep row statuses current ─────────────────
  // Effect 1 syncs once, so a status the server changes afterwards (e.g. APPROVED
  // after the customer answers REPAIR) would stay stale in materials[] and Effect 3
  // would write the old status back onto the row when the next item is added.
  useEffect(() => {
    if (!hasSyncedFromAPIRef.current) return;
    const apiMaterials = diagnosticData?.materials as Array<Record<string, unknown>> | undefined;
    if (!apiMaterials?.length) return;
    setMaterials((prev) => syncMaterialStatusesFromAPI(prev, apiMaterials));
  }, [diagnosticData]);

  // Follows every server response (initial fetch, recalculate, validate-and-save), not only
  // the first one: job types appear/disappear as rows change, and the detailed areas must
  // be rebuilt from the new breakdown. An empty breakdown is applied only once a non-empty
  // one was synced, so stale job-type rows get cleared.
  useEffect(() => {
    const priceSummary = diagnosticData?.priceSummaryDetailed as SummaryDetailAll;
    if (!priceSummary) return;
    if (!priceSummary.byJobType?.length && !hasSyncedSummaryDetailedRef.current) return;

    hasSyncedSummaryDetailedRef.current = true;
    setPriceSummaryDetailed(priceSummary);
  }, [diagnosticData]);

  // ── Effect 1b: API archived data → archivedMaterials list ─────────────────
  useEffect(() => {
    const apiArchived = diagnosticData?.archivedMaterials as
      | Array<Record<string, unknown>>
      | undefined;
    if (!apiArchived?.length || hasSyncedArchivedRef.current) return;

    hasSyncedArchivedRef.current = true;

    const items: MaterialItem[] = apiArchived.map((m) => {
      const position = (m.position as string) ?? "";
      const price = (m.price as Record<string, unknown>) ?? {};
      const description = (m.description as string) ?? "";
      return mapPrice(m, position, description, price);
    });

    archivedForceRebuildRef.current = true;
    setArchivedMaterials(items);
  }, [diagnosticData]);

  /** Writes backend default quantities onto protected rows; rebuilds the rows' form values. */
  const applyDefaultQuantities = (quantities: DefaultQuantities) => {
    const getQuantity = (item: MaterialItem) =>
      isProtectedPosition(item.position) ? quantities[item.position.toUpperCase()] : undefined;
    const hasChange = materialsRef.current.some((item) => {
      const quantity = getQuantity(item);
      return quantity !== undefined && quantity !== item.quantity;
    });
    if (!hasChange) return;
    forceRebuildRef.current = true;
    setMaterials((prev) =>
      prev.map((item) => {
        const quantity = getQuantity(item);
        return quantity === undefined ? item : { ...item, quantity };
      }),
    );
  };
  const applyDefaultQuantitiesRef = useRef(applyDefaultQuantities);
  applyDefaultQuantitiesRef.current = applyDefaultQuantities;

  // ── Effect 2: Rule change → rebuild materials list ────────────────────────
  useEffect(() => {
    if (readOnly) return;
    if (!currentActionType || !currentJobType) return;
    const ruleKey = `${currentActionType}__${currentJobType}`;
    const isFirstApplication = prevRuleKeyRef.current === "";
    const isSparePartsExchange = currentActionType === "SPARE_PARTS_EXCHANGE";

    // If country config hasn't loaded yet AND no API data has arrived, defer.
    // We do NOT commit prevRuleKeyRef so that when hasDiagnosticsConfig flips to
    // true (and this effect re-fires via the dep below) we apply the correct rules.
    if (!hasDiagnosticsConfig && !hasSyncedFromAPIRef.current) return;

    if (prevRuleKeyRef.current === ruleKey) return;
    prevRuleKeyRef.current = ruleKey;

    const hasMaterialWithoutId =
      (diagnosticData?.materials as Array<{ id?: unknown }> | undefined)?.some(
        (material) => !material?.id,
      ) ?? false;

    // If API data already populated the list, skip on first application
    if (isFirstApplication && hasSyncedFromAPIRef.current && !hasMaterialWithoutId) return;
    // Hide price fields whenever the rule changes so the user must re-validate
    setArePricesValidated(false);

    const allowed = allowedPositionsRef.current;
    const automatic = automaticRowsRef.current;
    const allowedSet = new Set(allowed.map((p) => p.position));
    const faultCode = (formValuesRef.current.faultCode as string) ?? "";
    const faultCodeLabourQty = Number(formValuesRef.current.faultCodeLabourQuantity) || 0;

    // Build fresh from automatic rows only.
    const positionsToAdd = sortByPositionOrder(automatic.filter((pos) => allowedSet.has(pos)));

    isRuleRebuildRef.current = true;
    setMaterials((prev) => {
      const automaticItems = positionsToAdd.map((pos) => {
        const qty = getQuantityForPositionRef.current(pos, faultCode, faultCodeLabourQty) ?? 1;
        return buildEmptyMaterial(pos, currentJobType, qty, tRef.current);
      });

      const spInAllowed = allowedSet.has("SP");
      const syncedMaterials = syncMaterialsWithForm(
        prev,
        formValuesRef.current,
        SPARE_PARTS_PREFIX,
        SYNC_SERVER_OWNED,
      );
      const preservedMaterialRows = prev
        .map((item, index) => {
          const livePartNumber = formValuesRef.current[
            `${SPARE_PARTS_PREFIX}${index}_sparePartNumber`
          ] as string;
          return item.position === "SM" && isSamePartNumber(item.partNumber, livePartNumber)
            ? syncedMaterials[index]
            : item;
        })
        .filter((item) => {
          if (item.position === "SM") return addSpecialMaterialsAllowedRef.current;
          if (item.position !== "SP") return false;
          if (item.origin === "specialMaterial") return addSpecialMaterialsAllowedRef.current;
          if (item.origin === "explosionDrawing") return spInAllowed;
          return false;
        });

      const rebuiltItems = [...automaticItems, ...preservedMaterialRows];

      if (isSparePartsExchange) {
        let seenSpRow = false;
        return normalizeMaterialOrders(
          rebuiltItems.filter((item) => {
            if (item.position !== "SP") return true;
            if (seenSpRow) return false;
            seenSpRow = true;
            return true;
          }),
        );
      }

      return normalizeMaterialOrders(rebuiltItems);
    });

    // Protected rows were built with the country-config quantity; replace it with the
    // backend default once it arrives, unless the rule changed again meanwhile.
    const resolveDefaults = resolveDefaultQuantitiesRef.current;
    if (resolveDefaults && positionsToAdd.some(isProtectedPosition)) {
      void resolveDefaults({
        ...formValuesRef.current,
        actionType: currentActionType,
        jobType: currentJobType,
      })
        .catch(() => null)
        .then((quantities) => {
          if (!quantities || prevRuleKeyRef.current !== ruleKey) return;
          applyDefaultQuantitiesRef.current(quantities);
        });
    }
  }, [
    readOnly,
    currentActionType,
    currentJobType,
    diagnosticData?.materials,
    formValuesRef,
    setArePricesValidated,
    hasDiagnosticsConfig,
  ]);

  // ── Effect 3: materials[] → areas + allFields + initialFormValues ─────────
  useEffect(() => {
    // A rule with no automatic rows rebuilds an empty list: the old rows must still go, and
    // the form must take the new action/job type, or a later form reset brings the old one back.
    const isRuleClear = materials.length === 0 && isRuleRebuildRef.current;
    isRuleRebuildRef.current = false;
    if (materials.length === 0 && !isRuleClear) return;

    const diagnosticTab = tabsRef.current.find((t) => t.name === "diagnosticData");
    if (!diagnosticTab) return;
    const sparePartsAreas = diagnosticTab.areas.filter(
      (a) => a.isMultiple && a.name.includes("diagnosticsSpareParts"),
    );
    const templateArea = sparePartsAreas[0];
    if (!templateArea) return;

    const currentFields = allFieldsRef.current ?? [];
    const isForced = forceRebuildRef.current;
    // The first area is the clone template and is never removed; it is emptied instead.
    const plan = planSparePartsAreas(
      sparePartsAreas,
      Math.max(materials.length, 1),
      currentFields,
      diagnosticTab.name,
    );
    const rowValues = isRuleClear
      ? clearAreaValues(templateArea)
      : buildMaterialsRowValues({
          materials,
          areas: plan.finalAreas,
          fields: plan.updatedFields,
          formValues: formValuesRef.current,
          currentCount: sparePartsAreas.length,
          forceRebuild: isForced,
        });

    if (plan.needed !== 0 || isForced) {
      skipFormResetRef.current = true;
      const fieldsWithSpOption = withSpecialMaterialSpOption({
        fields: plan.updatedFields,
        rowValues,
        allowedPositions: allowedPositionsRef.current,
        addSpecialMaterialsAllowed: addSpecialMaterialsAllowedRef.current,
      });
      applySparePartsAreaPlan(plan, fieldsWithSpOption.slice(currentFields.length), {
        setAllFields,
        setTabs,
      });
    }

    // A forced rebuild (e.g. default-parameter quantities landing in the same render as a
    // rule change) keeps only the header values: rows and summary come from the server.
    const keptFormValues = getFormValuesOutside(
      formValuesRef.current,
      isForced ? SERVER_ROW_KEY_PREFIXES : MANAGED_ROW_KEY_PREFIXES,
    );
    setInitialFormValues((prev) => ({ ...prev, ...keptFormValues, ...rowValues }));
    forceRebuildRef.current = false;
  }, [materials, setAllFields, setTabs, setInitialFormValues, formValuesRef, skipFormResetRef]);
  // ── Effect 3b: archivedMaterials[] → areas + allFields + initialFormValues ───
  useEffect(() => {
    // An archiving delete or a restore reports itself only once the archived rows are rebuilt
    // (Effect 3 rebuilds the active rows in the same flush), so the rowsChangedVersion
    // consumer sees the settled rows in fields and values.
    const shouldNotify = notifyAfterArchiveRebuildRef.current;
    notifyAfterArchiveRebuildRef.current = false;
    const notifyRowsChanged = () => {
      if (shouldNotify) setRowsChangedVersion((v) => v + 1);
    };
    if (archivedMaterials.length === 0) {
      notifyRowsChanged();
      return;
    }

    const currentTabs = tabsRef.current;
    const diagnosticTab = currentTabs.find((t) => t.name === "diagnosticData");
    if (!diagnosticTab) {
      notifyRowsChanged();
      return;
    }

    const archivedAreas = diagnosticTab.areas.filter(
      (a) => a.isMultiple && a.name.includes("archivedSpareParts"),
    );
    // Cache the template area the first time we see it so we can recreate
    // archived rows even after onRestoreRow removes the last area from tabs.
    if (archivedAreas.length > 0) {
      archivedTemplateRef.current ??= structuredClone(archivedAreas[0]);
    }
    const templateArea = archivedAreas[0] ?? archivedTemplateRef.current;
    if (!templateArea) {
      notifyRowsChanged();
      return;
    }

    const currentCount = archivedAreas.length;
    const targetCount = archivedMaterials.length;
    const needed = targetCount - currentCount;

    // Build new area templates if needed
    const newAreasAndFields: { area: Area; fields: Field[] }[] = [];
    if (needed > 0) {
      const baseIndex =
        archivedAreas.length === 0
          ? -1
          : archivedAreas.reduce((max, a) => Math.max(max, a.index ?? 0), 0);
      for (let i = 0; i < needed; i++) {
        const cloned = structuredClone(templateArea);
        // Preserve the label only for the first area (#0) — ArchivedSparePartsArea
        // uses area.label for the section title and only renders it for isFirstArea (#0).
        if (baseIndex + 1 + i !== 0) cloned.label = "";
        const area = setDuplicatedArea(cloned, baseIndex + 1 + i, diagnosticTab.name);
        const areaFields = area.fields.map((f) => mapFieldToFieldMapping(f));
        newAreasAndFields.push({ area, fields: areaFields });
      }
    }

    const allArchivedAreas = [...archivedAreas, ...newAreasAndFields.map((x) => x.area)];
    const newFieldsToAdd = newAreasAndFields.flatMap((x) => x.fields);

    // Compute form values for all archived rows
    const existingArchivedFields = (allFieldsRef.current ?? []).filter((f) =>
      f.name.includes("archivedSpareParts"),
    );
    const allArchivedFields = [...existingArchivedFields, ...newFieldsToAdd];
    let rowValues: Record<string, unknown> = {};
    archivedMaterials.forEach((item, idx) => {
      const area = allArchivedAreas[idx];
      if (!area) return;
      const areaFieldNameSet = new Set(area.fields.map((af) => af.name));
      const areaFields = allArchivedFields.filter((f) => areaFieldNameSet.has(f.name));
      rowValues = { ...rowValues, ...buildRowValues(areaFields, item) };
    });

    if (needed !== 0 || archivedForceRebuildRef.current) {
      skipFormResetRef.current = true;
      // Use functional update so this composes correctly with Effect 3's setAllFields call
      setAllFields((prev) => {
        const fields = [...(prev ?? []), ...newFieldsToAdd];
        return fields.map((f) => {
          if (f.subtype !== "archivedPosition") return f;
          if (f.options?.some((option) => option.value === "SM")) return f;
          return {
            ...f,
            options: [
              ...(f.options?.length ? f.options : ARCHIVED_POSITION_OPTIONS),
              SPECIAL_MATERIAL_POSITION_OPTION,
            ],
          };
        });
      });
      if (needed !== 0) {
        const newAreas = newAreasAndFields.map((x) => x.area);
        setTabs((prev) =>
          prev.map((tab) =>
            tab.name === "diagnosticData" ? { ...tab, areas: [...tab.areas, ...newAreas] } : tab,
          ),
        );
      }
    }

    setInitialFormValues((prev) => ({ ...prev, ...rowValues }));
    archivedForceRebuildRef.current = false;
    notifyRowsChanged();
  }, [
    archivedMaterials,
    setAllFields,
    setTabs,
    setInitialFormValues,
    formValuesRef,
    skipFormResetRef,
  ]);
  // ── Sync field options when positionDropdownOptions change ────────────────
  useEffect(() => {
    if (positionDropdownOptions.length === 0 || !allFields || allFields.length === 0) return;

    const spInOptions = positionDropdownOptions.some((o) => o.value === "SP");
    const spOption: GenericOptionProps = { value: "SP", name: "SP" };

    const updated = allFields.map((f) => {
      // Archived position fields use subtype "archivedPosition" and are not affected here
      if (f.subtype !== "diagnosticPosition") return f;
      // Claims tab fields are managed by ClaimContext, not by this hook
      if (f.name.startsWith("claims_")) return f;

      const currentValue = formValuesRef.current[f.name] as string;
      const options =
        !spInOptions && addSpecialMaterialsAllowedRef.current && currentValue === "SP"
          ? [...positionDropdownOptions, spOption]
          : positionDropdownOptions;
      return { ...f, options };
    });

    const changed = updated.some((f, i) => {
      if (f === allFields[i]) return false;
      if (f.subtype === "diagnosticPosition") {
        return JSON.stringify(f.options) !== JSON.stringify(allFields[i]?.options);
      }
      return true;
    });
    if (!changed) return;

    skipFormResetRef.current = true;
    setAllFields(updated);
    setTabs((prev) => syncFieldsToTabs(prev, updated));
  }, [positionDropdownOptions, allFields, setAllFields, setTabs, formValuesRef, skipFormResetRef]);

  // ── Public callbacks ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!priceSummaryDetailed?.byJobType) return;
    const byJobType = priceSummaryDetailed.byJobType;
    const currentTabs = tabsRef.current;
    const currentFields = allFieldsRef.current ?? [];

    const diagnosticTab = currentTabs.find((t) => t.name === "diagnosticData");
    if (!diagnosticTab) return;

    const diagnosticsSummaryDetailed = diagnosticTab.areas.filter(
      (a) => a.isMultiple && a.name.includes("diagnosticsSummaryDetailed"),
    );

    const templateArea = diagnosticsSummaryDetailed[0];

    if (!templateArea) return;
    const currentCount = diagnosticsSummaryDetailed.length;
    // The first area is the clone template and is never removed; with no job types it is
    // kept but emptied below so it matches no summary type.
    const targetCount = Math.max(byJobType.length, 1);
    const needed = targetCount - currentCount;
    const newAreas: Area[] = [];
    let removeAreaNames = new Set<string>();
    let removeFieldNames = new Set<string>();

    let updatedFields = [...currentFields];

    if (needed > 0) {
      const maxIndex = diagnosticsSummaryDetailed.reduce(
        (max, a) => Math.max(max, a.index ?? 0),
        0,
      );

      for (let i = 0; i < needed; i++) {
        const cloned = structuredClone(templateArea);
        cloned.label = "";
        const area = setDuplicatedArea(cloned, maxIndex + 1 + i, diagnosticTab.name);
        const areaFields = area.fields.map((f) => mapFieldToFieldMapping(f));
        newAreas.push(area);
        updatedFields = [...updatedFields, ...areaFields];
      }
    } else if (needed < 0) {
      // Remove excess areas (from the end, beyond index 0)
      const toRemove = diagnosticsSummaryDetailed.slice(targetCount);
      removeAreaNames = new Set(toRemove.map((a) => a.name));
      removeFieldNames = new Set(toRemove.flatMap((a) => a.fields.map((f) => f.name)));
      updatedFields = currentFields.filter((f) => !removeFieldNames.has(f.name));
    }

    const finalSparePartsAreas = computeFinalSparePartsAreas(
      needed,
      diagnosticsSummaryDetailed,
      newAreas,
      removeAreaNames,
    );

    const rowValues = buildSummaryDetailedRowValues({
      details: byJobType,
      areas: finalSparePartsAreas,
      fields: updatedFields,
    });
    if (!byJobType.length) {
      Object.assign(rowValues, clearAreaValues(templateArea));
    }

    if (needed !== 0 || forceRebuildRef.current) {
      skipFormResetRef.current = true;

      if (needed > 0) {
        const addedFields = updatedFields.slice(currentFields.length);
        setAllFields((prev) => [...(prev ?? []), ...addedFields]);
        setTabs((prev) =>
          prev.map((tab) =>
            tab.name === "diagnosticData" ? { ...tab, areas: [...tab.areas, ...newAreas] } : tab,
          ),
        );
      } else if (needed < 0) {
        setAllFields((prev) => (prev ?? []).filter((f) => !removeFieldNames.has(f.name)));
        setTabs((prev) => prev.map((tab) => removeDiagnosticsAreas(tab, removeAreaNames)));
      }
    }

    if (forceRebuildRef.current) {
      setInitialFormValues((prev) => ({ ...prev, ...rowValues }));
    } else {
      const currentFormWithoutRowFields = Object.fromEntries(
        Object.entries(formValuesRef.current).filter(
          ([k, v]) =>
            !k.startsWith("diagnosticData_diagnosticsSummaryDetailed") &&
            v !== "" &&
            v !== null &&
            v !== undefined,
        ),
      );
      setInitialFormValues((prev) => ({ ...prev, ...currentFormWithoutRowFields, ...rowValues }));
    }
    forceRebuildRef.current = false;
  }, [
    formValuesRef,
    priceSummaryDetailed,
    priceSummaryDetailed?.byJobType,
    setAllFields,
    setInitialFormValues,
    setTabs,
    skipFormResetRef,
  ]);

  // ── priceSummaryDetailed.total → diagnosticsSummaryTotal field values ──────
  // Independent of byJobType: total must populate (and stay populated) whenever
  // priceSummaryDetailed syncs, whether or not there's a byJobType breakdown.
  useEffect(() => {
    if (!priceSummaryDetailed) return;

    const diagnosticTab = tabsRef.current.find((t) => t.name === "diagnosticData");
    const totalArea = diagnosticTab?.areas.find((a) => a.name.includes("diagnosticsSummaryTotal"));
    if (!totalArea) return;

    const rowValues = getSummaryTotalRowValues(totalArea.fields, priceSummaryDetailed.total);
    setInitialFormValues((prev) => ({ ...prev, ...rowValues }));
  }, [priceSummaryDetailed, setInitialFormValues]);

  // Blocks a second add while the default quantity of a new protected row is loading.
  const addRowPendingRef = useRef(false);
  const onAddRow = useCallback(
    (formValues?: Record<string, unknown>) => {
      if (!formValues || addRowPendingRef.current) return;
      const perms = userPermissionsRef.current;
      const hasPositionPermission = (position: string): boolean => {
        const required =
          POSITION_INSERT_PERMISSIONS[position as keyof typeof POSITION_INSERT_PERMISSIONS];
        if (!required) return true;
        return perms.includes(required);
      };
      const allowed = allowedPositionsRef.current.filter((p) => hasPositionPermission(p.position));
      if (allowed.length > 0) {
        const current = allFieldsRef.current ?? [];
        const positionCounts: Record<string, number> = {};
        current
          .filter((f) => f.subtype === "diagnosticPosition")
          .forEach((f) => {
            const val = formValues[f.name] as string;
            if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
          });
        const totalRows = Object.values(positionCounts).reduce((s, c) => s + c, 0);
        const maxTotal = allowed.reduce((s, p) => s + p.maxCount, 0);
        if (totalRows >= maxTotal) return;
      }

      const current = allFieldsRef.current ?? [];
      const positionCounts: Record<string, number> = {};
      current
        .filter((f) => f.subtype === "diagnosticPosition")
        .forEach((f) => {
          const val = formValues[f.name] as string;
          if (val) positionCounts[val] = (positionCounts[val] ?? 0) + 1;
        });

      const nextPosition =
        [...allowed]
          .sort(
            (a, b) =>
              (POSITION_ORDER[a.position] ?? Number.MAX_SAFE_INTEGER) -
              (POSITION_ORDER[b.position] ?? Number.MAX_SAFE_INTEGER),
          )
          .find((p) => p.position !== "SM" && (positionCounts[p.position] ?? 0) < p.maxCount)
          ?.position ?? "";

      const configQty = nextPosition
        ? (getQuantityForPositionRef.current(
            nextPosition,
            (formValues.faultCode as string) ?? "",
            Number(formValues.faultCodeLabourQuantity) || 0,
          ) ?? 1)
        : 1;
      const addRow = (qty: number) => {
        const newItem = {
          ...buildEmptyMaterial(
            nextPosition,
            resolveNewRowType(allFieldsRef.current ?? [], formValues, currentJobTypeRef.current),
            qty,
            tRef.current,
          ),
        };
        setMaterials((prev) => {
          const syncedMaterials = syncMaterialsWithForm(
            prev,
            formValues,
            SPARE_PARTS_PREFIX,
            SYNC_SERVER_OWNED,
          );
          return normalizeMaterialOrders([...syncedMaterials, newItem]);
        });
        setArePricesValidated(false);
      };

      // Protected rows take the backend default quantity; country config is the fallback.
      const resolveDefaults = resolveDefaultQuantitiesRef.current;
      if (!resolveDefaults || !isProtectedPosition(nextPosition)) {
        addRow(configQty);
        return;
      }
      addRowPendingRef.current = true;
      void resolveDefaults(formValues)
        .catch(() => null)
        .then((quantities) => addRow(quantities?.[nextPosition.toUpperCase()] ?? configQty))
        .finally(() => {
          addRowPendingRef.current = false;
        });
    },
    [setArePricesValidated],
  );

  const onDeleteRow = useCallback(
    (areaName: string) => {
      const currentTabs = tabsRef.current;
      const currentFields = allFieldsRef.current ?? [];

      const diagnosticTab = currentTabs.find((t) => t.name === "diagnosticData");
      if (!diagnosticTab) return;

      // ── Delete of an active spare-parts row ──────────────────────────────
      const sparePartsAreas = diagnosticTab.areas.filter(
        (a) => a.isMultiple && a.name.includes("diagnosticsSpareParts"),
      );
      const areaIndex = sparePartsAreas.findIndex((a) => a.name === areaName);
      if (areaIndex === -1) return;

      let isArchived = false;
      const deletedMaterial = syncMaterialsWithForm(
        materialsRef.current,
        formValuesRef.current,
        SPARE_PARTS_PREFIX,
        SYNC_SERVER_OWNED,
      )[areaIndex];
      // Archive the row when the current status is not in the permanent-delete set.
      // A row without a materialId was never saved, so deleting it just removes it.
      if (
        !STATUSES_WITH_PERMANENT_DELETE.includes(jobStatusRef.current) &&
        deletedMaterial?.materialId
      ) {
        archivedForceRebuildRef.current = true;
        pendingArchivedDeletionsRef.current += 1;
        notifyAfterArchiveRebuildRef.current = true;
        isArchived = true;
        // The archived row shows ARCHIVED, not the status it had while active.
        setArchivedMaterials((prev) => [...prev, { ...deletedMaterial, status: ARCHIVED_STATUS }]);
      }

      const areaToRemove = sparePartsAreas[areaIndex];
      const fieldNamesToRemove = new Set(areaToRemove.fields.map((f) => f.name));

      // Remove deleted row keys then compact #N → #(N-1) for all higher indices.
      // This keeps form values, allFields names and area names in sync after deletion.
      const valuesWithoutDeleted = { ...formValuesRef.current };
      fieldNamesToRemove.forEach((name) => {
        delete valuesWithoutDeleted[name];
      });
      const compactedValues = reindexSparePartsValues(valuesWithoutDeleted, areaIndex);
      const compactedFields = currentFields
        .filter((f) => !fieldNamesToRemove.has(f.name))
        .map((f) => {
          const shifted = shiftSparePartsKey(f.name, areaIndex);
          if (shifted === null || shifted === f.name) return f;
          return mapFieldToFieldMapping({ ...f, name: shifted });
        });

      const compactedTabs = currentTabs.map((tab) => {
        if (tab.name !== "diagnosticData") return tab;
        const compactedAreas = tab.areas.flatMap((area) => {
          if (area.name === areaName) return [];
          const shiftedAreaName = shiftSparePartsKey(area.name, areaIndex);
          if (shiftedAreaName === null) return [];
          return [shiftSparePartsArea(area, areaIndex)];
        });
        return { ...tab, areas: compactedAreas };
      });

      skipFormResetRef.current = true;
      Object.keys(formValuesRef.current).forEach((key) => {
        const shifted = shiftSparePartsKey(key, areaIndex);
        if (shifted === null) {
          delete formValuesRef.current[key];
        } else if (shifted !== key) {
          formValuesRef.current[shifted] = formValuesRef.current[key];
          delete formValuesRef.current[key];
        }
      });
      // Row flags are keyed by field name like form values, so shift them the same way.
      reindexSparePartsFlagsInPlace(sparePartNotBelongsToToolRef?.current, areaIndex);
      reindexSparePartsFlagsInPlace(autocompleteValidationRef?.current, areaIndex);
      setInitialFormValues(compactedValues);
      setAllFields(compactedFields);
      setTabs(compactedTabs);
      setMaterials((prev) => {
        const updatedMaterials = prev.filter((_, i) => i !== areaIndex);
        const syncedMaterials = syncMaterialsWithForm(
          updatedMaterials,
          compactedValues,
          SPARE_PARTS_PREFIX,
          SYNC_SERVER_OWNED,
        );
        return normalizeMaterialOrders(syncedMaterials);
      });
      setArePricesValidated(false);
      // Permanent delete: rows and fields settle in this batch, so report it now.
      // An empty row (no part number) had no price, so its delete needs no recalculate.
      if (!isArchived && deletedMaterial?.partNumber) setRowsChangedVersion((v) => v + 1);
    },
    [
      setInitialFormValues,
      setAllFields,
      setTabs,
      formValuesRef,
      skipFormResetRef,
      setArePricesValidated,
      sparePartNotBelongsToToolRef,
      autocompleteValidationRef,
    ],
  );

  const onAddMaterials = useCallback(
    (items: ImportedMaterial[]) => {
      const existingPartNumbers = new Set(
        (allFieldsRef.current ?? [])
          .filter((f) => f.subtype === "diagnosticPartNumber")
          .map((f) => normalizePartNumber(formValuesRef.current[f.name] as string))
          .filter(Boolean),
      );
      const syncedMaterials = syncMaterialsWithForm(
        materialsRef.current,
        formValuesRef.current,
        SPARE_PARTS_PREFIX,
        SYNC_SERVER_OWNED,
      );
      syncedMaterials.forEach((item) =>
        existingPartNumbers.add(normalizePartNumber(item.partNumber)),
      );
      const chargeableDiscounts = syncedMaterials
        .filter((item) => !isProtectedPosition(item.position) && item.type === "CHARGEABLE")
        .map((item) => item.discount);

      const toAdd: MaterialItem[] = items
        .filter((m) => {
          const partNumber = normalizePartNumber(m.partNumber);
          if (!partNumber || existingPartNumbers.has(partNumber)) return false;
          existingPartNumbers.add(partNumber);
          return true;
        })
        .map((m) => {
          const type = m.type ?? (formValuesRef.current.jobType as string) ?? "";
          const base: MaterialItem = {
            position: m.position ?? "",
            partNumber: m.partNumber,
            description: m.description ?? "",
            type,
            quantity: m.quantity ?? 1,
            unitPrice: m.unitPrice ?? 0,
            netAmount: 0,
            tax: 0,
            taxAmount: 0,
            grossAmount: 0,
            discount:
              m.position === "SM"
                ? (resolveDiscountOnJobTypeChange("", type, "SM", chargeableDiscounts) ?? 0)
                : 0,
            totalAmount: 0,
            origin: m.origin,
            ...(m.possibleJobTypes && { possibleJobTypes: m.possibleJobTypes }),
          };
          return base;
        });

      if (toAdd.length === 0) return;
      setMaterials((prev) => {
        const existing = new Set(prev.map((item) => normalizePartNumber(item.partNumber)));
        const newItems = toAdd.filter(
          (item) => !existing.has(normalizePartNumber(item.partNumber)),
        );
        if (!newItems.length) return prev;
        let emptySlotsToReplace = newItems.length;
        const filteredPrev = prev.filter((m) => {
          if (m.partNumber !== "" || emptySlotsToReplace <= 0) return true;
          emptySlotsToReplace -= 1;
          return false;
        });
        return normalizeMaterialOrders([...filteredPrev, ...newItems]);
      });
      setArePricesValidated(false);
    },
    [formValuesRef, setArePricesValidated],
  );

  const onRestoreRow = useCallback(
    (areaName: string) => {
      const syncedMaterials = syncMaterialsWithForm(
        materials,
        formValuesRef.current,
        SPARE_PARTS_PREFIX,
        SYNC_SERVER_OWNED,
      );
      const currentTabs = tabsRef.current;
      const diagnosticTab = currentTabs.find((t) => t.name === "diagnosticData");
      if (!diagnosticTab) return;

      const archivedAreas = diagnosticTab.areas.filter(
        (a) => a.isMultiple && a.name.includes("archivedSpareParts"),
      );
      const areaIndex = archivedAreas.findIndex((a) => a.name === areaName);
      if (areaIndex === -1) return;

      const materialToRestore = archivedMaterialsRef.current[areaIndex];
      if (!materialToRestore) return;

      const existingPositionsCount = syncedMaterials.filter(
        (m) => m.position === materialToRestore.position,
      ).length;
      const maxCountForPosition = allowedPositions.find(
        (p) => p.position === materialToRestore.position,
      )?.maxCount;

      if (maxCountForPosition !== undefined && existingPositionsCount >= maxCountForPosition) {
        setMessages((prev) => [
          ...prev,
          {
            type: "error",
            text: t("restoreNotAllowed", {
              position: materialToRestore.position,
              maxCount: maxCountForPosition,
            }),
            duration: 5000,
          },
        ]);
        scrollToTop();
        return;
      }

      // Remove the archived area from tabs and its fields
      const areaToRemove = archivedAreas[areaIndex];
      const fieldNamesToRemove = new Set(areaToRemove.fields.map((f) => f.name));
      skipFormResetRef.current = true;
      setAllFields((prev) => (prev ?? []).filter((f) => !fieldNamesToRemove.has(f.name)));
      setTabs((prev) => prev.map((tab) => removeArchivedArea(tab, areaName)));

      setArchivedMaterials((prev) => prev.filter((_, i) => i !== areaIndex));
      pendingArchivedDeletionsRef.current = Math.max(0, pendingArchivedDeletionsRef.current - 1);
      notifyAfterArchiveRebuildRef.current = true;

      forceRebuildRef.current = true;
      setMaterials((prev) => {
        const syncedMaterials = syncMaterialsWithForm(
          prev,
          formValuesRef.current,
          SPARE_PARTS_PREFIX,
          SYNC_SERVER_OWNED,
        );
        return normalizeMaterialOrders([
          ...syncedMaterials,
          { ...materialToRestore, isValidated: false, status: "PENDING" },
        ]);
      });
      setArePricesValidated(false);
    },
    [
      setAllFields,
      setTabs,
      skipFormResetRef,
      setArePricesValidated,
      materials,
      allowedPositions,
      t,
      setMessages,
      formValuesRef,
    ],
  );

  const markAllValidated = useCallback(() => {
    setArePricesValidated(true);
    setMaterials((prev) => prev.map((m) => ({ ...m, isValidated: true })));

    pendingArchivedDeletionsRef.current = 0;
  }, [setArePricesValidated]);

  const markRowDirty = useCallback(
    (areaIndex: number) => {
      setMaterials((prev) =>
        prev.map((m, i) => (i === areaIndex ? { ...m, isValidated: false } : m)),
      );
      setArePricesValidated(false);
    },
    [setArePricesValidated],
  );

  const enableValidate = useCallback(() => {
    if (pendingArchivedDeletionsRef.current > 0) return true;

    return !arePricesValidated;
  }, [arePricesValidated]);

  const getExistingPartNumbers = useCallback((formValues: Record<string, unknown>): Set<string> => {
    const fields = allFieldsRef.current;
    if (!fields?.length) return new Set();
    return new Set(
      fields
        .filter((f) => f.subtype === "diagnosticPartNumber")
        .map((f) => formValues[f.name] as string)
        .filter(Boolean),
    );
  }, []);

  const setPriceSummaryDetailedByJobType = useCallback<Dispatch<SetStateAction<SummaryDetail[]>>>(
    (update) => {
      setPriceSummaryDetailed((prev) => ({
        total: prev?.total ?? ZERO_SUMMARY_PRICE,
        byJobType: typeof update === "function" ? update(prev?.byJobType ?? []) : update,
      }));
    },
    [],
  );

  return {
    materials,
    priceSummaryDetailedByJobType: priceSummaryDetailed?.byJobType ?? [],
    setPriceSummaryDetailedByJobType,
    apiMaterialsLoaded,
    apiMaterialsEmpty,
    hasExistingDiagnostic,
    setMaterials,
    allowedPositions,
    automaticRows,
    positionDropdownOptions,
    addSpecialMaterialsAllowed,
    discountBase,
    getPositionConfig,
    getQuantityForPosition,
    onAddRow,
    onDeleteRow,
    onRestoreRow,
    onAddMaterials,
    getExistingPartNumbers,
    markAllValidated,
    markRowDirty,
    enableValidate,
    canArchiveOnDelete: !STATUSES_WITH_PERMANENT_DELETE.includes(jobStatus),
    rowsChangedVersion,
  };
};
