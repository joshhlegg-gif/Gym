import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { archiveSavedItem, correctEstimate, saveTrackingStatus, convertDay, deleteAlias, deleteEntry, editEntry, logEstimate, logFood, repeatEntry, saveAlias, saveFood } from "./actions";
import { formatNutrient as display } from "@/lib/nutrition-format";
import RecipeEditor from "./recipe-editor";
import FoodLookup, { FoodReview } from "./lookup";
import { referenceFoods } from "@/lib/food-sources";

const nutrientLabels = { calories_kcal: "kcal", protein_g: "g protein", carbs_g: "g carbs", fat_g: "g fat", sodium_mg: "mg sodium" } as const;
const meals = ["breakfast", "lunch", "dinner", "snack"];
type Nutrients = { [K in keyof typeof nutrientLabels]?: number | null };
function NutritionValues({ values }: { values: Nutrients | null }) {
  return <p>{(Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).map(key => `${display(values?.[key])} ${nutrientLabels[key]}`).join(" · ")}</p>;
}
function MealSelect({ value = "breakfast" }: { value?: string }) {
  return <label>Meal<select name="meal" defaultValue={value}>{meals.map(meal => <option key={meal}>{meal}</option>)}</select></label>;
}
function NutrientInputs({ values, includeEnergy = true }: { values?: Nutrients; includeEnergy?: boolean }) {
  const keys = (Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).filter(key => includeEnergy || key !== "calories_kcal");
  return <>{keys.map(key => <label key={key}>{nutrientLabels[key]}<input name={key} type="number" min="0" step="any" defaultValue={values?.[key] ?? ""} /></label>)}</>;
}
function PortionForm({ date, foodId, recipeId, basisAmount = 1, basisUnit = "serving", servingAmount, disabled }: {
  date: string; foodId?: string; recipeId?: string; basisAmount?: number; basisUnit?: string; servingAmount?: number | null; disabled: boolean;
}) {
  return <form action={logFood} className="measurement-form">
    <input type="hidden" name="date" value={date} /><input type="hidden" name="food_id" value={foodId || ""} />
    <input type="hidden" name="recipe_id" value={recipeId || ""} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
    <label>Quantity<input name="amount" type="number" min="0.001" step="any" required defaultValue={basisAmount} /></label>
    <label>Unit<select name="unit" defaultValue={basisUnit}><option value={basisUnit}>{basisUnit}</option>{basisUnit !== "serving" && servingAmount ? <option value="serving">serving</option> : null}</select></label>
    <MealSelect /><label><input type="checkbox" name="estimated" /> Estimated</label><button className="primary" disabled={disabled}>Log {recipeId ? "recipe" : "food"}</button>
  </form>;
}

