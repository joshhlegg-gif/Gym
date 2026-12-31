export type FoodCandidate = {
  name: string; brand: string | null; barcode: string | null;
  basis_amount: number | null; basis_unit: "g" | "mL" | "serving" | null;
  calories_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; sodium_mg: number | null;
  serving_amount?: number | null; serving_description?: string | null;
  source: "AFCD" | "Open Food Facts"; source_id: string; source_version: string;
};
type RecordValue = Record<string, unknown>;
export function record(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}
function known(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
export function openFoodFactsCandidate(value: unknown, scannedBarcode?: string): FoodCandidate {
  const product = record(value);
  const nutrition = record(record(product.nutrition).aggregated_set);
  const nutrients = record(nutrition.nutrients);
  const legacy = record(product.nutriments);
  const basis = typeof nutrition.per === "string" ? nutrition.per : typeof product.nutrition_data_per === "string" ? product.nutrition_data_per : "";
  const unit = /^100\s*g$/i.test(basis) ? "g" : /^100\s*ml$/i.test(basis) ? "mL" : null;
  function nutrient(key: string, expectedUnit: string, legacyKey: string): number | null {
    if (!unit) return null;
    const item = record(nutrients[key]);
    if (Object.keys(nutrients).length) {
      if (item.unit !== expectedUnit || item.modifier && item.modifier !== "=") return null;
      return known(item.value);
    }
    return known(legacy[legacyKey]);
  }
  const kcal = nutrient("energy-kcal", "kcal", "energy-kcal_100g");
  const kj = nutrient("energy-kj", "kJ", "energy-kj_100g") ?? nutrient("energy", "kJ", "energy_100g");
  const sodium = nutrient("sodium", "g", "sodium_100g");
  const servingUnit = String(product.serving_quantity_unit ?? "").toLowerCase();
  const servingQuantity = Number(product.serving_quantity);
  const servingAmount = unit && servingUnit === unit.toLowerCase() && servingQuantity > 0 && Number.isFinite(servingQuantity) ? servingQuantity : null;
  return {
    name: typeof product.product_name === "string" ? product.product_name : "",
    brand: typeof product.brands === "string" ? product.brands : null,
    barcode: scannedBarcode || (typeof product.code === "string" ? product.code : null),
    basis_amount: unit ? 100 : null, basis_unit: unit,
    calories_kcal: kcal ?? (kj === null ? null : kj / 4.184),
    protein_g: nutrient("proteins", "g", "proteins_100g"), carbs_g: nutrient("carbohydrates", "g", "carbohydrates_100g"),
    fat_g: nutrient("fat", "g", "fat_100g"), sodium_mg: sodium === null ? null : sodium * 1000,
    serving_amount: servingAmount, serving_description: servingAmount && typeof product.serving_size === "string" ? product.serving_size : null,
    source: "Open Food Facts", source_id: typeof product.code === "string" ? product.code : scannedBarcode || "",
    source_version: String(product.last_modified_t || "unknown"),
  };
}
