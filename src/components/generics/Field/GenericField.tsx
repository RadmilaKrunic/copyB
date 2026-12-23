import { Button, Checkbox, TextField, TextArea, Icon, Toggle } from "@bosch/react-frok";
import "./GenericField.scss";
import Field, { FieldValueType } from "./GenericField.types";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useFormikContext, type FormikErrors } from "formik";
import type { ReactElement, RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import RadioGroup from "components/ui/RadioGroup/RadioGroup";
import { isFieldVisible } from "../utils";
import DatePicker from "components/ui/DatePicker/DatePicker";
import { getEarliestJobCreationDay } from "../../../utils/dateFormatter";
import NumberInputFiled from "components/ui/NumberInputField/NumberInputFiled";
import FileUpload from "components/ui/FileUpload/FileUpload";
import { Attachments } from "components/ui/FileUpload/FileUpload.types";
import AutoComplete from "components/ui/AutoComplete/AutoComplete";
import DynamicDropdown from "components/ui/DynamicDropdown/DynamicDropdown";
import {
  onBlurActions,
  updateDependentFields,
  handleFaultCodeSelection,
  resolveIsRequired,
  applyPositionRules,
  refreshProtectedRowQuantities,
  DEFAULT_PARAMETER_DROPDOWN_FIELDS,
  toFieldString,
  type ChangedQuantityField,
} from "./GenericField.utils";
import { useContext, useEffect, useState } from "react";
import useFieldVisibilityReset from "./useFieldVisibilityReset";
import { GenericFormContext, type ActionCallback } from "../Form/GenericForm.context";
import { useDiagnosticsContext } from "modules/JobManagement/JobOverview/DiagnosticsContext";
import {
  handleAutoCompleteSelect,
  getSparePartCompatibilityMessage,
  handleResetAutoCompleteFields,
} from "../../ui/AutoComplete/AutoComplete.helper";
import { AutoCompleteOption } from "../../ui/AutoComplete/OptionItem/OptionItem";
import type { ResolveDefaultQuantities } from "api/services/prices/prices.types";
import type { AllowedPosition } from "api/services/countryConfiguration/countryConfiguration";
import InfoIconWithTooltip from "../../ui/TooltipContent/InfoIconWithTooltip";
import { useHasPermission } from "hooks/useHasPermission";
import StatusIndicator from "components/ui/StatusIndicator/StatusIndicator";
import { CountryConfig } from "api/services/countryConfiguration/countryConfiguration";
import { BareToolOption } from "api/services/orders/orders.types";
import FieldError from "./components/FieldError";
import { INELIGIBLE_JOB_TYPES } from "modules/JobManagement/warranty.utils";
import { getPositionAutofill } from "hooks/useDiagnosticsManager";

type GenericFieldProps = {
  field: Field;
} & React.HTMLAttributes<HTMLSpanElement>;

interface FieldRenderCtx {
  field: Field;
  fullWidth: string;
  className: string | undefined;
  restProps: React.HTMLAttributes<HTMLSpanElement>;
  displayLabel: string;
  effectiveIsDisabled: boolean;
  /** isRequired resolved against requiredDependentFields and the current form values. */
  effectiveIsRequired: boolean;
  values: Record<string, any>;
  setFieldValue: (
    field: string,
    value: unknown,
  ) => Promise<void | FormikErrors<Record<string, unknown>>>;
  allFields: Field[];
  formikContext: ReturnType<typeof useFormikContext<Record<string, unknown>>>;
  t: TFunction<"translation", "app">;
  handleChange: (name: string, newValue: FieldValueType) => Promise<void>;
  handleBlur: (name: string, newValue: FieldValueType) => Promise<void>;
  actionCallbacks: Record<string, ActionCallback>;
  isPriceFocused: boolean;
  setIsPriceFocused: (v: boolean) => void;
  isPriceFocusedZero: boolean;
  setIsPriceFocusedZero: (v: boolean) => void;
  isPercentageField: boolean;
  isAmountField: boolean;
  onDeleteStart?: () => void;
  onDeleteEnd?: () => void;
  /** Form submit in flight: locks attachment upload/delete without disabling the field. */
  isSubmitting?: boolean;
  autocompleteValidation?: RefObject<Record<string, boolean>>;
  sparePartNotBelongsToTool?: RefObject<Record<string, boolean>>;
  radioSourceCallbacks?: Record<string, () => unknown[]>;
  isInfoIcon?: boolean;
  infoText?: string;
  warrantyPanelInfo?: {
    isIneligible?: boolean;
    hasPurchaseDate?: boolean;
  };
  allowedPositions?: AllowedPosition[];
  resolveDefaultQuantities?: ResolveDefaultQuantities;
}
const fieldValueChanged = async (
  name: string,
  newValue: FieldValueType,
  setFieldValue: (
    field: string,
    value: unknown,
  ) => Promise<void | FormikErrors<Record<string, unknown>>>,
  allFields: Field[],
  field: Field,
  formikContext: ReturnType<typeof useFormikContext<Record<string, unknown>>>,
) => {
  await setFieldValue(name, newValue);

  const sameDataField = allFields.find((f) => f.name === name);
  if (sameDataField?.sameDataFieldAs) {
    await setFieldValue(sameDataField.sameDataFieldAs, newValue);
  }

  const originalNameToMatch = sameDataField?.fieldMapping?.originalName;

  if (allFields && originalNameToMatch) {
    for (const dependentField of allFields) {
      const byValueOr = dependentField.requiredDependentFields?.byValueOr || [];
      const byValueAnd = dependentField.requiredDependentFields?.byValueAnd || [];
      const allDependencies = [...byValueOr, ...byValueAnd];
      const hasDependency = allDependencies.some((dep) => dep.fieldName === originalNameToMatch);

      if (hasDependency) {
        const isMet =
          byValueOr.some(
            (dep) => dep.fieldName === originalNameToMatch && dep.fieldValue === newValue,
          ) ||
          byValueAnd.every((dep) =>
            dep.fieldName === originalNameToMatch ? dep.fieldValue === newValue : true,
          );
        void formikContext.setFieldTouched(dependentField.name, isMet, true);
      }
    }
  }
};

type FieldActionTrigger = "onValueChange" | "onBlur";

/**
 * Calls the action a field config names for a trigger and returns its result. onValueChange
 * handlers declared with a single parameter receive only the value; every other handler gets
 * (name, value).
 */
const callFieldAction = (
  actionCallbacks: Record<string, ActionCallback>,
  trigger: FieldActionTrigger,
  actionName: string | undefined,
  name: string,
  newValue: FieldValueType,
): unknown => {
  if (!actionName) return undefined;
  const handler = actionCallbacks[actionName] as ((...args: unknown[]) => unknown) | undefined;
  if (typeof handler !== "function") return undefined;
  return trigger === "onValueChange" && handler.length <= 1
    ? handler(newValue)
    : handler(name, newValue);
};

const logFieldActionFailure =
  (trigger: FieldActionTrigger, actionName: string | undefined) => (error: unknown) => {
    console.error(`${trigger} ${actionName} failed:`, error);
  };

/** Runs a field action without waiting for it; an async failure is logged. */
const invokeFieldAction = (
  actionCallbacks: Record<string, ActionCallback>,
  trigger: FieldActionTrigger,
  actionName: string | undefined,
  name: string,
  newValue: FieldValueType,
): void => {
  const result = callFieldAction(actionCallbacks, trigger, actionName, name, newValue);
  if (result instanceof Promise) result.catch(logFieldActionFailure(trigger, actionName));
};

/**
 * Runs a field action and resolves once an async one (e.g. a recalculation) settles, so the
 * next action works on its result. A failure is logged, not thrown.
 */
const runFieldAction = async (
  actionCallbacks: Record<string, ActionCallback>,
  trigger: FieldActionTrigger,
  actionName: string | undefined,
  name: string,
  newValue: FieldValueType,
): Promise<void> => {
  const result = callFieldAction(actionCallbacks, trigger, actionName, name, newValue);
  if (result instanceof Promise) await result.catch(logFieldActionFailure(trigger, actionName));
};

/** Lets Formik commit pending setFieldValue calls before an action reads the form values. */
const waitForFormCommit = () => new Promise((resolve) => setTimeout(resolve, 0));

const handleFieldChangeAsync = async (
  name: string,
  newValue: FieldValueType,
  setFieldValue: (
    field: string,
    value: unknown,
  ) => Promise<void | FormikErrors<Record<string, unknown>>>,
  allFields: Field[],
  field: Field,
  formikContext: ReturnType<typeof useFormikContext<Record<string, unknown>>>,
  actionCallbacks: Record<string, ActionCallback>,
): Promise<void> => {
  await fieldValueChanged(name, newValue, setFieldValue, allFields, field, formikContext);
  invokeFieldAction(actionCallbacks, "onValueChange", field.onValueChange, name, newValue);
};
const handleFieldBlurAsync = async (
  name: string,
  newValue: FieldValueType,
  setFieldValue: (
    field: string,
    value: unknown,
  ) => Promise<void | FormikErrors<Record<string, unknown>>>,
  allFields: Field[],
  field: Field,
  formikContext: ReturnType<typeof useFormikContext<Record<string, unknown>>>,
  actionCallbacks: Record<string, ActionCallback>,
): Promise<void> => {
  await fieldValueChanged(name, newValue, setFieldValue, allFields, field, formikContext);
  invokeFieldAction(actionCallbacks, "onBlur", field.onBlur, name, newValue);
};

function resolvePriceFieldText(
  rawValue: FieldValueType | null | undefined,
  isPriceFocused: boolean,
  isPriceFocusedZero: boolean,
  effectiveIsDisabled: boolean,
  isPercentageField: boolean,
  isAmountField: boolean,
): string {
  if (isPriceFocusedZero || rawValue == null || rawValue === "") return "";
  const numericValue = Number(rawValue);
  const shouldFormat = (isPercentageField || isAmountField) && Number.isFinite(numericValue);
  if (!shouldFormat) return String(rawValue);
  return !effectiveIsDisabled && isPriceFocused ? String(rawValue) : numericValue.toFixed(2);
}

function renderTextPriceField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    displayLabel,
    effectiveIsDisabled,
    values,
    setFieldValue,
    allFields,
    formikContext,
    t,
    handleChange,
    handleBlur,
    isPriceFocused,
    setIsPriceFocused,
    isPriceFocusedZero,
    setIsPriceFocusedZero,
    isPercentageField,
    isAmountField,
    isInfoIcon,
    infoText,
  } = ctx;
  const { type, name } = field;
  const hiddenClass = field.isHidden ? "generic-field-hidden" : "";
  const rawValue = values[name] as FieldValueType | null | undefined;
  const nonPriceText = rawValue == null ? "" : String(rawValue);
  const fieldTextValue =
    type === "price"
      ? resolvePriceFieldText(
          rawValue,
          isPriceFocused,
          isPriceFocusedZero,
          effectiveIsDisabled,
          isPercentageField,
          isAmountField,
        )
      : nonPriceText;
  return (
    <span
      className={`${fullWidth} generic-field-text-input ${hiddenClass} ${className || ""}`}
      {...restProps}
    >
      <TextField
        type={type as "text"}
        as="div"
        id={name}
        label={displayLabel}
        className="a-text-field"
        name={name}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const shouldReturn = updateDependentFields(
            field,
            formikContext,
            allFields,
            t,
            e.target.value,
          );
          if (shouldReturn) return;
          if (isPriceFocusedZero) setIsPriceFocusedZero(false);
          handleChange(name, e.target.value);
        }}
        value={fieldTextValue}
        disabled={effectiveIsDisabled}
        onFocus={() => {
          if (type === "price" && !effectiveIsDisabled) {
            setIsPriceFocused(true);
            if (Number(values[name]) === 0) setIsPriceFocusedZero(true);
          }
        }}
        onBlur={(e: React.FocusEvent<HTMLInputElement>) => {
          if (type === "price") {
            setIsPriceFocused(false);
            setIsPriceFocusedZero(false);
            const currentVal = values[name];
            if (currentVal === "" || currentVal == null) void setFieldValue(name, 0);
          }
          onBlurActions(field, e, formikContext, t);
          handleBlur(field?.name, e.target.value);
        }}
      />
      {isInfoIcon && <InfoIconWithTooltip name={name} infoText={infoText || ""} />}
      <FieldError name={name} />
    </span>
  );
}

