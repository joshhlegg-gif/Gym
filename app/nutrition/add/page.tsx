import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { localDate } from "@/lib/date";
import { referenceFoods } from "@/lib/food-sources";
import { dayTotals, meals, portion, type Portionable } from "@/lib/nutrition-format";
import { createClient } from "@/lib/supabase/server";
import { logEstimate, logFood, lookupFoods, repeatEntry } from "../actions";
import BarcodeScan from "../barcode-scan";
import { CandidateFood } from "../candidate-food";
import PortionForm from "../portion-form";

type Entry = { id: string; meal: string; food_id: string | null; recipe_id: string | null; name: string; amount: number; unit: string; estimated: boolean; calories_kcal: number | null; protein_g: number | null };
const amountText = (amount: number, unit: string) => `${Number(amount).toLocaleString()} ${unit === "serving" && Number(amount) !== 1 ? "servings" : unit}`;
const nutritionText = (values: { calories_kcal: number | null; protein_g: number | null }) => `${values.calories_kcal == null ? "?" : Math.round(values.calories_kcal).toLocaleString()} kcal${values.protein_g == null ? "" : ` · ${Math.round(values.protein_g)} g protein`}`;

async function BrandedResults({ query, date, meal }: { query: string; date: string; meal: string }) {
  const { candidates, message } = await lookupFoods("search", query);
  return candidates.length
    ? candidates.map((candidate, index) => <CandidateFood key={`${candidate.source_id}:${index}`} candidate={candidate} date={date} meal={meal} />)
    : <p className="muted">{message.startsWith("Not in") ? "No branded products found. Try fewer words, or scan the barcode." : message}</p>;
}

