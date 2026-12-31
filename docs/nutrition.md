# Nutrition diary v1

Food (`/nutrition`) is the day's diary. The top shows calories and protein left against the active phase's `target_calories_kcal` and `target_protein_g`. It adds up the known values and says how many items have none on file. **Finish day** marks the day fully tracked.

**+ Add food** on a meal opens `/nutrition/add`. Usual foods come first, with this meal's regulars at the top. The + button logs the last portion used, and tapping the name changes the amount first. Search covers saved foods, the Australian reference foods and Open Food Facts together. A barcode or search result is saved and logged with one button. The page stays open so several foods can be added in a row.

My foods (`/nutrition/foods`) holds editing, recipes, archiving, and personal names.

Create custom foods from a label, using its explicit g, mL or serving basis. A defined serving is a quantity in that basis. For example, a 250 mL serving of a per-100 mL product is entered as serving amount 250. Unknown nutrients stay blank. Enter label energy in kcal or kJ. No gram-to-mL conversion is inferred.

Search also shows the versioned Australian reference projection. Submitting a search also sends those words to Open Food Facts for branded products. Barcode entry and camera decoding check saved products first, then Open Food Facts. Review identity, nutrition basis and nutrients before saving. If a barcode is unknown, create a custom food linked to its text barcode. Missing camera permission or an external lookup failure leaves manual entry available. The app does not photograph labels or retain camera frames.

Recipes contain foods and quantities plus a batch serving count. The editor shows batch and per-serving nutrition. Add/remove/substitute foods or change quantities and servings, then save. Use Save modified copy to make a one-off variant and log it without overwriting the original recipe. Recipes log as one diary item. Recorded ingredient details refer to the batch at log time. Later food or recipe edits and archives preserve past diary snapshots.

Correct or repeat an entry from its meal group. Quantity corrections scale the originally recorded values, even if the saved source has changed. Manual estimates also allow explicit name and nutrient corrections. Repeating copies the recorded portion to the chosen date and meal. A fresh repeat is a separate consumption item.

A date with manual/imported totals requires an explicit switch before itemized logging. This replaces its nutrition totals with diary totals and preserves weight, steps, notes, intent and completeness. Empty itemized dates have unknown totals. Incomplete nutrient totals remain unknown if any item lacks that nutrient. Logging one meal does not mark the day fully tracked. Set completeness explicitly and use day detail for logging intent.

Personal names and default portions are owner-scoped database records. Save a confirmed alias for a food or recipe, optionally with a default quantity and unit. Correct or remove it in Nutrition. A different quantity in a log never changes that default. The external workflow below handles natural-language interpretation.

## External conversational logging

Josh's connected agents log through the Supabase connector's private database connection. Follow [agent-logging.md](agent-logging.md), which has the rules and exact calls. No app sign-in or owner token is needed.

A tool that instead holds an authorized owner's access token can call the same functions through the ordinary Data API. That token is a private credential and must not be pasted into chat, fixtures or Git.

The constrained interface is as follows.

| Action | Interface |
| --- | --- |
| Resolve timezone/date | Read own `profiles.time_zone`, compute the requested local date |
| Search/read live saved foods | Read `nutrition_foods`, filter name/brand and `archived=false` |
| Search/read live recipes | Read `nutrition_recipes` and `nutrition_recipe_ingredients` |
| Resolve personal shorthand | `nutrition_resolve_alias(p_alias, p_amount?, p_unit?, p_multiplier=1)` |
| Preview deterministic nutrition | `nutrition_food_portion(p_food,p_amount,p_unit)` or `nutrition_recipe_portion(p_recipe,p_amount)` |
| Atomic multi-item log | `nutrition_log_items(p_items)` |
| Correct amount/date/meal | `nutrition_edit_entry(p_id,p_date,p_meal,p_amount)` |
| Correct manual estimate totals | `nutrition_correct_estimate(p_id,p_values)` |
| Repeat historical portion | `nutrition_repeat_entry(p_id,p_date,p_meal,p_request_id)` |
| Undo/delete | Delete own `nutrition_entries` row by saved ID |
| Verify result | Read returned IDs, `nutrition_entries` and own `daily_logs` for every affected date |

Resolve references from live owner-scoped records. Clarify material uncertainty such as raw/cooked food, brand, portion, or absent defaults with one focused question. Never fabricate precise restaurant values. Mark estimates and keep unknown nutrients null. Save permanent aliases/defaults only after the owner confirms them. Unambiguous already-confirmed aliases can be logged without another confirmation.

For the synthetic phrase “Log 1.5 servings of a saved recipe for dinner yesterday”, resolve the live recipe ID and yesterday in the owner's timezone, generate one UUID request ID, and pass the following `p_items` as described in agent-logging.md. Replace placeholders with the resolved values.

```json
{
  "p_items": [{
    "recipe_id": "<resolved-recipe-uuid>",
    "amount": 1.5,
    "unit": "serving",
    "date": "<local-yesterday-YYYY-MM-DD>",
    "meal": "dinner",
    "request_id": "<stable-item-request-uuid>"
  }]
}
```

“Three usual coffees” uses `alias: "usual coffee"` and `multiplier: 3`. “750 mL milk” uses the confirmed milk alias with explicit `amount: 750` and `unit: "mL"`, overriding its default for that entry only. “This morning” can use today's local date and breakfast where the context is clear. Several requested items belong in one `p_items` array. Each item needs its own stable request UUID. Reuse the exact original payload and UUID on transport retry. A changed payload is rejected. A deleted request cannot recreate the deleted food. New consumption needs a new UUID.

Read back saved IDs, quantities and totals, then report them. Corrections and undo refer to those entry IDs. A recipe total is never also written as ingredient entries. If any item fails validation or needs legacy-date conversion, the entire multi-item request rolls back. Ask before replacing pre-existing daily totals.

## Test commands

Run `pnpm lint`, `pnpm exec next typegen`, `pnpm exec tsc --noEmit`, `pnpm build`, `node --test tests/nutrition-products.test.mjs` and `bash scripts/test-nutrition.sh`. The SQL runner creates and removes an isolated PostgreSQL container with synthetic fixtures and no published port. It includes real concurrent connections and does not use remote credentials.

`tests/nutrition-api.test.mjs` additionally requires an isolated loopback Supabase stack with the repository migrations and existing profiles/daily_logs schema. For a fresh local stack, the synthetic pre-existing-schema approximation is provided in `tests/nutrition/supabase-baseline.sql` and must precede the repository migrations. Supply only its `TEST_SUPABASE_URL` and `TEST_SUPABASE_PUBLISHABLE_KEY`. The test creates synthetic authenticated accounts, exercises the real Data API, and leaves them in that disposable stack. It refuses a non-loopback host. No production credentials or service-role key are used by this test.

See `nutrition-verification.md` for observed results and `nutrition-sources.md` for reproducible data setup and licensing.