function renderNumberField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    displayLabel,
    effectiveIsDisabled,
    values,
    setFieldValue,
    handleBlur,
  } = ctx;
  const { name } = field;
  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <NumberInputFiled
        name={name}
        label={displayLabel}
        step={field.step as number}
        value={(values[name] as string) ?? 0}
        disabled={effectiveIsDisabled}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const newValue = e.target.value;
          void setFieldValue(name, newValue === "" ? (field.defaultValue ?? 0) : newValue);
        }}
        minValue={field.minValue || 0}
        prefix={field?.prefix || ""}
        onBlur={(e: React.FocusEvent<HTMLInputElement>) => {
          handleBlur(name, e.target.value);
        }}
      />
      <FieldError name={name} />
    </span>
  );
}

function renderButtonField(): ReactElement {
  return <Button />;
}

function renderRadiogroupField(ctx: FieldRenderCtx): ReactElement {
  const { field, effectiveIsDisabled, handleChange, radioSourceCallbacks } = ctx;
  const { name, radioButtons, defaultValue } = field;
  const resolvedRadioButtons = (
    field.radioButtonsSource
      ? (radioSourceCallbacks?.[field.radioButtonsSource]?.() ?? [])
      : (radioButtons?.map((button) => ({ ...button, value: button.value })) ?? [])
  ) as Parameters<typeof RadioGroup>[0]["radioButtons"];
  return (
    <RadioGroup
      name={name}
      direction="row"
      radioButtons={resolvedRadioButtons}
      defaultValue={defaultValue ?? undefined}
      disabled={effectiveIsDisabled}
      onChange={(value: FieldValueType) => {
        handleChange(name, value);
      }}
    />
  );
}

