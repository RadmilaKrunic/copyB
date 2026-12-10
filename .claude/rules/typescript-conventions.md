---
paths:
  - "src/**/*.ts"
  - "src/**/*.tsx"
---

# TypeScript Conventions — BASS-Next

## Imports

Import order (convention, not lint-enforced):
- External dependencies (`react`, `axios`, `@tanstack/react-query`, etc.)
- Internal path aliases (`@/`, `api/`, `components/`, `modules/`, `hooks/`, `utils/`, `types/`)
- Relative imports — prefer aliases in new code; ~90 existing files still use `../` imports, do not churn them

Path aliases configured in `tsconfig.json`:
- `@/` → `src/`
- Bare names: `api/`, `components/`, `modules/`, `hooks/`, `utils/`, `types/`

Example:
```typescript
import { useFormikContext } from "formik";
import { useQuery } from "@tanstack/react-query";
import axiosClient from "api/axios-client/axiosClient";
import { GenericField } from "components/generics/Field/GenericField";
import { useFormInitialization } from "hooks/useFormInitialization";
```

## Naming

- **Interfaces**: PascalCase — `GenericForm`, `Section`, `Field`, `JobOverviewItem`
- **Types**: PascalCase — use interfaces for data structures, types for unions/utilities
- **Components**: PascalCase — `GenericField`, `AccessoryArea`, `JobOverview`
- **Hooks**: `use` prefix — `useFormikContext`, `useDiagnosticsManager`, `useHasPermission`
- **Files**: kebab-case for SCSS, PascalCase for `.tsx`/`.ts` components/types
- **Constants**: UPPER_SNAKE_CASE — `DEFAULT_STALE_TIME_MS`, `PERMISSIONS`

## Type Definitions

- **Interfaces for data structures** — not types (e.g., `Field`, `Area`, `Section`)
- **Never use `any`** — linter enforces this strictly
- **Use `unknown` for dynamic values** — cast with type guards
- **Type files named `*.types.ts`** — colocated with their module

Example from `GenericField.types.ts`:
```typescript
interface Field {
  name: string;
  type: string;
  attributeMapping?: string;
  subtype?: string;
  autoFillFields?: string[];
  dependentFields?: { fieldName: string; fieldValue: string }[];
  dependFieldCondition?: "AND" | "OR";
  permissions?: string[];
}
```

## Strict Type Checking

- **`unknown` for untyped API responses** — cast after validation
- **Type guards for runtime validation** — especially for form values
- **Explicit return types for exported functions**
- **Generic constraints** — `<T extends object>` when applicable

## tsconfig & Sonar

Full checklist: "Type & Sonar gate" in `.github/copilot-instructions.md`. Code-level details:

- Root `tsconfig.json` is non-strict (`npm run typecheck`, Sonar `sonar.typescript.tsconfigPath`); `tsconfig.app.json`, `tsconfig.test.json`, `tsconfig.node.json` are strict. Verify with `tsc` both without and with `--strict`.
- Non-strict does not narrow `typeof x === "object" && x !== null` out of a fall-through; check `null` separately first (PR #36).
- Sonar S4325 flags `!` / `as` casts as unnecessary under the non-strict root. Don't delete them blindly; rewrite assertion-free (narrowing, widened declared type, `defined()` helper in tests).
- Backend fields that can be `null` are typed `T | null` (e.g. `MaterialItem.status: string | null`), not cast at the use site.
- `useRef<Promise<void> | null>` guards: test with `ref.current !== null` (S6544), loop `while (ref.current !== null) await ref.current` to wait.
- Sonar S6551: never `String(unknown)`; narrow, or `JSON.stringify` non-strings.
- S3776: measure in cloud with `eslint-plugin-sonarjs` (`"sonarjs/cognitive-complexity": ["error", 0]` prints every score); split at >= 12.

## Console Logging

- No `console.log` in production code.
- `console.error` is the existing pattern in API `action.ts` catch blocks (log + rethrow) and for failed async field actions; `console.warn` for the missing local UIConfiguration file. Keep to these cases.
