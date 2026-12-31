"use client";

import { useState } from "react";
import { portion, type Portionable } from "@/lib/nutrition-format";
import { logFood } from "./actions";

// Change the amount and see its calories before adding it.
export default function PortionForm({ item, date, meal, amount, unit, requestId }: { item: Portionable; date: string; meal: string; amount: number; unit: string; requestId: string }) {
  const [quantity, setQuantity] = useState(String(amount));
  const [chosenUnit, setChosenUnit] = useState(unit);
  const values = portion(item, Number(quantity), chosenUnit);
  return <form action={logFood} className="measurement-form">
    <input type="hidden" name="back" value="add" /><input type="hidden" name="date" value={date} /><input type="hidden" name="meal" value={meal} />
    <input type="hidden" name={item.kind === "recipe" ? "recipe_id" : "food_id"} value={item.id} /><input type="hidden" name="name" value={item.name} />
    <input type="hidden" name="request_id" value={requestId} />
    <div className="measurement-grid">
      <label>How much<input name="amount" type="number" inputMode="decimal" min="0.001" step="any" required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
      <label>Unit<select name="unit" value={chosenUnit} onChange={event => setChosenUnit(event.target.value)}>
        <option value={item.basis_unit}>{item.basis_unit}</option>
        {item.basis_unit !== "serving" && item.serving_amount ? <option value="serving">serving ({item.serving_amount} {item.basis_unit})</option> : null}
      </select></label>
    </div>
    <p aria-live="polite"><strong>{values.calories_kcal == null ? "Calories unknown" : `${Math.round(values.calories_kcal).toLocaleString()} kcal`}</strong> · {values.protein_g == null ? "protein not on file" : `${Math.round(values.protein_g)} g protein`}</p>
    <label className="food-check"><input type="checkbox" name="estimated" /> This is an estimate</label>
    <button className="primary">Add to {meal}</button>
  </form>;
}