function renderInfoIconField(ctx: FieldRenderCtx): ReactElement {
  const { field, fullWidth, className, restProps, t } = ctx;
  const { infoText } = field;
  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <span className="generic-info-icon">
        <Icon iconName="info-i-frame" />
        <p>{t(infoText || "")}</p>
      </span>
    </span>
  );
}

function renderCheckboxField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    effectiveIsDisabled,
    effectiveIsRequired,
    values,
    t,
    handleChange,
  } = ctx;
  const { name, label } = field;

  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <Checkbox
        id={name}
        label={`${label ? t(label) : ""} ${effectiveIsRequired ? "*" : ""}`}
        checked={(values[name] as boolean) || false}
        disabled={effectiveIsDisabled}
        onChange={(e) => {
          handleChange(name, e.target.checked);
        }}
      />
    </span>
  );
}

function renderDatepickerField(ctx: FieldRenderCtx): ReactElement {
  const { field, fullWidth, className, restProps, displayLabel, effectiveIsDisabled } = ctx;
  const { name, calendar } = field;
  const effectiveCalendar =
    calendar && field.fieldMapping?.originalName === "jobCreationDate"
      ? { ...calendar, minDate: getEarliestJobCreationDay() }
      : calendar;
  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <DatePicker
        name={name}
        label={displayLabel}
        calendar={effectiveCalendar}
        disabled={effectiveIsDisabled}
      />
      <FieldError name={name} />
    </span>
  );
}

