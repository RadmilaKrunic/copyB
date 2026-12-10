---
name: bass-form-validation
description: "Validation pipeline: useFormValidation, useActionWithValidation, mandatory/dependent fields, autocomplete not-found errors."
---

# Form Validation

## Pieces

- `components/generics/Form/useFormValidation.ts` -> `{ validate, validateByAction, startValidation, stopValidation, validationState, setCurrentAction }`. Inputs: `allFields`, `mandatoryFieldsMap`, `autocompleteValidationRef?`, `sparePartNotBelongsToToolRef?`.
- `components/generics/Form/formValidation.tsx` -> `useValidator`, `getVisibleFieldsWithErrors`.
- `hooks/useActionWithValidation.ts` -> standard action gate used by JobOverview, ClaimOverview, ClientOverview, ASC & Employee pages.
- `utils/scrollToError.ts` -> `scrollToFirstError`.

## Pipeline (`handleActionWithValidation(actionName, values, helpers, onSuccess, onValidationFailed?)`)

1. `setCurrentAction(actionName)` + `startValidation(actionName)`.
2. `validateByAction(actionName, values)` (mandatory list = `mandatoryFieldsMap[action].fieldList`).
3. `getVisibleFieldsWithErrors(allFields, errors, values)` — hidden fields never block.
4. Visible errors -> `setErrors`, `setTouched`, `onValidationFailed?.(fieldNames)`, `scrollToFirstError`, stop.
   - Tabbed pages hook `onValidationFailed` to show a general error and open the first tab holding an error (ASC Overview: `findFirstTabWithErrors` in `ASC.utils.ts`, then its section edit mode; PR #123). A save that silently does nothing is a bug.
5. Else `stopValidation()` -> `onSuccess()` (mutation).

New action pages use `useActionWithValidation`; do not hand-roll the pipeline.

## Rules

- Mandatory & `requiredDependentFields` resolve through `fieldMapping.originalName` (indexed names differ per row/section).
- `resolveIsRequired(field, values)`: `byValueAnd` all match OR `byValueOr` any match; none configured -> `field.isRequired`.
- Autocomplete not-found: bare tool / tool model / spare part number fields with `autocompleteValidationRef[name] === false` -> `bareToolNumberNotFound` / `toolModelNameNotFound` / `sparePartNumberNotFound`. Error survives re-validation until a part resolves.
- Spare part not-belongs-to-tool: `sparePartNotBelongsToToolRef`; typing marks unresolved (except `SPARE_PARTS_EXCHANGE`).
- Keep `autocompleteValidationRef` a stable `useRef` owned by the page; pass via `GenericFormContext.autocompleteValidation`.
- Disabled fields (shown state, registered by GenericField in `GenericFormContext.disabledFields`; unrendered -> config `isDisabled || alwaysDisabled`) skip pattern / length / min-max; required checks stay. Config `isDisabled` alone is wrong: row qty/discount and summary `*Material` fields are config-disabled but runtime-enabled (PR #95).
- `minValue: 0` + `maxValue: 0` = no range check. Numeric text in price/number fields is range-checked (`toRangeCheckedNumber`, PR #107). Runtime ranges: `withRuntimeValueRange` + `fieldValueRanges` ref.
- Row qty / unitPrice / discount / netAmount / totalAmount shown enabled are required (empty -> required error, `0` ok), job & claim (`isEnabledRowAmountField`).
- `jobCreationDate` (editable fields only; read-only skips it): max 15 days in the past (`JOB_CREATION_MAX_PAST_DAYS`, `utils/dateFormatter.ts`); `validateJobCreationDateWindow` -> `jobCreationDateTooFarInPast`; datepicker `minDate` set in `renderDatepickerField`.
- Diagnostics recalculation reuses `validateByAction("validate", values)` filtered to payload fields (`getRecalculationPayloadErrors`) before calling the endpoint.
- Serial number check on blur (`onBlurActions` -> `getSerialNumberErrorKey`).
