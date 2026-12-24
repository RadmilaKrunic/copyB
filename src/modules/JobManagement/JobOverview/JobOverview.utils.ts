import Section from "components/generics/Section/GenericSection.types";
import Field, { WarrantyInfoPayload } from "components/generics/Field/GenericField.types";
import GenericForm, { ActionMandatoryFields } from "components/generics/Form/GenericForm.types";
import { WarrantyCheckRequest, WarrantyCheckResponse } from "api/services/orders/orders.types";
import { type ValidateAndSaveResponse } from "api/services/jobs/action";
import { JobDiagnostic, JobOverviewItem } from "../JobList/JobList.types";
import {
  buildWarrantyCheckPayloadFromFieldNames,
  updateWarrantyFields,
} from "../CreateJob/CreateJob.warranty.utils";

export const buildJobOverviewWarrantyCheckPayload = (
  values: Record<string, unknown>,
  countryCode?: string,
): WarrantyCheckRequest | null => {
  return buildWarrantyCheckPayloadFromFieldNames(
    values,
    {
      brandFieldName: "brand",
      bareToolNumberFieldName: "baretoolNumber",
      serialNumberFieldName: "serialNumber",
      purchaseDateFieldName: "purchaseDate",
    },
    countryCode,
  );
};

export const withSectionSaveMandatoryFields = (
  mandatoryFields: Record<string, ActionMandatoryFields> | null,
  form: GenericForm | null,
): Record<string, ActionMandatoryFields> | null => {
  if (!mandatoryFields) return null;
  const result = { ...mandatoryFields };
  form?.sections
    .flatMap((section) => section.actions ?? [])
    .forEach(({ onAction, mandatoryFields: fieldList = [] }) => {
      if (onAction === "onSaveCustomer" || onAction === "onSaveAsset") {
        result[onAction] = { fieldList };
      }
    });
  return result;
};

export const updateJobOverviewWarrantyTabs = (
  tabs: Section[],
  response: WarrantyCheckResponse,
  warrantyInfoPayload: WarrantyInfoPayload | null,
): Section[] => {
  return tabs.map((tab) => {
    if (tab.name !== "assetData") return tab;

    return {
      ...tab,
      areas: tab.areas.map((area) => {
        if (area.name === "customerWish") {
          return {
            ...area,
            fields: updateWarrantyFields(area.fields, response, warrantyInfoPayload) ?? area.fields,
          };
        }

        if (area.name !== "warrantyDetails") {
          return area;
        }

        return {
          ...area,
          fields: updateWarrantyFields(area.fields, response, warrantyInfoPayload) ?? area.fields,
        };
      }),
    };
  });
};

export const extractDiagnosticFromValidateResponse = (
  data: ValidateAndSaveResponse,
  jobId?: string,
): JobDiagnostic | undefined => {
  if ((data as any).diagnostic) return (data as any).diagnostic;

  const hasTopLevelDiagnosticData =
    Array.isArray((data as any).materials) ||
    Array.isArray((data as any).archivedMaterials) ||
    !!(data as any).priceSummary ||
    !!(data as any).priceSummaryDetailed ||
    typeof (data as any).actionType === "string" ||
    typeof (data as any).jobType === "string";

  if (!hasTopLevelDiagnosticData || !jobId) return undefined;
  const responce = { ...(data as any), jobId } as JobDiagnostic;
  return responce;
};

const MATERIAL_PRICE_KEYS = [
  "unitPrice",
  "suggestedNetPrice",
  "netAmount",
  "tax",
  "taxAmount",
  "grossAmount",
  "discount",
  "discountAmount",
  "totalAmount",
] as const;

const SUMMARY_PRICE_KEYS = [
  "suggestedNetPrice",
  "netAmount",
  "taxAmount",
  "grossAmount",
  "discount",
  "discountAmount",
  "totalAmount",
] as const;

const zeroPrices = (keys: readonly string[], price: Record<string, unknown> = {}) => {
  const zeroed: Record<string, unknown> = { ...price };
  keys.forEach((key) => {
    zeroed[key] = price[key] ?? 0;
  });
  return zeroed;
};

/** A summary of all zeros, no job-type breakdown. */
export const getZeroPriceSummaryDetailed = () => ({
  total: zeroPrices(SUMMARY_PRICE_KEYS),
  byJobType: [],
});