/**
 * Runs the action (recalculate) of protected-row quantities that were set programmatically,
 * as for a user edit (a programmatic set fires no blur), once Formik has the new values. One
 * after another: each waits for the previous recalculation, which would otherwise drop it.
 */
async function runChangedQuantityActions(
  changedQuantities: ChangedQuantityField[] | undefined,
  actionCallbacks: FieldRenderCtx["actionCallbacks"],
): Promise<void> {
  if (!changedQuantities?.length) return;
  await waitForFormCommit();
  for (const { field: qtyField, value: qty } of changedQuantities) {
    await runFieldAction(actionCallbacks, "onBlur", qtyField.onBlur, qtyField.name, qty);
  }
}

/** Form action that re-prices the job after a header input (fault code, exchange reason) changed. */
const HEADER_RECALCULATION_ACTION = "onRecalculatePricesForHeaderChange";

/**
 * Prices after an exchange reason change, once the protected-row quantities are refreshed. A form
 * with a header recalculation (job overview) runs it once, with the header field as the change;
 * other forms recalculate the quantities that changed, as for a user edit. The fault code has its
 * own two-step flow (changeFaultCode).
 */
async function runHeaderChangePriceAction(
  headerField: "exchangeReason",
  value: string,
  changedQuantities: ChangedQuantityField[] | undefined,
  actionCallbacks: FieldRenderCtx["actionCallbacks"],
): Promise<void> {
  if (typeof actionCallbacks[HEADER_RECALCULATION_ACTION] !== "function") {
    await runChangedQuantityActions(changedQuantities, actionCallbacks);
    return;
  }
  await waitForFormCommit();
  invokeFieldAction(actionCallbacks, "onBlur", HEADER_RECALCULATION_ACTION, headerField, value);
}

/** Latest fault code selection; an older one still waiting for its recalculation stops there. */
let faultCodeSelectionCount = 0;

/**
 * A fault code was chosen. With a header recalculation (job overview) prices follow in two steps:
 * recalculate for the fault code first, on the rows as they are; once its response is applied,
 * the protected-row quantities from the default-parameter API are written and only the ones that
 * changed (LA for TR / ZA; CN keeps 1) are recalculated as quantity edits. A quantity written
 * before would be overwritten by the first response. Other forms (claim) set the quantities at
 * once and recalculate the changed ones.
 */
async function changeFaultCode(
  ctx: FieldRenderCtx,
  rawItem: Record<string, unknown>,
): Promise<void> {
  const { actionCallbacks } = ctx;
  faultCodeSelectionCount += 1;
  const selection = faultCodeSelectionCount;
  const faultCode = toFieldString(rawItem?.faultCode);
  const recalculateFaultCode =
    typeof actionCallbacks[HEADER_RECALCULATION_ACTION] === "function"
      ? async () => {
          await waitForFormCommit();
          await runFieldAction(
            actionCallbacks,
            "onBlur",
            HEADER_RECALCULATION_ACTION,
            "faultCode",
            faultCode,
          );
          return selection === faultCodeSelectionCount;
        }
      : undefined;
  const changedQuantities = await handleFaultCodeSelection(
    rawItem,
    ctx.setFieldValue,
    ctx.allFields,
    ctx.values,
    ctx.allowedPositions,
    ctx.resolveDefaultQuantities,
    recalculateFaultCode,
  );
  if (selection !== faultCodeSelectionCount) return;
  await runChangedQuantityActions(changedQuantities, actionCallbacks);
}

/**
 * A spare-parts row's job type is a default-parameter input. A chosen type (not "Select") on a
 * row of a form with the default-parameter API refreshes that row's quantity (LA, FR, PC only).
 */
function isRowTypeQuantityRefresh(ctx: FieldRenderCtx, value: unknown): value is string {
  const { field, resolveDefaultQuantities } = ctx;
  return (
    field.subtype === "diagnosticType" &&
    typeof value === "string" &&
    value !== "" &&
    Boolean(field.fieldMapping?.nameStartsWith) &&
    Boolean(resolveDefaultQuantities)
  );
}

