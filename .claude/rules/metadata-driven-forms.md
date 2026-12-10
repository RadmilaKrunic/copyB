---
paths:
  - "src/components/generics/**"
---

# Metadata-Driven Forms — BASS-Next

## Core Pattern: Three-Level Hierarchy

**Section → Area → Field**

Forms are defined as JSON metadata and rendered dynamically by generic components:

```
GenericForm (formGroup, sections)
  ↓
GenericSection (section name, areas)
  ↓
GenericArea (area name, fields)
  ↓
GenericField (field type, name, attributeMapping)
```

All generic components **consume Formik context via `useFormikContext()`** — never prop-drill form state.

## Field Types (13 supported)

From `src/components/generics/Field/GenericField.types.ts`:

- `text`, `email`, `tel` — mapped to `<TextField>`
- `price`, `number` — mapped to `<NumberInputFiled>`
- `button` — action trigger (no form value)
- `radiogroup` — mapped to `<RadioGroup>`
- `checkbox` — mapped to `<Checkbox>`
- `datepicker` — mapped to `<DatePicker>`
- `dropdown` — static or dynamic via `optionsEndpoint`
- `upload` — mapped to `<FileUpload>`
- `textarea` — mapped to `<TextArea>`
- `autocomplete` — mapped to `<AutoComplete>` with `autoFillFields` support

## Key Field Properties

From `src/components/generics/Field/GenericField.types.ts`:

```typescript
interface Field {
  name: string; // Formik field name
  type: string; // Rendering type (text, dropdown, autocomplete, etc.)
  attributeMapping?: string; // Dot-notation API path (e.g., "order.customer.firstName")
  subtype?: string; // Special behavior: diagnosticPosition, diagnosticPartNumber, diagnosticFaultCode
  autoFillFields?: string[]; // Sibling fields to auto-populate on autocomplete selection
  dependentFields?: Array<{
    // Conditional visibility dependencies
    fieldName: string;
    fieldValue: string; // "-" is wildcard (any non-empty value)
  }>;
  dependFieldCondition?: "AND" | "OR"; // How dependentFields are combined
  optionsEndpoint?: {
    // Dynamic dropdown options from API
    url: string;
    method: string;
    queryParams?: Record<string, string>;
  };
  hiddenForStatuses?: string[]; // Job statuses where field is hidden
  permissions?: string[]; // Checked by useHasPermission(); empty array = always visible
  requiredDependentFields?: {
    // Conditional required validation
    byValueOr?: Array<{ fieldName: string; fieldValue: unknown }>;
    byValueAnd?: Array<{ fieldName: string; fieldValue: unknown }>;
  };
  onValueChange?: string; // Callback name from actionCallbacks map
  sameDataFieldAs?: string; // Mirror value to another field
  fieldMapping?: {
    // Used by UIConfiguration system
    originalName: string;
  };
}
```

## GenericField Rendering Logic

Real example from `src/components/generics/Field/GenericField.tsx`:

```typescript
import { TextField, TextArea, Checkbox, Button } from "@bosch/react-frok";
import { useFormikContext } from "formik";
import AutoComplete from "components/ui/AutoComplete/AutoComplete";
import DatePicker from "components/ui/DatePicker/DatePicker";
import NumberInputFiled from "components/ui/NumberInputField/NumberInputFiled";
import DynamicDropdown from "components/ui/DynamicDropdown/DynamicDropdown";
import RadioGroup from "components/ui/RadioGroup/RadioGroup";
import FileUpload from "components/ui/FileUpload/FileUpload";

const GenericField = ({ field }: { field: Field }) => {
  const { values, setFieldValue } = useFormikContext<Record<string, unknown>>();

  // Conditional visibility check
  const isVisible = isFieldVisible(field, values, field.dependFieldCondition);
  if (!isVisible) return null;

  // Permission check
  const hasPermission = useHasPermission(field.permissions || []);
  if (!hasPermission) return null;

  // Type-based rendering
  switch (field.type) {
    case "text":
    case "email":
    case "tel":
      return <TextField name={field.name} type={field.type} />;

    case "price":
    case "number":
      return <NumberInputFiled name={field.name} />;

    case "textarea":
      return <TextArea name={field.name} />;

    case "checkbox":
      return <Checkbox name={field.name} />;

    case "radiogroup":
      return <RadioGroup name={field.name} options={field.options} />;

    case "datepicker":
      return <DatePicker name={field.name} />;

    case "dropdown":
      if (field.optionsEndpoint) {
        return <DynamicDropdown name={field.name} optionsEndpoint={field.optionsEndpoint} />;
      }
      return <Dropdown name={field.name} options={field.options} />;

    case "autocomplete":
      return (
        <AutoComplete
          name={field.name}
          autoFillFields={field.autoFillFields}
          onSelect={(option) => handleAutoCompleteSelect(option, field, setFieldValue)}
        />
      );

    case "upload":
      return <FileUpload name={field.name} />;

    case "button":
      return <Button onClick={() => handleButtonClick(field)}>{field.label}</Button>;

    default:
      return null;
  }
};
```

## Conditional Visibility Pattern

Fields/Areas/Sections support **conditional visibility** via `dependentFields`:

```typescript
{
  name: "repairCost",
  type: "price",
  dependentFields: [
    { fieldName: "repairType", fieldValue: "paid" }  // Show only if repairType === "paid"
  ],
  dependFieldCondition: "AND"
}
```