/** True when a validate / save response has no usable summary (missing or null). */
export const isPriceSummaryMissing = (summary: unknown): boolean =>
  summary === null || summary === undefined;

/**
 * Validate / save responses without a summary still show the total row with all amounts 0.
 * `key` is `priceSummaryDetailed` (job diagnostic) or `claimPriceSummaryDetailed` (claim).
 */
export const withZeroPriceSummary = <T extends object>(data: T, key: string): T => {
  if (!isPriceSummaryMissing((data as Record<string, unknown>)[key])) return data;
  return { ...data, [key]: getZeroPriceSummaryDetailed() };
};

/** Form values that select "totalSummary" on every summary-type radio group. */
export const getTotalSummaryTypeValues = (fields: Field[]): Record<string, string> =>
  Object.fromEntries(
    fields
      .filter((f) => f.subtype === "diagnosticSummaryType")
      .map((f) => [f.name, "totalSummary"]),
  );

/**
 * The form mapper keeps the old value when the API sends null. A null material id means a new
 * line (part number changed) and becomes "". Null prices (price not available, failed
 * validation) become 0, and a null priceSummaryDetailed zeroes the summary total. Otherwise the
 * rows and summary keep the previous part's values and validate-and-save sends them again.
 */
export const clearNullMaterialValues = (job: JobOverviewItem): JobOverviewItem => {
  const diagnostic = job.diagnostic;
  const materials = diagnostic?.materials;
  if (!diagnostic || !Array.isArray(materials)) return job;

  const clearedMaterials = materials.map((material) => {
    if (!material) return material;
    const price = (material.price ?? {}) as Record<string, unknown>;
    return { ...material, id: material.id ?? "", price: zeroPrices(MATERIAL_PRICE_KEYS, price) };
  });

  const cleared = { ...diagnostic, materials: clearedMaterials } as JobDiagnostic;
  if (diagnostic.priceSummaryDetailed === null) {
    (cleared as unknown as Record<string, unknown>).priceSummaryDetailed =
      getZeroPriceSummaryDetailed();
  }
  return { ...job, diagnostic: cleared };
};

/**
 * False when the server returned `priceSummaryDetailed: null` (recalculation without prices,
 * nothing validated yet). Validate / save responses never hide it: see `withZeroPriceSummary`.
 */
export const hasPriceSummary = (diagnostic?: JobDiagnostic): boolean =>
  (diagnostic as { priceSummaryDetailed?: unknown } | undefined)?.priceSummaryDetailed !== null;

const PRICE_AMOUNT_KEYS = ["unitPrice", "netAmount", "grossAmount", "totalAmount"];

const isPriceAmount = (value: unknown): boolean =>
  (typeof value === "number" && Number.isFinite(value)) ||
  (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)));

/** A priced material has at least one amount from the server. 0 counts: free rows are priced. */
const hasServerPrice = (price: unknown): boolean => {
  if (!price || typeof price !== "object") return false;
  const p = price as Record<string, unknown>;
  return PRICE_AMOUNT_KEYS.some((key) => isPriceAmount(p[key]));
};

/**
 * True when the latest server response has a priced material. Read from the response,
 * not from the manager's materials[]: that list syncs from the API only once, so after a failed
 * first validation (null prices) it would keep zeros and hide the summary for good.
 * Amounts of 0 count as priced (e.g. a warranty accessory exchange where every row is free),
 * only null / missing prices mean the server did not price the rows.
 * Undefined when the response has no materials (caller falls back to its own rows).
 */
export const hasServerMaterialPrices = (diagnostic?: JobDiagnostic): boolean | undefined => {
  const materials = diagnostic?.materials;
  if (!Array.isArray(materials) || materials.length === 0) return undefined;
  return materials.some((m) => hasServerPrice(m?.price));
};

/** Root of the diagnostic payload in `mapValuesToAPI` output; recalculation sends only this part. */
const DIAGNOSTIC_PAYLOAD_ROOT = "diagnostic";

/**
 * Keeps the validation errors of every field that goes into the recalculate payload
 * (`attributeMapping` under `diagnostic.`): all spare-part rows plus diagnostic header fields.
 */
