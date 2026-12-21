---
name: bass-claims
description: "ClaimOverview: claim spare-part rows, claim prices, useClaimMaterialsManager, claim validate / request approval / decisions."
---

# Claims (ClaimOverview)

## Map

| Piece          | Location                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------- |
| Page           | `modules/ClaimManagement/ClaimOverview/ClaimOverview.tsx` (~1.6k lines, read by symbol)        |
| Context        | `ClaimOverview/ClaimContext.tsx` -> `useClaimContext()`                                        |
| Rows state     | `src/hooks/useClaimMaterialsManager.ts` (`claimMaterialToMaterialItem`)                        |
| Row / area UI  | `ClaimSparePartsRow`, `ClaimSparePartsArea`, `ClaimArchivedSparePartsArea`, `ClaimSummaryArea` |
| Decisions      | `hooks/useClaimDecisionPermissions.ts`, `ClaimNoteModal` (Revise / Reject / Approve)           |
| API            | `api/services/claims`: `POST /v1/claims/{id}/prices/recalculate`, `PUT /v1/claims/{id}/prices`, `POST /v1/claims/{id}/decision`, `PATCH /v1/claims/{id}/status/pending`, `POST /v1/claims/bulk-approve` |
| Helpers        | `ClaimOverview.utils.ts` (`withClaimEditState`, `withClaimRecalculateActions`, `withClaimValidateMandatoryFields`, `applyClaimRecalculation`, `CLAIM_VALIDATE_ACTION`), `claimPositionRestrictions.ts` |
| Lists          | `ClaimList`; `ApprovalList` (job Bosch approval; bulk approve only for `BOSCH_APPROVAL_PENDING`, `MULTIPLE_APPROVAL_PENDING`) |

## Rules

- Claim rows reuse diagnostics row components and `buildMaterialsRowValues` (same as diagnostics). Field prefix: `claims_claimSpareParts#<i>_<field>`; archived: `claims_claimArchivedSpareParts`.
- Rows rebuild & re-sync on every fresh claim fetch. Claim row keys are in `MANAGED_ROW_KEY_PREFIXES` so the diagnostics snapshot never overwrites them (PR #9: row 0 lost API prices).
- Rules: matched by claim `actionType` + `jobType` from `CountryConfig.diagnosticsConfiguration.rules`. `PN` position requires `CAN_VIEW_NET_DEALER_PRICE`.
- `discountBase` missing in config -> `NET_PRICE`.
- Load: `useClaimById(id, { gcTime: 0 })` = fresh claim on every open; never mutate the cached claim / UI config in place (PR #100).
- Row edits: `withClaimRecalculateActions` adds job-style `onRecalculatePrices` actions to claim row fields that have none (deployed UIConfig may lack them) -> `POST /v1/claims/{id}/prices/recalculate` with `buildClaimPayload` + `changes` (shared `buildRecalculationChange`, `mergeRecalculationChanges`, `dropRejectedRecalculationChange` from `JobOverview.utils`); `lineId` = row `sourceMaterial.id`; response merged via `applyClaimRecalculation`.
- Validate: `onValidateClaim` -> `buildClaimPayload` + accumulated `changes` -> `handleActionWithValidation(CLAIM_VALIDATE_ACTION /* "validate" */, ...)` -> `PUT /v1/claims/{id}/prices`; response merged into claim data and synced; changes cleared on success. Mandatory list = config list UNION position / sparePartNumber / type / quantity (`withClaimValidateMandatoryFields`). Errors show backend detail + params via `getApiErrorMessage`.
- Request approval enabled only when `arePricesValidatedRef.current && !hasClaimChangesRef.current` (refs, not state — avoids stale render).
- Adding a row / special materials sets `hasClaimChangesRef = true`, `arePricesValidatedRef = false`.
- Edit mode (`isClaimEditMode`) = job diagnostics: `withClaimEditState` opens only `claimSpareParts` / `claimArchivedSpareParts` areas (fields keep `alwaysDisabled`); claim data and summary keep their UI-config disabled state, all countries. View mode disables the whole tab (`setSectionDisabledState`); section stays enabled so the editClaim action renders. No country hardcodes (TR/ZA lock list removed, PR #125).
- Row deletion allowed only in edit mode + status `REVISED` (`canDeleteRows`). Status `PENDING` locks material inputs (`isClaimPending`).
- Row delete / restore from archived: `useClaimMaterialsManager` bumps `rowsChangedVersion` -> `onRecalculateClaimPricesAfterRowsChange` -> recalculate with `changes: []` on the settled rows (never the PUT); invalid form -> silent skip (PR #48, #93). Never-saved row delete removes it. Archive sets `ARCHIVED_STATUS`; restore / active load maps ARCHIVED -> PENDING.
- Each claim row carries its own API material as `sourceMaterial` through load, delete/archive and restore; `buildClaimPayload` reads status/approvedBy from it, never from `claimData.materials[idx]` (PR #48).
- Row naming: `claims_claimSpareParts#N_*` keeps N after a delete and new rows get max+1, so N != index in `materials[]`. Map rows by rank (`getClaimRowMaterialIndex` in `ClaimSparePartsRow.utils.ts`) and by each area's own prefix (`rowPrefixes[i]`), never by `#i`.
- "Add row" type: `resolveClaimRowType` = claim jobType, else diagnostic jobType, else `WARRANTY`, else first enabled option; candidates the type dropdown does not offer are skipped. Explosion-drawing / product-detail rows default to `WARRANTY`.
- Position `SM` is offered only on a row that already holds it (appended if the options lack it); other rows never see it.
- REVISED claims cannot add new FR / PC rows (temporary, `claimPositionRestrictions.ts`): positions shown disabled; existing FR / PC rows keep their value with qty locked (PR #115-#117).
- Claim summary discount/total callbacks are no-ops; claim summary is read-only.
- Statuses: `PENDING`, `REVISED`, `APPROVED`, `REJECTED`; backend `null` -> `PENDING` badge (shared `resolveRowStatus`).
- No FR / PC price-range logic on claims; claim row price fields stay disabled.

## Tests

- `ClaimSparePartsRow.utils.test.ts`, `useClaimMaterialsManager.test.ts`, `useClaimMaterialsManager.integration.test.tsx`, `ClaimOverview.test.tsx`, `ClaimSparePartsRow.test.tsx`.