export default async function AddFoodPage({ searchParams }: { searchParams: Promise<{ date?: string; meal?: string; q?: string; food?: string; added?: string; error?: string }> }) {
  const supabase = await createClient();
  const { data: identity } = await supabase.auth.getClaims();
  const ownerId = identity?.claims.sub;
  if (!ownerId) redirect("/login");
  const params = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : localDate();
  const meal = meals.find(item => item === params.meal) ?? "snack";
  const query = (params.q || "").trim();
  const [foodsResult, recipesResult, historyResult, dayResult, dailyResult, phaseResult] = await Promise.all([
    supabase.from("nutrition_foods").select("id,name,brand,basis_amount,basis_unit,serving_amount,calories_kcal,protein_g,source,source_id").eq("owner_id", ownerId).eq("archived", false).order("name"),
    supabase.from("nutrition_recipes").select("id,name").eq("owner_id", ownerId).eq("archived", false).order("name"),
    supabase.from("nutrition_entries").select("id,meal,food_id,recipe_id,name,amount,unit,estimated,calories_kcal,protein_g").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(300),
    supabase.from("nutrition_entries").select("calories_kcal,protein_g").eq("owner_id", ownerId).eq("date", date),
    supabase.from("daily_logs").select("calories_kcal,protein_g").eq("owner_id", ownerId).eq("date", date).maybeSingle(),
    supabase.from("phases").select("target_calories_kcal").eq("owner_id", ownerId).lte("start_date", date).or(`end_date.is.null,end_date.gte.${date}`).order("start_date", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const recipePortions = await Promise.all((recipesResult.data ?? []).map(recipe => supabase.rpc("nutrition_recipe_portion", { p_recipe: recipe.id, p_amount: 1 })));
  const loadError = [foodsResult, recipesResult, historyResult, dayResult].some(result => result.error);

  const items: Portionable[] = [
    ...(foodsResult.data ?? []).map(food => ({ kind: "food" as const, ...food })),
    ...(recipesResult.data ?? []).flatMap((recipe, index) => recipePortions[index].error ? [] : [{
      kind: "recipe" as const, id: recipe.id, name: recipe.name, brand: "Recipe", basis_amount: 1, basis_unit: "serving",
      calories_kcal: recipePortions[index].data?.calories_kcal ?? null, protein_g: recipePortions[index].data?.protein_g ?? null,
    }]),
  ];
  const byId = new Map(items.map(item => [item.id, item]));

  // Usual foods: the last portion of everything logged, with this meal's regulars first.
  const usual = new Map<string, { entry: Entry; here: number; total: number }>();
  for (const entry of (historyResult.data ?? []) as Entry[]) {
    const id = entry.food_id ?? entry.recipe_id;
    if (id && !byId.has(id)) continue;
    const key = id ?? entry.name.toLowerCase();
    const seen = usual.get(key) ?? { entry, here: 0, total: 0 };
    seen.total++;
    if (entry.meal === meal) seen.here++;
    usual.set(key, seen);
  }
  const matches = (name: string, brand?: string | null) => query.toLowerCase().split(/\s+/).every(word => `${name} ${brand || ""}`.toLowerCase().includes(word));
  const usualItems = [...usual.values()].sort((a, b) => b.here - a.here || b.total - a.total)
    .filter(({ entry }) => !query || matches(entry.name, byId.get(entry.food_id ?? entry.recipe_id ?? "")?.brand));
  const otherItems = items.filter(item => !usual.has(item.id) && (!query || matches(item.name, item.brand)));
  const selected = params.food ? byId.get(params.food) : undefined;
  const savedReferences = new Set((foodsResult.data ?? []).filter(food => food.source === "AFCD").map(food => food.source_id));
  const references = query ? referenceFoods(query).filter(food => !savedReferences.has(food.source_id)).slice(0, 10) : [];
  const defaultPortion = (item: Portionable) => {
    const last = usual.get(item.id)?.entry;
    if (last) return { amount: Number(last.amount), unit: last.unit };
    return item.serving_amount ? { amount: 1, unit: "serving" } : { amount: Number(item.basis_amount), unit: item.basis_unit };
  };

  const totals = dayTotals(dayResult.data ?? [], dailyResult.data);
  const target = phaseResult.data?.target_calories_kcal;
  const left = target == null ? null : Math.round(target - totals.calories);

  function itemRow(item: Portionable) {
    const { amount, unit } = defaultPortion(item);
    return <article className="food-row" key={item.id}>
      <details><summary>{item.name}{item.brand ? ` · ${item.brand}` : ""}<small>{amountText(amount, unit)} · {nutritionText(portion(item, amount, unit))}</small></summary>
        <PortionForm item={item} date={date} meal={meal} amount={amount} unit={unit} requestId={crypto.randomUUID()} />
      </details>
      <form action={logFood}>
        <input type="hidden" name="back" value="add" /><input type="hidden" name="date" value={date} /><input type="hidden" name="meal" value={meal} />
        <input type="hidden" name={item.kind === "recipe" ? "recipe_id" : "food_id"} value={item.id} /><input type="hidden" name="name" value={item.name} />
        <input type="hidden" name="amount" value={amount} /><input type="hidden" name="unit" value={unit} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
        {usual.get(item.id)?.entry.estimated && <input type="hidden" name="estimated" value="on" />}
        <button className="food-add" aria-label={`Add ${item.name}, ${amountText(amount, unit)}`}>+</button>
      </form>
    </article>;
  }
  function estimateRow(entry: Entry) {
    return <article className="food-row" key={entry.id}>
      <p>{entry.name}<small>{amountText(entry.amount, entry.unit)} · {nutritionText(entry)} · estimate</small></p>
      <form action={repeatEntry}>
        <input type="hidden" name="back" value="add" /><input type="hidden" name="entry_date" value={date} /><input type="hidden" name="meal" value={meal} />
        <input type="hidden" name="id" value={entry.id} /><input type="hidden" name="name" value={entry.name} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
        <button className="food-add" aria-label={`Add ${entry.name}`}>+</button>
      </form>
    </article>;
  }

  return <main className="app-shell nutrition-page">
    <header className="topbar"><h1>Add to {meal}</h1><Link href={`/nutrition?date=${date}`}>Done</Link></header>
    {params.added && <p className="notice" role="status">Added {params.added}.{left != null && (left >= 0 ? ` ${left.toLocaleString()} kcal left.` : ` ${Math.abs(left).toLocaleString()} kcal over.`)}</p>}
    {(params.error || loadError) && <p className="error" role="alert">{params.error || "Your foods could not be loaded. Please try again."}</p>}
    <nav className="food-meals" aria-label="Meal">{meals.map(item => <Link key={item} href={`/nutrition/add?date=${date}&meal=${item}`} aria-current={item === meal ? "page" : undefined}>{item}</Link>)}</nav>
    <section className="section">
      <form key={query} className="food-search" role="search"><input type="hidden" name="date" value={date} /><input type="hidden" name="meal" value={meal} />
        <input name="q" type="search" aria-label="Search foods" placeholder="Search foods" defaultValue={query} enterKeyHint="search" /><button className="primary">Search</button>
      </form>
      <BarcodeScan key={`${date}:${meal}:${params.added ?? ""}`} date={date} meal={meal} />
    </section>
    {selected && <section className="section"><h2>{selected.name}{selected.brand ? ` · ${selected.brand}` : ""}</h2>
      <PortionForm key={selected.id} item={selected} date={date} meal={meal} {...defaultPortion(selected)} requestId={crypto.randomUUID()} />
    </section>}
    {(!query || usualItems.length + otherItems.length > 0) && <section className="section food-list">
      <h2>{query ? "Your foods" : usualItems.length ? "Usual foods" : "Saved foods"}</h2>
      {usualItems.map(({ entry }) => { const item = byId.get(entry.food_id ?? entry.recipe_id ?? ""); return item ? itemRow(item) : estimateRow(entry); })}
      {!query && usualItems.length > 0 && otherItems.length > 0 && <h2>Other saved foods</h2>}
      {otherItems.map(itemRow)}
    </section>}
    {query && references.length > 0 && <section className="section food-list"><h2>Basic foods</h2>
      {references.map(food => <CandidateFood key={`${food.source_id}:${food.basis_unit}`} candidate={food} date={date} meal={meal} />)}
      <p className="muted">© Food Standards Australia New Zealand. AFCD Release 3. <Link href="/nutrition/sources">Source terms</Link></p>
    </section>}
    {query.length >= 2 && <section className="section food-list"><h2>Branded products</h2>
      <Suspense key={query} fallback={<p role="status">Searching branded products…</p>}><BrandedResults query={query} date={date} meal={meal} /></Suspense>
      <p className="muted">Product data from <a href="https://world.openfoodfacts.org">Open Food Facts</a> under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. Check it against your label.</p>
    </section>}
    <section className="section"><details><summary>Quick add calories</summary><form action={logEstimate} className="measurement-form">
      <input type="hidden" name="back" value="add" /><input type="hidden" name="date" value={date} /><input type="hidden" name="meal" value={meal} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
      <label>What was it?<input name="name" required placeholder="Pad thai" /></label>
      <div className="measurement-grid"><label>Calories<input name="calories_kcal" type="number" inputMode="decimal" min="0" step="any" required /></label><label>Protein (g)<input name="protein_g" type="number" inputMode="decimal" min="0" step="any" /></label></div>
      <button className="primary">Add to {meal}</button>
    </form></details></section>
  </main>;
}