export const getRecalculationPayloadErrors = (
  allFields: Field[],
  formErrors: Record<string, string>,
): Record<string, string> => {
  const payloadErrors: Record<string, string> = {};
  allFields.forEach((f) => {
    if (f.fieldMapping?.parentMap?.[0] === DIAGNOSTIC_PAYLOAD_ROOT && formErrors[f.name]) {
      payloadErrors[f.name] = formErrors[f.name];
    }
  });
  return payloadErrors;
};

/** Recalculation skips empty values only; `0` is a valid quantity, price or discount. */
export const isRecalculationValueEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === "";

/** Field name (`fieldMapping.originalName`) -> recalculation change type, when they differ. */
const RECALCULATION_CHANGE_TYPES: Record<string, string> = {
  type: "jobType",
  sparePartNumber: "partNumber",
  position: "position",
  summarySubtotalMaterial: "summaryNetAmount",
  summaryTotalAmountMaterial: "summaryTotalAmount",
  summaryDiscountNetMaterial: "summaryDiscount",
  summaryDiscountMaterial: "summaryDiscount",
  discountNet: "discount",
};

/**
 * Job header inputs that change the prices. Their change has no line:
 * `{ type, lineId: "", value, scope: null }`. Fault code and exchange reason re-price at once
 * (recalculate); an action type change rebuilds the rows and goes with validate-and-save only.
 * The backend contract is not final, so the change types are kept in this one place.
 */
export const HEADER_RECALCULATION_CHANGE_TYPES = {
  faultCode: "faultCode",
  exchangeReason: "exchangeReason",
  actionType: "actionType",
} as const;

export type HeaderRecalculationField = keyof typeof HEADER_RECALCULATION_CHANGE_TYPES;

export const buildHeaderRecalculationChange = (
  field: HeaderRecalculationField,
  value: unknown,
): Record<string, unknown> => ({
  type: HEADER_RECALCULATION_CHANGE_TYPES[field],
  lineId: "",
  value,
  scope: null,
});

/** True when at least one spare-parts row is saved (has a materialId), so there is a price. */
export const hasSavedMaterialRow = (allFields: Field[], values: Record<string, unknown>): boolean =>
  allFields.some(
    (field) =>
      field.subtype === "diagnosticMaterialId" && !isRecalculationValueEmpty(values[field.name]),
  );

/** Summary "Material" fields re-price the chargeable spare parts, not one line. */
const SUMMARY_CHANGE_SCOPE = { positions: ["SP", "PN", "AC", "SM"], jobTypes: ["CHARGEABLE"] };

/**
 * One entry of the recalculate `changes` list, shared by job diagnostics and claims.
 * Row fields send their line id and no scope; summary fields (name ends in "Material")
 * send lineId "" and the chargeable scope.
 */
export const buildRecalculationChange = (
  originalName: string,
  lineId: string,
  value: unknown,
): Record<string, unknown> => {
  const isSummary = originalName.endsWith("Material");
  return {
    type: RECALCULATION_CHANGE_TYPES[originalName] ?? originalName,
    lineId,
    value,
    scope: isSummary ? SUMMARY_CHANGE_SCOPE : null,
  };
};

/** Change types sent by the price summary row (lineId ""); see `onRecalculatePrices` typeMap. */
const SUMMARY_CHANGE_TYPES = new Set(["summaryNetAmount", "summaryTotalAmount", "summaryDiscount"]);

const isSummaryChange = (change: Record<string, unknown>): boolean => {
  const type = typeof change.type === "string" ? change.type : "";
  return SUMMARY_CHANGE_TYPES.has(type) || type.endsWith("Material");
};

/**
 * Row price changes that set the same price (e.g. an FR / PC or chargeable row's discount vs its
 * total): like the summary, only the last of them per line is sent.
 */
const ROW_PRICE_CHANGE_TYPES = new Set(["discount", "totalAmount", "netAmount"]);

/**
 * Row changes collide on line + field, and a line's discount / total / net amount share one slot;
 * all summary changes share one slot (discount vs amount).
 */
const getRecalculationChangeKey = (change: Record<string, unknown>): string => {
  if (isSummaryChange(change)) return "summary";
  const lineId = typeof change.lineId === "string" ? change.lineId : "";
  const type = typeof change.type === "string" ? change.type : "";
  return `${lineId}|${ROW_PRICE_CHANGE_TYPES.has(type) ? "price" : type}`;
};

