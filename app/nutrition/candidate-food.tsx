"use client";

import { useState } from "react";
import type { FoodCandidate } from "@/lib/nutrition-products";
import { saveFood } from "./actions";

const nutrientFields = [["protein_g", "Protein (g)"], ["carbs_g", "Carbs (g)"], ["fat_g", "Fat (g)"], ["sodium_mg", "Sodium (mg)"]] as const;
const round = (value: number) => Math.round(value).toLocaleString();

// A food from a barcode or search that is not saved yet. One button saves it and logs the portion.
export function CandidateFood({ candidate, date, meal, custom = false, open = false }: { candidate: FoodCandidate; date: string; meal: string; custom?: boolean; open?: boolean }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const incomplete = !candidate.name || !candidate.basis_amount || !candidate.basis_unit || candidate.calories_kcal == null;
  const label = custom ? "Add this product from its label" : `${candidate.name || "Unnamed product"}${candidate.brand ? ` · ${candidate.brand}` : ""}`;
  return <details className="food-candidate" open={open}>
    <summary>{label}{!custom && <small>{candidate.calories_kcal == null ? "No calories listed" : `${round(candidate.calories_kcal)} kcal`}{candidate.protein_g == null ? "" : ` · ${candidate.protein_g} g protein`} per {candidate.basis_amount ?? "?"} {candidate.basis_unit ?? ""}</small>}</summary>
    <form action={saveFood} className="measurement-form">
      <input type="hidden" name="back" value="add" /><input type="hidden" name="date" value={date} /><input type="hidden" name="meal" value={meal} />
      <input type="hidden" name="request_id" value={requestId} suppressHydrationWarning /><input type="hidden" name="source" value={custom ? "custom" : candidate.source} />
      <input type="hidden" name="source_id" value={candidate.source_id} /><input type="hidden" name="source_version" value={candidate.source_version} />
      <div className="measurement-grid">
        <label>How much<input name="log_amount" type="number" inputMode="decimal" min="0.001" step="any" required defaultValue={candidate.serving_amount ? 1 : candidate.basis_amount ?? 100} /></label>
        <label>Unit<select name="log_unit" defaultValue={candidate.serving_amount ? "serving" : "basis"}>
          <option value="basis">{candidate.basis_unit ?? "label unit"}</option>
          {candidate.serving_amount ? <option value="serving">serving ({candidate.serving_amount} {candidate.basis_unit})</option> : null}
        </select></label>
      </div>
      <details open={incomplete}><summary>{incomplete ? "Fill in from the label" : "Check or fix the label values"}</summary>
        <div className="measurement-form">
          <label>Name<input name="name" required defaultValue={candidate.name} /></label><label>Brand<input name="brand" defaultValue={candidate.brand || ""} /></label>
          <input type="hidden" name="barcode" value={candidate.barcode || ""} />
          <div className="measurement-grid">
            <label>Values are per<input name="basis_amount" type="number" inputMode="decimal" min="0.001" step="any" required defaultValue={candidate.basis_amount ?? 100} /></label>
            <label>Unit<select name="basis_unit" required defaultValue={candidate.basis_unit || "g"}><option>g</option><option>mL</option><option value="serving">serving</option></select></label>
            <label>Energy<input name="energy" type="number" inputMode="decimal" min="0" step="any" defaultValue={candidate.calories_kcal == null ? "" : Math.round(candidate.calories_kcal * 10) / 10} /></label>
            <label>Energy unit<select name="energy_unit"><option>kcal</option><option>kJ</option></select></label>
            {nutrientFields.map(([key, title]) => <label key={key}>{title}<input name={key} type="number" inputMode="decimal" min="0" step="any" defaultValue={candidate[key] ?? ""} /></label>)}
            <label>One serving is (g or mL)<input name="serving_amount" type="number" inputMode="decimal" min="0.001" step="any" defaultValue={candidate.serving_amount ?? ""} /></label>
          </div>
          <input type="hidden" name="serving_description" value={candidate.serving_description || ""} />
        </div>
      </details>
      <button className="primary">Save and add to {meal}</button>
    </form>
  </details>;
}