/**
 * Sets the row type, refreshes the row's quantity from the default-parameter API with that
 * type, then runs one price action: the type's own action (its payload carries the new
 * quantity), or the quantity's action when the type has none.
 */
async function changeRowTypeWithQuantityRefresh(ctx: FieldRenderCtx, value: string): Promise<void> {
  const {
    field,
    values,
    setFieldValue,
    allFields,
    formikContext,
    actionCallbacks,
    resolveDefaultQuantities,
  } = ctx;
  const { name } = field;
  await fieldValueChanged(name, value, setFieldValue, allFields, field, formikContext);
  const changedQuantities = await refreshProtectedRowQuantities({
    allFields,
    formValues: { ...values, [name]: value, jobType: value },
    setFieldValue,
    resolveDefaultQuantities,
    rowPrefix: field.fieldMapping?.nameStartsWith,
  });
  if (field.onValueChange) {
    await waitForFormCommit();
    invokeFieldAction(actionCallbacks, "onValueChange", field.onValueChange, name, value);
    return;
  }
  await runChangedQuantityActions(changedQuantities, actionCallbacks);
}

function renderDropdownField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    effectiveIsDisabled,
    effectiveIsRequired,
    values,
    setFieldValue,
    allFields,
    formikContext,
    t,
    handleChange,
    warrantyPanelInfo,
    allowedPositions,
    actionCallbacks,
    resolveDefaultQuantities,
  } = ctx;
  const { name, label, subtype, defaultValue } = field;
  const isMulti = field.multiSelect === true;
  const dropdownValue = isMulti
    ? (values[name] as string[]) || []
    : (values[name] as string) || (defaultValue as string) || "";

  // Disable warranty-ineligible job types when tool is warranty-ineligible
  let dropdownOptions = field.options;

  if (name === "jobType" && field.options) {
    dropdownOptions = field.options.map((option) => ({
      ...option,
      disabled:
        (warrantyPanelInfo?.isIneligible && INELIGIBLE_JOB_TYPES.has(option.value as string)) ||
        (!warrantyPanelInfo?.hasPurchaseDate && INELIGIBLE_JOB_TYPES.has(option.value as string)) ||
        option.disabled,
    }));
  }

  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <DynamicDropdown
        name={name}
        label={label}
        subtype={subtype}
        multiSelect={isMulti}
        className={`a-dropdown ${fullWidth}`}
        value={dropdownValue}
        onChange={(value) => {
          if (subtype === "diagnosticPosition" && typeof value === "string") {
            void (async () => {
              // Diagnostic rules first (allowed position, quantity, autofill), prices after.
              const isAllowed = await applyPositionRules({
                field,
                position: value,
                allFields,
                values,
                allowedPositions,
                positionAutofill: getPositionAutofill(t),
                setFieldValue,
                resolveDefaultQuantities,
              });
              if (!isAllowed) return;
              await fieldValueChanged(name, value, setFieldValue, allFields, field, formikContext);
              await waitForFormCommit();
              invokeFieldAction(actionCallbacks, "onValueChange", field.onValueChange, name, value);
            })();
            return;
          }
          if (typeof value === "string")
            updateDependentFields(field, formikContext, allFields, t, value);
          if (isRowTypeQuantityRefresh(ctx, value)) {
            void changeRowTypeWithQuantityRefresh(ctx, value);
            return;
          }
          handleChange(name, value);
          // An input of the default-parameter request changed: refresh the protected rows'
          // quantities (LA, FR, PC) already shown, then re-price.
          if (DEFAULT_PARAMETER_DROPDOWN_FIELDS.has(name)) {
            void (async () => {
              const changedQuantities = await refreshProtectedRowQuantities({
                allFields,
                formValues: { ...values, [name]: value },
                setFieldValue,
                resolveDefaultQuantities,
              });
              await runHeaderChangePriceAction(
                "exchangeReason",
                toFieldString(value),
                changedQuantities,
                actionCallbacks,
              );
            })();
          }
        }}
        onRawOptionSelect={
          subtype === "diagnosticFaultCode"
            ? (rawItem) => {
                void changeFaultCode(ctx, rawItem);
              }
            : undefined
        }
        optionsEndpoint={field.optionsEndpoint}
        optionsSource={field.optionsSource}
        options={dropdownOptions}
        required={effectiveIsRequired}
        disabled={effectiveIsDisabled}
        isSearchable={!!field.isSearchable}
      />
      <FieldError name={name} />
    </span>
  );
}

