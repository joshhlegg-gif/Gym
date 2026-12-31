import "server-only";
import reference from "@/data/nutrition/afcd-release-3.json";

import { record, openFoodFactsCandidate, type FoodCandidate } from "./nutrition-products";
export type { FoodCandidate } from "./nutrition-products";
export function referenceFoods(query: string): FoodCandidate[] {
  const words = query.toLowerCase().trim().split(/\s+/);
  if (!query.trim()) return [];
  return reference.foods.filter(food => words.every(word => food.name.toLowerCase().includes(word)))
    .sort((left, right) => {
      const leftStarts = left.name.toLowerCase().startsWith(query.toLowerCase().trim());
      const rightStarts = right.name.toLowerCase().startsWith(query.toLowerCase().trim());
      return Number(rightStarts) - Number(leftStarts) || left.name.localeCompare(right.name) || left.basis_unit.localeCompare(right.basis_unit);
    }).slice(0, 25).map(food => ({
    ...food, brand: null, barcode: null, basis_unit: food.basis_unit as "g" | "mL",
    calories_kcal: food.energy_kj === null ? null : food.energy_kj / 4.184,
    source: "AFCD", source_id: food.source_id, source_version: reference.version,
  }));
}

export async function lookupOpenFoodFacts(kind: "product" | "search", value: string): Promise<FoodCandidate[]> {
  const staging = process.env.OPEN_FOOD_FACTS_STAGING === "true";
  const host = staging ? "https://world.openfoodfacts.net" : "https://world.openfoodfacts.org";
  const fields = "code,product_name,brands,nutrition,nutriments,nutrition_data_per,serving_size,serving_quantity,serving_quantity_unit,countries_tags,last_modified_t";
  const url = kind === "product" ? new URL(`/api/v3.6/product/${encodeURIComponent(value)}`, host) : new URL("/cgi/search.pl", host);
  url.searchParams.set("fields", fields);
  if (kind === "search") {
    url.searchParams.set("search_terms", value);
    url.searchParams.set("search_simple", "1");
    url.searchParams.set("action", "process");
    url.searchParams.set("json", "1");
    url.searchParams.set("page_size", "20");
    url.searchParams.set("tagtype_0", "countries");
    url.searchParams.set("tag_contains_0", "contains");
    url.searchParams.set("tag_0", "australia");
  }
  const headers: Record<string,string> = { "User-Agent": "PersonalGymLogger/0.1 (https://github.com/joshhlegg-gif/Gym)" };
  if (staging) headers.Authorization = "Basic b2ZmOm9mZg==";
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error("Product lookup is unavailable. Try saved foods or manual entry.");
  const result = record(await response.json());
  if (kind === "product") return result.product ? [openFoodFactsCandidate(result.product, value)] : [];
  if (!Array.isArray(result.products)) return [];
  const words = value.toLowerCase().split(/\s+/);
  return result.products.map(product => openFoodFactsCandidate(product)).filter(product => words.every(word => `${product.name} ${product.brand || ""}`.toLowerCase().includes(word)));
}
