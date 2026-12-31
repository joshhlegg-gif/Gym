"use client";

import { useState } from "react";
import { saveRecipe } from "./actions";

type Food = {
  id: string; name: string; brand: string | null; basis_amount: number; basis_unit: string;
  serving_amount: number | null; calories_kcal: number | null; protein_g: number | null;
  carbs_g: number | null; fat_g: number | null; sodium_mg: number | null;
};
type Ingredient = { id: string; food_id: string; amount: number; unit: string };
type Recipe = { id: string; name: string; batch_servings: number };
const nutrientLabels = { calories_kcal: "kcal", protein_g: "g protein", carbs_g: "g carbs", fat_g: "g fat", sodium_mg: "mg sodium" } as const;

export default function RecipeEditor({ foods, recipe, ingredients, date }: {
  foods: Food[]; recipe?: Recipe; ingredients: Ingredient[]; date: string;
}) {
  const [rows, setRows] = useState(ingredients);
  const [servings, setServings] = useState(String(recipe?.batch_servings ?? 1));
  const [query, setQuery] = useState("");
  const choices = foods.filter(food => `${food.name} ${food.brand || ""}`.toLowerCase().includes(query.toLowerCase()));
  function change(id: string, values: Partial<Ingredient>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...values } : row));
  }
  function total(key: keyof typeof nutrientLabels) {
    if (!rows.length) return null;
    let sum = 0;
    for (const row of rows) {
      const food = foods.find(food => food.id === row.food_id);
      if (!food || food[key] == null || !Number.isFinite(row.amount) || row.amount <= 0) return null;
      const quantity = row.unit === food.basis_unit ? row.amount : row.unit === "serving" && food.serving_amount ? row.amount * food.serving_amount : null;
      if (quantity === null) return null;
      sum += Number(food[key]) * quantity / Number(food.basis_amount);
    }
    return sum;
  }
  const format = (value: number | null) => value === null || !Number.isFinite(value) ? "Unknown" : value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return <form action={saveRecipe} className="measurement-form">
    <input type="hidden" name="date" value={date} /><input type="hidden" name="back" value="foods" />
    <input type="hidden" name="id" value={recipe?.id || ""} />
    <input type="hidden" name="ingredients" value={JSON.stringify(rows.map(({food_id,amount,unit}) => ({food_id,amount,unit})))} />
    <label>Recipe name<input name="name" required defaultValue={recipe?.name || ""} /></label>
    <label>Servings in the whole batch<input name="batch_servings" type="number" min="0.001" step="any" required value={servings} onChange={event => setServings(event.target.value)} /></label>
    <label>Find an ingredient<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="nutrition-choices">{choices.map(food => <button key={food.id} type="button" onClick={() => setRows(current => [...current, { id: crypto.randomUUID(), food_id: food.id, amount: Number(food.basis_amount), unit: food.basis_unit }])}>Add {food.name}{food.brand ? ` · ${food.brand}` : ""}</button>)}</div>
    {rows.map(row => {
      const food = foods.find(food => food.id === row.food_id);
      return <fieldset key={row.id}><legend>{food?.name || "Unavailable food"}</legend>
        <label>Ingredient<select value={row.food_id} onChange={event => {
          const selected = foods.find(food => food.id === event.target.value)!;
          change(row.id, { food_id: selected.id, amount: Number(selected.basis_amount), unit: selected.basis_unit });
        }}>{foods.map(food => <option key={food.id} value={food.id}>{food.name}{food.brand ? ` · ${food.brand}` : ""}</option>)}</select></label>
        <label>Quantity<input type="number" min="0.001" step="any" required value={Number.isFinite(row.amount) ? row.amount : ""} onChange={event => change(row.id, {amount: event.target.valueAsNumber})} /></label>
        <label>Unit<select value={row.unit} onChange={event => change(row.id, {unit: event.target.value})}><option value={food?.basis_unit}>{food?.basis_unit}</option>{food?.basis_unit !== "serving" && food?.serving_amount && <option value="serving">serving</option>}</select></label>
        <button type="button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Remove ingredient</button>
      </fieldset>;
    })}
    <div aria-live="polite"><strong>Batch nutrition</strong><p>{(Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).map(key => `${format(total(key))} ${nutrientLabels[key]}`).join(" · ")}</p>
      <strong>Per serving</strong><p>{(Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).map(key => {
        const value = total(key);
        return `${format(value === null || Number(servings) <= 0 ? null : value / Number(servings))} ${nutrientLabels[key]}`;
      }).join(" · ")}</p></div>
    <button className="primary" name="intent" value="save" disabled={!rows.length}>Save recipe</button>
    {recipe && <button name="intent" value="copy" disabled={!rows.length}>Save modified copy</button>}
  </form>;
}