function renderUploadField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    effectiveIsDisabled,
    values,
    setFieldValue,
    onDeleteStart,
    onDeleteEnd,
    isSubmitting,
  } = ctx;
  const { name } = field;
  let currentFiles;
  if (name === "logo" && values[name]?.logoId) {
    currentFiles = [
      { attachmentId: values[name].logoId, name: values[name].name, type: values[name].type },
    ];
  } else {
    currentFiles = (values[name] as Attachments[]) || [];
  }

  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <FileUpload
        name={name}
        isDisabled={effectiveIsDisabled}
        isLocked={!!isSubmitting}
        onFilesSelected={(files) => {
          void setFieldValue(name, files);
        }}
        fileTypeOptions={Array.isArray(field.options) ? field.options : []}
        initialFiles={currentFiles}
        onDeleteStart={onDeleteStart}
        existingFiles={(field.existingFiles as Attachments[]) || []}
        onDeleteEnd={onDeleteEnd}
        allowedFormats={field?.allowedFormats || []}
        maxFilesAllowed={field?.maxFilesAllowed}
        maxFileSizeInMb={field?.maxFileSizeInMb}
        updateEntityAttachments={
          field?.updateEntityAttachments as ((attachments: Attachments[]) => void) | undefined
        }
      />
      <FieldError name={name} />
    </span>
  );
}

function renderTextareaField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    effectiveIsDisabled,
    effectiveIsRequired,
    values,
    t,
    handleChange,
    handleBlur,
  } = ctx;
  const { name, label } = field;
  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <TextArea
        id={name}
        label={`${label ? t(label) : ""} ${effectiveIsRequired ? "*" : ""}`}
        name={name}
        disabled={effectiveIsDisabled}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
          handleChange(name, e.target.value);
        }}
        onBlur={(e: React.FocusEvent<HTMLTextAreaElement>) => {
          handleBlur(name, e.target.value);
        }}
        value={(values[name] as string) || ""}
        placeholder=""
      />
      <FieldError name={name} />
    </span>
  );
}

/** Position the spare part search uses while the row has none selected. */
const DEFAULT_SPARE_PART_SEARCH_POSITION = "SP";

function renderAutocompleteField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    effectiveIsDisabled,
    effectiveIsRequired,
    values,
    setFieldValue,
    allFields,
    formikContext,
    t,
    handleChange,
    autocompleteValidation,
    sparePartNotBelongsToTool,
    actionCallbacks,
  } = ctx;
  const { name, label } = field;
  const { validateForm } = formikContext;

  // Extract context parameters for spare parts search
  let position = "";
  let brand = "";
  let isExchange = false;
  let bareTool = "";

  const isSparePart = name?.toLowerCase().includes("sparepartnumber");
  const actionType = (values["actionType"] as string) || "";
  if (isSparePart) {
    // Extract position from the same row (e.g., diagnosticMaterials#0.position). A row without a
    // position yet searches as SP, so the part's belongs-to-tool flag matches the SP default.
    const positionFieldName = name.replace(/sparepartnumber/i, "position");
    position = (values[positionFieldName] as string) || DEFAULT_SPARE_PART_SEARCH_POSITION;

    // Extract actionType to determine isExchange

    isExchange = ["NEW_TOOL_EXCHANGE", "SPARE_PARTS_EXCHANGE", "ACCESSORIES_EXCHANGE"].includes(
      actionType,
    );

    // Extract brand from asset data if available
    const assetBrand = (values["brand"] as string) || (values["asset.brand"] as string) || "";
    brand = assetBrand;

    // Extract bareTool (bare tool number) if available
    // Try multiple possible keys to support both CreateJob and JobOverview
    const bareToolValue =
      (values["bareToolNumber"] as string) ||
      (values["asset.bareToolNumber"] as string) ||
      (values["baretoolNumber"] as string) ||
      (values["assetData#0_asset_bareToolNumber"] as string) ||
      "";
    bareTool = bareToolValue;
  }
  const isSPExchange = actionType === "SPARE_PARTS_EXCHANGE";
  const incompatibleSelectionMessage = getSparePartCompatibilityMessage(
    field,
    name,
    values,
    allFields,
    sparePartNotBelongsToTool?.current,
  );

  /**
   * Spare part number sequence, run once a part is resolved (picked from the list, or the
   * match on blur): fill the row from the part, run the field's configured price action
   * (recalculate prices, which records the change), unless the part is the one the row
   * already had (re-entered, or typed with "." or spaces), and only then run the warranty /
   * belongs-to-tool check and show its error.
   */
  const commitSparePart = async (option: BareToolOption, isUnchanged: boolean) => {
    if (sparePartNotBelongsToTool) {
      sparePartNotBelongsToTool.current[name] = option?.notBelongsToTool === true;
    }
    await handleAutoCompleteSelect(option, field, setFieldValue, allFields);
    await validateForm();
    if (!isUnchanged) {
      await waitForFormCommit();
      const partNumber = option?.partNumber ?? "";
      invokeFieldAction(actionCallbacks, "onValueChange", field.onValueChange, name, partNumber);
      invokeFieldAction(actionCallbacks, "onBlur", field.onBlur, name, partNumber);
    }
    const notBelongsToToolError = getSparePartCompatibilityMessage(
      field,
      name,
      values,
      allFields,
      sparePartNotBelongsToTool?.current,
    );
    if (notBelongsToToolError) {
      void formikContext.setFieldTouched(name, true, false);
    }
  };

  /**
   * A typed spare part number the search does not find is still a change: run the field's price
   * action, so the page marks prices unvalidated (Validate re-enables) and shows the not-found
   * error without a recalculate request (exchange rows have no error and are recalculated).
   */
  const onUnresolvedSparePart = (partNumber: string) => {
    invokeFieldAction(actionCallbacks, "onValueChange", field.onValueChange, name, partNumber);
    invokeFieldAction(actionCallbacks, "onBlur", field.onBlur, name, partNumber);
  };

  return (
    <span className={`${fullWidth} ${className || ""}`} {...restProps}>
      <AutoComplete
        name={name}
        label={`${label ? t(label) : ""} ${effectiveIsRequired ? "*" : ""}`}
        disabled={effectiveIsDisabled}
        minLength={field.minLength || 1}
        brand={brand}
        position={position}
        isExchange={isExchange}
        bareTool={bareTool}
        incompatibleSelectionMessage={incompatibleSelectionMessage}
        onChange={(value: string) => {
          // A typed spare part number is unresolved until it is selected or blurred.
          if (isSparePart && sparePartNotBelongsToTool && !isSPExchange) {
            sparePartNotBelongsToTool.current[name] = true;
          }

          if (!value) {
            // A cleared spare part number is not committed yet, so it runs no field action.
            const resetChange = isSparePart
              ? (fieldName: string, fieldValue: string) =>
                  setFieldValue(fieldName, fieldValue).then(() => undefined)
              : handleChange;
            void handleResetAutoCompleteFields(field, setFieldValue, allFields, resetChange);
          } else if (isSparePart) {
            // Typing only updates the value; actions run in commitSparePart.
            void setFieldValue(name, value);
          } else {
            void handleChange(name, value);
          }
        }}
        onSelect={(option: AutoCompleteOption, meta?: { isUnchanged: boolean }) => {
          void (async () => {
            if (isSparePart) {
              await commitSparePart(option as BareToolOption, meta?.isUnchanged === true);
              return;
            }
            await handleAutoCompleteSelect(option, field, setFieldValue, allFields);
            await validateForm();
          })();
        }}
        onUnresolvedChange={isSparePart ? onUnresolvedSparePart : undefined}
        onSetFieldError={(fieldName: string, message: string) => {
          formikContext.setFieldError(fieldName, message);
        }}
        onSetFieldTouched={(fieldName: string, touched: boolean) => {
          void formikContext.setFieldTouched(fieldName, touched, false);
        }}
        onClearFieldError={(fieldName: string) => {
          formikContext.setFieldError(fieldName, "");
        }}
        onValidation={(isValid: boolean) => {
          if (
            (name?.toLowerCase().includes("baretoolnumber") ||
              name?.toLowerCase().includes("toolmodelname") ||
              name?.toLowerCase().includes("sparepartnumber")) &&
            autocompleteValidation
          ) {
            autocompleteValidation.current[name] = isValid;
          }
        }}
        value={(values[name] as string) || ""}
        isInfoIcon={field.isInfoIcon}
        infoText={field.infoText || ""}
      />
      <FieldError name={name} />
    </span>
  );
}

