export function formatNutrient(value: number | null | undefined): string {
  return value == null ? "Unknown" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 });
}