/**
 * Adds recalculation changes to the list sent with validate-and-save. A change replaces any
 * earlier one with the same key, so only the last edit of a row field, only the last price edit
 * of a row (discount, total or net amount), and only the last summary edit (discount or amount),
 * is sent.
 */
export const mergeRecalculationChanges = (
  previous: Record<string, unknown>[],
  next: Record<string, unknown>[],
): Record<string, unknown>[] =>
  next.reduce<Record<string, unknown>[]>((acc, change) => {
    const key = getRecalculationChangeKey(change);
    return [...acc.filter((c) => getRecalculationChangeKey(c) !== key), change];
  }, previous);

/**
 * Keeps the action type change of the validate-and-save `changes` in line with the form: one
 * `actionType` change while the chosen action type differs from the saved one, none otherwise
 * (no saved action type yet, or changed back). Returns `changes` itself when nothing changes.
 */
export const syncActionTypeChange = (
  changes: Record<string, unknown>[],
  savedActionType: string,
  actionType: string,
): Record<string, unknown>[] => {
  const changeType = HEADER_RECALCULATION_CHANGE_TYPES.actionType;
  const current = changes.find((change) => change.type === changeType);
  if (!savedActionType || !actionType || actionType === savedActionType) {
    return current ? changes.filter((change) => change !== current) : changes;
  }
  if (current?.value === actionType) return changes;
  return mergeRecalculationChanges(changes, [
    buildHeaderRecalculationChange("actionType", actionType),
  ]);
};

/**
 * The field and change last sent to recalculate, checked against its response.
 * `previousValue` (summary edits only): the server's chargeable summary value before the edit.
 */
export interface SentRecalculationChange {
  fieldName: string;
  change: Record<string, unknown>;
  previousValue?: unknown;
  /** Row edits: path of the edited value inside one material, e.g. ["price", "totalAmount"]. */
  materialPath?: string[];
}

/**
 * Path of a spare-parts row field inside one material of the response (fieldMapping after
 * `materials#`), e.g. `jobDiagnostic.materials#.price.totalAmount` -> ["price", "totalAmount"].
 * Empty for fields outside the materials list (summary, header, archived rows).
 */
export const getMaterialFieldPath = (field: Field): string[] => {
  const parentMap = field.fieldMapping?.parentMap ?? [];
  const map = field.fieldMapping?.map;
  const materialsIndex = parentMap.indexOf("materials#");
  if (materialsIndex < 0 || !map) return [];
  return [...parentMap.slice(materialsIndex + 1), map];
};

/** Price values compare in cents, so a backend rounding (12.345 -> 12.35) is not a rejection. */
const toRecalculationCents = (value: unknown): number | null => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : null;
};

/**
 * True when recalculate came back with another number for the edited field than was sent:
 * the backend rejected the edit (e.g. a total above the allowed amount) and kept its own value.
 * Non-numeric or missing values are never treated as rejected.
 */