function renderBadgeField(ctx: FieldRenderCtx): ReactElement {
  const { field, values, t } = ctx;
  const { name } = field;
  return (
    <div className="spare-part-status">
      <span>{t("status")}</span>
      <StatusIndicator status={values[name] as string} type="sparePart" showStatusMessage={false} />
      <input type="text" value={(values[name] as string) ?? ""} onChange={() => {}} hidden={true} />
    </div>
  );
}

function renderToggleField(ctx: FieldRenderCtx): ReactElement {
  const {
    field,
    fullWidth,
    className,
    restProps,
    t,
    infoText,
    values,
    handleChange,
    effectiveIsDisabled,
  } = ctx;
  const { name, label } = field;

  return (
    <span className={`${fullWidth} ${className || ""} generic-field-toggle`} {...restProps}>
      <Toggle
        name={name}
        id={name}
        leftLabel={label ? t(label) : ""}
        checked={(values[name] as boolean) || false}
        disabled={effectiveIsDisabled}
        onChange={(e) => {
          void handleChange(name, e.target.checked);
        }}
      />
      {infoText && <span>{infoText}</span>}
    </span>
  );
}

type FieldRenderer = (ctx: FieldRenderCtx) => ReactElement;

const FIELD_RENDERERS: Record<string, FieldRenderer> = {
  text: renderTextPriceField,
  email: renderTextPriceField,
  tel: renderTextPriceField,
  price: renderTextPriceField,
  number: renderNumberField,
  button: renderButtonField,
  radiogroup: renderRadiogroupField,
  checkbox: renderCheckboxField,
  datepicker: renderDatepickerField,
  dropdown: renderDropdownField,
  upload: renderUploadField,
  textarea: renderTextareaField,
  autocomplete: renderAutocompleteField,
  badge: renderBadgeField,
  infoIcon: renderInfoIconField,
  toggle: renderToggleField,
};

