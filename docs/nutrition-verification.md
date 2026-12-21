# Nutrition diary verification

Verified on 13 December 2026 using synthetic data, an isolated PostgreSQL 16 container, and a separate local Supabase/PostgreSQL 17 stack. The app ran locally on port 3102. The Supabase stack used a test-only approximation of the pre-existing profiles/daily_logs schema followed by the repository migrations. No real diary fixtures or private screenshots are included.

## Requirement evidence

| Requirement | Observed evidence |
| --- | --- |
| Custom foods and persistence | Mobile browser saved a label with 836.8 kJ per 100 g as 200 kcal, then logged 150 g as 300 kcal, 15 g protein, 30 g carbs and 12 g fat. Sodium remained unknown. Refresh preserved the entry. |
| Quantities and units | SQL and real authenticated Data API tests exercised fractional recipe servings, declared g and mL bases, 750 mL against a per-100 mL product, explicit alias portion overrides and incompatible-unit rejection. |
| Recipes | SQL/API tests created a two-food batch totalling 1,200 kcal and 100 g protein across four servings. Logging 1.5 servings produced 450 kcal and 37.5 g protein. Saved recipe changes preserved the historical entry. The mobile editor showed batch/per-serving previews and saved/logged fractional servings. |
| Diary corrections and repeats | Browser correction changed a 100 kcal manual entry to 1.5 portions and 150 kcal. Repeating it on another date preserved that portion. Deleting the final item returned totals to unknown. API tests verified date moves and original snapshot scaling after source edits. |
| Atomicity and retries | SQL/API tests verified exact-request deduplication, changed-payload rejection, multi-item rollback, repeated snapshot writes, and rejection of delayed retries after deletion. Successful request receipts survive entry deletion. |
| Concurrent writes | Two real database connections overlapped while the first held the owner transaction lock. The second waited, then the combined daily total was 300 kcal. |
| Existing daily records | Legacy totals blocked itemized logging until explicit conversion. Synthetic weight, steps, notes, intent and completeness survived. Subsequent weight/intent updates retained derived nutrition totals. |
| Completeness and intent | Item logging left status/intent unchanged. The browser exposed a separate completeness selector and existing day-detail intent controls. Removing the final item left unknown totals. |
| Australian reference data | Rebuilding the pinned AFCD workbook produced 1,588 per-100 g and 213 per-100 mL profiles. Browser search displayed the two bases distinctly, and saving a reference food worked. The importer checks input hash and nutrient column labels. |
| Branded search | Explicit Australian branded name search returned results from the documented Open Food Facts staging endpoint. The app filters candidates against product/brand names. |
| Barcode lookup | Browser exact lookup returned a product for review. A corrected energy value saved and subsequent lookup used the saved record. An unknown all-zero barcode offered custom creation and retained its leading zeros. Incomplete nutrient/basis parsing has focused automated tests. |
| Personal aliases | Browser saved a confirmed food alias/default. Authenticated API/SQL tests resolved normalized aliases, three default recipe portions, explicit 750 mL overrides, and unchanged history after default edits. Missing aliases fail for focused clarification. |
| Privacy and ownership | Two-user authenticated Data API tests denied cross-owner food insertion, ingredient references and entry reads. Anonymous table/RPC calls were denied. SQL tests verify owner RLS and minimum grants even under Supabase-style default grants. Authenticated TRUNCATE and receipt deletion privileges are revoked. |
| Existing training/body behavior | Authenticated API tests created and reread a workout session, exercise and set, and verified bodyweight/intent updates alongside nutrition. Today, Timeline and day detail displayed the same 150 kcal browser-test total. |
| Sources and dependencies | Versioned AFCD import, source notices and reuse notes are included. Open Food Facts receives only explicit search words/barcodes and a custom User-Agent. Scanner dependencies are pinned and loaded on request. |

## Commands and results

- `pnpm lint` passed with the same two pre-existing image-element warnings in Body and day detail.
- `pnpm exec next typegen` and `pnpm exec tsc --noEmit` passed.
- `pnpm build` passed with the regular worktree dependency installation.
- `node --test tests/nutrition-products.test.mjs` passed three source-parser tests. Node reports a harmless module-type inference warning for the directly imported TypeScript module.
- `bash scripts/test-nutrition.sh` passed SQL calculation, ownership, retry and concurrent-write suites in a disposable container.
- `tests/nutrition-api.test.mjs` passed against the isolated Supabase stack using local publishable-key and owner-session authentication, including second-user and anonymous isolation and existing-feature regression checks.
- `supabase db advisors --local --type security --level warn --fail-on error` reported no issues. An additional explicit privilege audit found inherited TRUNCATE grants, which were revoked and covered by regression tests.
- Mobile browser smoke tests used a 390 × 844 viewport. No horizontal overflow was observed in the inspected diary views.

## Review limitations

Physical iPhone Safari camera scanning has not been verified. HTTPS, rear-camera preference, EAN/UPC decoding, camera stop/cleanup and manual fallback are implemented. No claim is made that a real iPhone camera scan or native permission-denial flow was tested. The camera path requires device verification before rollout.

Update, 21 December 2026: the connector limitation below no longer applies. Bodyweight and food logging through the private connection were verified on the live database in a rolled-back transaction. See `agent-logging.md`.

The connected Supabase management tool was inspected with a read-only identity query. It returns database role `postgres` and no owner identity. Live ChatGPT/Claude owner-authenticated logging cannot be verified through that connection. The constrained invoker RPCs were verified with synthetic owner-authenticated Data API calls. An existing external tool forwarding an authorized owner session must be configured and verified before conversational production logging is claimed. No new service-role key or RLS bypass is part of the interface.

Open Food Facts is a community service and staging data can be incomplete or unavailable. Runtime failure retains saved foods and manual entry. The per-owner request budget assumes this private single-owner deployment. Other clients sharing its egress IP can contribute to provider limits.

This change is delivered as a draft PR for review. Production migration, deployment and merge require a later attended rollout.

The feature branch has Vercel Git deployments disabled in `vercel.json` to honor the draft-only execution boundary. [Vercel branch deployment configuration](https://vercel.com/docs/project-configuration/git-configuration).