Wildcard value (`"-"`): any non-empty value satisfies the dependency:

```typescript
{
  name: "notes",
  type: "textarea",
  dependentFields: [
    { fieldName: "status", fieldValue: "-" }  // Show if status has ANY non-empty value
  ]
}
```

## Custom Areas

`CustomAreasMapper.tsx`: ordered `CUSTOM_AREA_MATCHERS` (`area.name.includes(...)`, first match wins; specific names before generic ones). Main entries:

| Area name contains                                    | Component                                     |
| ----------------------------------------------------- | --------------------------------------------- |
| `accessory`                                           | `AccessoryArea` (editable only on create)     |
| `claimDocumentList` / `documentList`                  | `DocumentTabArea`                             |
| `claimNotesList` / `notesList`                        | `NotesList`                                   |
| `claimArchivedSpareParts` / `claimSpareParts`         | `ClaimArchivedSparePartsArea` / `ClaimSparePartsArea` |
| `diagnosticsSpareParts` / `archivedSpareParts`        | `SparePartsArea` / `ArchivedSparePartsArea`   |
| `claimDiagnosticsSummary` / `diagnosticsSummary`      | `ClaimSummaryArea` / `SummaryArea`            |
| ASC: `AscReimbursementArea`, `laborRules*`, freight/packaging, `specialMaterials*` | ASC config areas |

No match -> `null` -> default `GenericArea` rendering.

## UIConfiguration Loading

**Production**: Forms fetched from `/v1/countries/{countryCode}/ui-configuration` and cached in React Query under `["UIConfiguration", countryCode]`.

**Development** (`import.meta.env.DEV`): `data/data<CC>.json` (CN, TR, ZA); missing file -> API. See `bass-uiconfiguration-local` skill. `GenericForm.data.ts` is only a static reference.

## GenericFormContext

Shared state between modules and nested generic components:

```typescript
// src/components/generics/Form/GenericForm.context.ts
interface GenericFormContextType {
  allFields: Field[];
  setAllFields: Dispatch<SetStateAction<Field[]>>;
  mandatoryFields: Record<string, ActionMandatoryFields> | null;
  setMandatoryFields: Dispatch<SetStateAction<Record<string, ActionMandatoryFields> | null>>;
  actionCallbacks: Record<string, ActionCallback>; // resolved by field onValueChange / onBlur / onAction names
  radioSourceCallbacks?: Record<string, RadioSourceCallback>;
  onDeleteStart?: () => void;
  onDeleteEnd?: () => void;
  onAreaValueChange?: (areaName: string, formValues?: Record<string, unknown>) => void;
  autocompleteValidation?: RefObject<Record<string, boolean>>;
  sparePartNotBelongsToTool?: RefObject<Record<string, boolean>>;
  disabledFields?: RefObject<Record<string, boolean>>; // shown disabled state, written by GenericField, read by validator
  fieldValueRanges?: RefObject<Record<string, FieldValueRange>>; // runtime min/max (FR/PC price range)
  resolveDefaultQuantities?: ResolveDefaultQuantities; // protected-row default qty (job & claim)
  allowedPositions?: AllowedPosition[]; // claim rows; unset -> DiagnosticsContext positions
  isSubmitting?: boolean; // locks attachment upload/delete only
  warrantyPanelInfo?: WarrantyPanelInfo;
  isRepairAnswerLocked?: boolean;
  // + ASC config state (selected labor/freight/packaging rules, edit state, cost tables)
}
```

Field actions: `field.onValueChange` / `field.onBlur` name a key in `actionCallbacks`; `GenericField` runs it through `invokeFieldAction` (arity <= 1 `onValueChange` handlers get `(value)`, others `(name, value)`). Diagnostics order rules (position rules first, spare part commit sequence) live in `.github/skills/bass-diagnostics/SKILL.md`.

`onAreaValueChange` (`GenericArea`) fires for user edits only, after Formik holds the new value. Any change / click / keydown inside the area arms it; blur, or a capture-phase `pointerdown` / `focusin` outside the area, disarms it (deferred). Values written by code while disarmed (API prices, reloads) are ignored. Do not rely on blur alone: Playwright `selectOption` never focuses a select (PR #25, #43). Consumers dedupe side effects by payload, e.g. JobOverview runs the asset warranty check only when the asset payload key changes, not on every job refetch (PR #54).

API -> form: `mapValuesFromAPI` treats API `null` as missing and keeps the old form value. Where null must clear a value (diagnostic material id / prices), normalize before syncing (`clearNullMaterialValues`). `syncMaterialsWithForm(..., { syncServerOwnedFields: true })` also copies id, status and prices (incl. 0) from the form; diagnostics opts in, claims do not.

Consumed via:

```typescript
const { actionCallbacks, allFields } = useContext(GenericFormContext);
```

## Critical Rules

- **All generic components consume Formik context** — `useFormikContext()`, never prop-drill
- **Permission check via `useHasPermission(field.permissions || [])`** — empty array = always visible
- **Conditional visibility via `isFieldVisible(field, allFields, values)` / `isDependedAndVisible(...)`** (`generics/utils.ts`)
- **AutoComplete auto-fills sibling fields** — use `autoFillFields` array
- **Dynamic dropdowns load via `optionsEndpoint`** — not static options
- **`attributeMapping` is the source of truth** for API serialization via `mapValuesToAPI()`