function GenericField({ field, className, ...restProps }: Readonly<GenericFieldProps>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const queryClient = useQueryClient();
  const {
    type,
    size,
    label,
    name,
    subtype,
    isDisabled,
    isInfoIcon,
    infoText,
    disabledForStatuses,
  } = field;
  const formikContext = useFormikContext<Record<string, unknown>>();
  const formValues = formikContext.values;
  const { setFieldValue } = formikContext;
  const userData = queryClient.getQueryData<{ countryCode?: string }>(["user"]);
  const countryConfiguration = queryClient.getQueryData<CountryConfig>([
    "countryConfiguration",
    userData?.countryCode,
  ]);
  const currencySymbol = countryConfiguration?.currencySymbol || "";
  const isPercentageField = Boolean(subtype && /tax|discount/i.test(subtype));
  const isAmountField = Boolean(subtype && /amount|price/i.test(subtype));
  const {
    allFields,
    onDeleteStart,
    onDeleteEnd,
    autocompleteValidation,
    sparePartNotBelongsToTool,
    radioSourceCallbacks,
    actionCallbacks,
    warrantyPanelInfo,
    resolveDefaultQuantities,
    allowedPositions: formAllowedPositions,
    disabledFields,
    isSubmitting,
  } = useContext(GenericFormContext);
  const { allowedPositions: diagnosticsAllowedPositions, jobStatus } = useDiagnosticsContext();
  // Claim rows follow the claim's own rule; job rows the diagnostics rule.
  const allowedPositions = formAllowedPositions ?? diagnosticsAllowedPositions;
  const hasPermission = useHasPermission(field.permissions);
  const isVisible = isFieldVisible(field, allFields || [], formValues);

  const status = jobStatus || (formValues["jobStatus"] as string);
  const isStatusDisabled = disabledForStatuses && status && disabledForStatuses.includes(status);
  const effectiveIsDisabled = isDisabled || !!isStatusDisabled;
  // The validator skips format checks (pattern, length, min/max) on fields shown disabled.
  useEffect(() => {
    if (disabledFields) disabledFields.current[name] = Boolean(effectiveIsDisabled);
  }, [disabledFields, name, effectiveIsDisabled]);
  const [isPriceFocused, setIsPriceFocused] = useState(false);
  const [isPriceFocusedZero, setIsPriceFocusedZero] = useState(false);

  useFieldVisibilityReset({
    isVisible,
    name,
    formValues: formValues,
    setFieldValue: setFieldValue as (field: string, value: unknown) => void,
    sameDataFieldAs: field.sameDataFieldAs,
    defaultValue: field.defaultValue,
  });

  if (!isVisible) return null;
  if (!hasPermission) return null;

  const fullWidth = size === "3" ? "full-width" : "";
  const values = formValues;
  const translatedLabel = label ? t(label) : "";
  // Single source of truth for the required marker: isRequired resolved against
  // requiredDependentFields (e.g. companyName is required for COMPANY only).
  const effectiveIsRequired = Boolean(resolveIsRequired(field, values));

  let labelSuffix = "";
  if (isPercentageField && !isAmountField) {
    labelSuffix = " (%)";
  } else if (isAmountField && currencySymbol) {
    labelSuffix = ` (${currencySymbol})`;
  }
  const displayLabel = `${translatedLabel}${labelSuffix} ${effectiveIsRequired ? "*" : ""}`;

  const handleChange = (changeName: string, newValue: FieldValueType) =>
    handleFieldChangeAsync(
      changeName,
      newValue,
      setFieldValue,
      allFields,
      field,
      formikContext,
      actionCallbacks,
    );
  const handleBlur = (changeName: string, newValue: FieldValueType) =>
    handleFieldBlurAsync(
      changeName,
      newValue,
      setFieldValue,
      allFields,
      field,
      formikContext,
      actionCallbacks,
    );
  const renderer = FIELD_RENDERERS[type];
  const ctx: FieldRenderCtx = {
    field,
    actionCallbacks,
    fullWidth,
    className,
    restProps,
    displayLabel,
    effectiveIsDisabled,
    effectiveIsRequired,
    values,
    setFieldValue,
    allFields,
    formikContext,
    t,
    handleChange,
    handleBlur,
    isPriceFocused,
    setIsPriceFocused,
    isPriceFocusedZero,
    setIsPriceFocusedZero,
    isPercentageField,
    isAmountField,
    onDeleteStart,
    onDeleteEnd,
    isSubmitting,
    autocompleteValidation,
    sparePartNotBelongsToTool,
    radioSourceCallbacks,
    isInfoIcon,
    infoText,
    warrantyPanelInfo,
    allowedPositions,
    resolveDefaultQuantities,
  };

  return renderer ? (
    renderer(ctx)
  ) : (
    <div className="generic-field">{type + " FIELD: " + label}</div>
  );
}

export default GenericField;