export default async function NutritionPage({ searchParams }: {
  searchParams: Promise<{ date?: string; q?: string; error?: string; editFood?: string; editRecipe?: string; editAlias?: string }>;
}) {
  const supabase = await createClient();
  const { data: identity } = await supabase.auth.getClaims();
  if (!identity?.claims.sub) redirect("/login");
  const ownerId = identity.claims.sub;
  const params = await searchParams;
  const { data: profile } = await supabase.from("profiles").select("time_zone").eq("id", ownerId).maybeSingle();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: profile?.time_zone || "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : today;
  const [foodsResult, entriesResult, dailyResult, phaseResult, recipesResult, ingredientsResult, aliasesResult] = await Promise.all([
    supabase.from("nutrition_foods").select("*").eq("owner_id", ownerId).eq("archived", false).order("updated_at", { ascending: false }),
    supabase.from("nutrition_entries").select("*").eq("owner_id", ownerId).eq("date", date).order("created_at"),
    supabase.from("daily_logs").select("*").eq("owner_id", ownerId).eq("date", date).maybeSingle(),
    supabase.from("phases").select("target_calories_kcal").eq("owner_id", ownerId).lte("start_date", date).or(`end_date.is.null,end_date.gte.${date}`).order("start_date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("nutrition_recipes").select("*").eq("owner_id", ownerId).eq("archived", false).order("updated_at", { ascending: false }),
    supabase.from("nutrition_recipe_ingredients").select("id,recipe_id,food_id,amount,unit").eq("owner_id", ownerId),
    supabase.from("nutrition_aliases").select("*").eq("owner_id", ownerId).order("normalized_alias"),
  ]);
  const allFoods = foodsResult.data || [];
  const query = (params.q || "").toLowerCase();
  const foods = allFoods.filter(food => `${food.name} ${food.brand || ""}`.toLowerCase().includes(query));
  const allRecipes = recipesResult.data || [];
  const recipes = allRecipes.filter(recipe => recipe.name.toLowerCase().includes(query));
  const editingFood = allFoods.find(food => food.id === params.editFood);
  const editingRecipe = allRecipes.find(recipe => recipe.id === params.editRecipe);
  const editingAlias = (aliasesResult.data || []).find(alias => alias.id === params.editAlias);
  const daily = dailyResult.data;
  const legacy = !!daily && !daily.nutrition_itemized && [daily.calories_kcal, daily.protein_g, daily.carbs_g, daily.fat_g, daily.sodium_mg].some(value => value != null);
  const loadError = [foodsResult, entriesResult, dailyResult, phaseResult, recipesResult, ingredientsResult, aliasesResult].some(result => result.error);
  const recipeNutrition = await Promise.all(recipes.map(recipe => supabase.rpc("nutrition_recipe_portion", { p_recipe: recipe.id, p_amount: 1 })));

  return <main className="app-shell nutrition-page">
    <header className="topbar"><h1>Nutrition</h1><Link href="/">Today</Link></header>
    {(params.error || loadError) && <p className="error" role="alert">{params.error || "Nutrition is unavailable. Check that the nutrition migration has been installed."}</p>}
    <form key={date} className="measurement-form"><label>Date<input type="date" name="date" defaultValue={date} required /></label><button>View date</button></form>
    <section className="section">
      <h2>{display(daily?.calories_kcal)} kcal</h2><p>Phase target {phaseResult.data?.target_calories_kcal ?? "—"} kcal</p>
      <NutritionValues values={daily} />
      <form key={`status-${date}`} action={saveTrackingStatus} className="measurement-form"><input type="hidden" name="date" value={date} />
        <label>Food tracking completeness<select name="tracking_status" defaultValue={daily?.tracking_status || "untracked"}><option value="untracked">Untracked</option><option value="partial">Partial</option><option value="tracked">Fully tracked</option></select></label><button>Save completeness</button>
      </form><Link href={`/history/day/${date}`}>Logging status and intent</Link>
      {legacy && <form action={convertDay}><input type="hidden" name="date" value={date} /><p>This date has manual or imported totals. Switching replaces its nutrition totals with diary totals. Save any figures you need before switching.</p><button>Replace existing totals with itemized diary</button></form>}
    </section>
    {meals.map(meal => <section className="section" key={meal}>
      <h2>{meal[0].toUpperCase() + meal.slice(1)}</h2>
      {(entriesResult.data || []).filter(entry => entry.meal === meal).map(entry => <article className="nutrition-entry" key={entry.id}>
        <strong>{entry.name}</strong><p>{entry.amount} {entry.unit}{entry.estimated ? " · estimated" : ""}</p><NutritionValues values={entry} />
        <details><summary>Correct or repeat</summary>
          <form action={editEntry} className="measurement-form"><input type="hidden" name="id" value={entry.id} />
            <label>Date<input name="entry_date" type="date" required defaultValue={date} /></label><MealSelect value={meal} />
            <label>Quantity ({entry.unit})<input name="amount" type="number" min="0.001" step="any" required defaultValue={entry.amount} /></label>
            <button>Save correction</button><p className="muted">Uses the nutrition recorded with this entry.</p>
          </form>
          <form action={repeatEntry} className="measurement-form"><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
            <label>Repeat on date<input name="entry_date" type="date" required defaultValue={date} /></label><MealSelect value={meal} /><button>Repeat this portion</button>
          </form>
          {!entry.food_id && !entry.recipe_id && <form action={correctEstimate} className="measurement-form">
            <input type="hidden" name="id" value={entry.id} /><input type="hidden" name="date" value={date} />
            <label>Estimate name<input name="name" required defaultValue={entry.name} /></label><p>Correct nutrition for this entire recorded portion.</p>
            <NutrientInputs values={entry} /><button>Correct estimated nutrition</button>
          </form>}
          <form action={deleteEntry}><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="date" value={date} /><button>Delete entry</button></form>
        </details>
        {Array.isArray(entry.source_snapshot?.ingredients) && <details><summary>Recorded ingredients</summary>{entry.source_snapshot.ingredients.map((ingredient: {name: string; amount: number; unit: string}, index: number) => <p key={index}>{ingredient.name} · {ingredient.amount} {ingredient.unit} in batch</p>)}</details>}
      </article>)}
    </section>)}
    <section className="section"><h2>Foods and recipes</h2>
      <form key={params.q || ""} className="measurement-form"><input type="hidden" name="date" value={date} /><label>Search saved foods and recipes<input name="q" type="search" defaultValue={params.q || ""} /></label><button>Search</button></form>
      {foods.map(food => <details key={food.id}><summary>{food.name}{food.brand ? ` · ${food.brand}` : ""} · {display(food.calories_kcal)} kcal / {food.basis_amount} {food.basis_unit}</summary>
        <p>{food.food_state} · {food.source} · {food.source_version} · {food.serving_description}</p><Link href="/nutrition/sources">Source attribution and terms</Link><NutritionValues values={food} />
        <PortionForm date={date} foodId={food.id} basisAmount={food.basis_amount} basisUnit={food.basis_unit} servingAmount={food.serving_amount} disabled={legacy} />
        <Link href={`/nutrition?date=${date}&editFood=${food.id}#food-editor`}>Edit food</Link>
        <form action={archiveSavedItem}><input type="hidden" name="date" value={date} /><input type="hidden" name="kind" value="food" /><input type="hidden" name="id" value={food.id} /><button>Archive food</button></form>
      </details>)}
      {recipes.map((recipe, index) => <details key={recipe.id}><summary>{recipe.name} · recipe</summary>
        <p>Per serving · {recipe.batch_servings} servings per batch</p><NutritionValues values={recipeNutrition[index]?.data} />
        {recipeNutrition[index]?.error && <p className="error">Check this recipe’s ingredients before logging.</p>}
        <PortionForm date={date} recipeId={recipe.id} disabled={legacy || !!recipeNutrition[index]?.error} />
        <Link href={`/nutrition?date=${date}&editRecipe=${recipe.id}#recipe-editor`}>Edit or make a modified copy</Link>
        <form action={archiveSavedItem}><input type="hidden" name="date" value={date} /><input type="hidden" name="kind" value="recipe" /><input type="hidden" name="id" value={recipe.id} /><button>Archive recipe</button></form>
      </details>)}
    </section>
    <FoodLookup date={date} query={params.q || ""} />
    {!!query.trim() && <section className="section"><h2>Australian reference foods</h2>
      {referenceFoods(query).map(food => <FoodReview key={food.source_id} candidate={food} date={date} />)}
      <p className="muted">© Food Standards Australia New Zealand. AFCD Release 3. <a href="/nutrition/sources">Source terms and limitations</a>.</p>
    </section>}
    <section className="section"><details open={!!editingFood} id="food-editor"><summary>{editingFood ? "Edit food" : "Create custom food"}</summary>
      <form action={saveFood} className="measurement-form" key={editingFood?.id || "new"}>
        <input type="hidden" name="id" value={editingFood?.id || ""} /><input type="hidden" name="date" value={date} />
        <label>Name<input name="name" required defaultValue={editingFood?.name || ""} /></label><label>Brand<input name="brand" defaultValue={editingFood?.brand || ""} /></label>
        <label>Raw / cooked state<input name="food_state" defaultValue={editingFood?.food_state || ""} /></label><label>Barcode<input name="barcode" inputMode="numeric" defaultValue={editingFood?.barcode || ""} /></label>
        <label>Label basis quantity<input name="basis_amount" type="number" min="0.001" step="any" required defaultValue={editingFood?.basis_amount || 100} /></label>
        <label>Label basis unit<select name="basis_unit" defaultValue={editingFood?.basis_unit || "g"}><option>g</option><option>mL</option><option value="serving">serving</option></select></label>
        <label>One serving contains (in basis units)<input name="serving_amount" type="number" min="0.001" step="any" defaultValue={editingFood?.serving_amount ?? ""} /></label>
        <label>Serving description<input name="serving_description" defaultValue={editingFood?.serving_description || ""} /></label>
        <p>Enter nutrients per label basis. Leave unknown values blank.</p><label>Energy<input name="energy" type="number" min="0" step="any" defaultValue={editingFood?.calories_kcal ?? ""} /></label>
        <label>Energy unit<select name="energy_unit"><option>kcal</option><option>kJ</option></select></label><NutrientInputs values={editingFood} includeEnergy={false} />
        <button className="primary">Save food</button>
      </form>
    </details></section>
    <section className="section" id="recipe-editor"><details open={!!editingRecipe}><summary>{editingRecipe ? "Edit recipe" : "Create recipe"}</summary>
      <RecipeEditor key={editingRecipe?.id || "new"} foods={allFoods} recipe={editingRecipe} ingredients={(ingredientsResult.data || []).filter(ingredient => ingredient.recipe_id === editingRecipe?.id)} date={date} />
    </details></section>
    <section className="section"><details><summary>Log a manual estimate</summary><form action={logEstimate} className="measurement-form">
      <input type="hidden" name="date" value={date} /><input type="hidden" name="request_id" value={crypto.randomUUID()} />
      <label>Food or restaurant meal<input name="name" required /></label><MealSelect /><p>Nutrition for the entire portion. Leave unknown values blank.</p>
      <NutrientInputs /><button className="primary" disabled={legacy}>Log estimated portion</button>
    </form></details></section>
    <section className="section" id="aliases"><details open={!!editingAlias}><summary>Personal names and default portions</summary>
      {(aliasesResult.data || []).map(alias => <article className="nutrition-entry" key={alias.id}><strong>{alias.alias}</strong><p>{alias.default_amount == null ? "Ask for portion" : `${alias.default_amount} ${alias.default_unit}`}</p>
        <Link href={`/nutrition?date=${date}&editAlias=${alias.id}#aliases`}>Correct alias/default</Link>
        <form action={deleteAlias}><input type="hidden" name="date" value={date} /><input type="hidden" name="id" value={alias.id} /><button>Remove alias</button></form>
      </article>)}
      <form action={saveAlias} className="measurement-form" key={editingAlias?.id || "new"}>
        <input type="hidden" name="date" value={date} /><input type="hidden" name="id" value={editingAlias?.id || ""} />
        <label>Personal name<input name="alias" required defaultValue={editingAlias?.alias || ""} placeholder="usual coffee" /></label>
        <label>Saved food or recipe<select name="target" required defaultValue={editingAlias ? `${editingAlias.food_id ? "food" : "recipe"}:${editingAlias.food_id || editingAlias.recipe_id}` : ""}>
          <option value="" disabled>Choose a saved item</option>{allFoods.map(food => <option key={food.id} value={`food:${food.id}`}>{food.name}</option>)}{allRecipes.map(recipe => <option key={recipe.id} value={`recipe:${recipe.id}`}>{recipe.name} (recipe)</option>)}
        </select></label>
        <label>Default quantity (optional)<input name="default_amount" type="number" step="any" min="0.001" defaultValue={editingAlias?.default_amount ?? ""} /></label>
        <label>Default unit<select name="default_unit" defaultValue={editingAlias?.default_unit || "serving"}><option>g</option><option>mL</option><option value="serving">serving</option></select></label>
        <button>Save confirmed alias/default</button>
      </form>
    </details></section>
    <nav className="bottom-nav"><Link href="/">Today</Link><Link href="/train">Train</Link><Link href="/history">Timeline</Link><Link href="/body">Body</Link><Link href="/setup">Setup</Link></nav>
  </main>;
}