export const isRecalculationValueRejected = (
  sentValue: unknown,
  responseValue: unknown,
): boolean => {
  const sent = toRecalculationCents(sentValue);
  const returned = toRecalculationCents(responseValue);
  return sent !== null && returned !== null && sent !== returned;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Summary change type -> key of `byJobType[].materialRelated`. The same keys serve both
 * discount bases: GROSS_PRICE edits discount / totalAmount, NET_PRICE edits discount / netAmount.
 */
const SUMMARY_CHANGE_PRICE_KEYS: Record<string, string> = {
  summaryTotalAmount: "totalAmount",
  summaryNetAmount: "netAmount",
  summaryDiscount: "discount",
};

const getChangeScopeJobTypes = (change: Record<string, unknown>): string[] => {
  const scope = change.scope;
  if (!isRecord(scope) || !Array.isArray(scope.jobTypes)) return SUMMARY_CHANGE_SCOPE.jobTypes;
  return scope.jobTypes.filter((jobType): jobType is string => typeof jobType === "string");
};

/**
 * Server value of the summary field a summary change edits, read from a
 * `priceSummaryDetailed` / `claimPriceSummaryDetailed` object. The job type entry is found by
 * the change scope (CHARGEABLE), never by array index: the backend may reorder `byJobType`.
 * Undefined when the change is not a summary change or the entry / value is missing.
 */
export const getSummaryChangeServerValue = (
  change: Record<string, unknown>,
  summaryDetailed: unknown,
): unknown => {
  const type = typeof change.type === "string" ? change.type : "";
  const priceKey = SUMMARY_CHANGE_PRICE_KEYS[type];
  if (!priceKey || !isRecord(summaryDetailed) || !Array.isArray(summaryDetailed.byJobType)) {
    return undefined;
  }
  const jobTypes = new Set(getChangeScopeJobTypes(change).map((jobType) => jobType.toUpperCase()));
  const entry: unknown = summaryDetailed.byJobType.find(
    (item: unknown) =>
      isRecord(item) &&
      typeof item.jobType === "string" &&
      jobTypes.has(item.jobType.toUpperCase()),
  );
  if (!isRecord(entry) || !isRecord(entry.materialRelated)) return undefined;
  return entry.materialRelated[priceKey];
};

/**
 * Row edits: rejected when the response maps the field to another number than was sent.
 * Summary edits: the backend spreads a summary total / discount over the rows and rounds, so
 * another number alone is not a rejection. Rejected only when the chargeable entry came back
 * with another number than was sent and that number is the value from before the edit (when
 * known): the backend kept its own value.
 */
const readMaterialPath = (material: unknown, path: string[]): unknown =>
  path.reduce<unknown>((current, key) => (isRecord(current) ? current[key] : undefined), material);

/**
 * Row edits: the edited line is found in the response by its id (`change.lineId`), never by the
 * form row index. The rows are sorted by order / position, the response materials are not (e.g.
 * the first recalculation after a new diagnostic is validated), so the index can name another
 * line. A missing line or value is not a rejection. Without response materials or a material
 * path the field mapped by index is checked.
 */
const isSentRowChangeRejected = (
  sent: SentRecalculationChange,
  responseValues: Record<string, unknown>,
  responseMaterials: unknown,
): boolean => {
  const path = sent.materialPath ?? [];
  if (path.length === 0 || !Array.isArray(responseMaterials)) {
    return isRecalculationValueRejected(sent.change.value, responseValues[sent.fieldName]);
  }
  const lineId = sent.change.lineId;
  if (typeof lineId !== "string" || lineId === "") return false;
  const line: unknown = responseMaterials.find(
    (material: unknown) => isRecord(material) && material.id === lineId,
  );
  return isRecalculationValueRejected(sent.change.value, readMaterialPath(line, path));
};

const isSentRecalculationChangeRejected = (
  sent: SentRecalculationChange,
  responseValues: Record<string, unknown>,
  responseSummaryDetailed: unknown,
  responseMaterials: unknown,
): boolean => {
  if (!isSummaryChange(sent.change)) {
    return isSentRowChangeRejected(sent, responseValues, responseMaterials);
  }
  const returned = getSummaryChangeServerValue(sent.change, responseSummaryDetailed);
  if (!isRecalculationValueRejected(sent.change.value, returned)) return false;
  if (toRecalculationCents(sent.previousValue) === null) return true;
  return !isRecalculationValueRejected(sent.previousValue, returned);
};

/**
 * Removes the sent change from the changes kept for validate-and-save when the recalculate
 * response rejected it, so validate does not send the rejected value again.
 * `responseValues` are the response mapped to form values (field name -> value);
 * `responseSummaryDetailed` is the response's detailed price summary (summary edits);
 * `responseMaterials` the response's raw materials (row edits, looked up by line id).
 */
export const dropRejectedRecalculationChange = (
  pending: Record<string, unknown>[],
  sent: SentRecalculationChange | null,
  responseValues: Record<string, unknown>,
  responseSummaryDetailed: unknown,
  responseMaterials?: unknown,
): Record<string, unknown>[] => {
  if (
    !sent ||
    !isSentRecalculationChangeRejected(
      sent,
      responseValues,
      responseSummaryDetailed,
      responseMaterials,
    )
  ) {
    return pending;
  }
  return pending.filter((change) => change !== sent.change);
};

/**
 * Ids of saved material rows whose total amount is not 0. Only server data that was loaded or
 * validated-and-saved goes in, so a total amount counts as validated, not just recalculated.
 */
export const getValidatedTotalAmountMaterialIds = (
  materials: JobDiagnostic["materials"],
): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const material of materials ?? []) {
    const totalAmount = Number(material?.price?.totalAmount);
    if (material?.id && Number.isFinite(totalAmount) && totalAmount !== 0) ids.add(material.id);
  }
  return ids;
};
