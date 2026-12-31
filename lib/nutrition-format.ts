export function formatNutrient(value: number | null | undefined): string {
  return value == null ? "Unknown" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 });
}

export const meals = ["breakfast", "lunch", "dinner", "snack"] as const;

export type Portionable = {
  kind: "food" | "recipe"; id: string; name: string; brand?: string | null;
  basis_amount: number; basis_unit: string; serving_amount?: number | null;
  calories_kcal: number | null; protein_g: number | null;
};

// Preview only. The database calculates the saved values.
export function portion(item: Portionable, amount: number, unit: string) {
  const quantity = unit === item.basis_unit ? amount : unit === "serving" && item.serving_amount ? amount * Number(item.serving_amount) : NaN;
  const scale = quantity / Number(item.basis_amount);
  const at = (value: number | null) => value == null || !Number.isFinite(scale) ? null : Number(value) * scale;
  return { calories_kcal: at(item.calories_kcal), protein_g: at(item.protein_g) };
}

type Logged = { calories_kcal: number | null; protein_g: number | null };
// Adds up what is known, and counts items with a missing value instead of hiding the total.
export function dayTotals(entries: Logged[], daily?: Logged | null) {
  if (!entries.length) return { calories: Number(daily?.calories_kcal ?? 0), protein: Number(daily?.protein_g ?? 0), missingCalories: 0, missingProtein: 0 };
  const sum = (key: keyof Logged) => entries.reduce((total, entry) => total + Number(entry[key] ?? 0), 0);
  const missing = (key: keyof Logged) => entries.filter(entry => entry[key] == null).length;
  return { calories: sum("calories_kcal"), protein: sum("protein_g"), missingCalories: missing("calories_kcal"), missingProtein: missing("protein_g") };
}
