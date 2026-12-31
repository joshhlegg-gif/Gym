import Link from "next/link";
import { redirect } from "next/navigation";
import { localDate } from "@/lib/date";
import { formatNutrient as display } from "@/lib/nutrition-format";
import { createClient } from "@/lib/supabase/server";
import { archiveSavedItem, deleteAlias, saveAlias, saveFood } from "../actions";
import RecipeEditor from "../recipe-editor";

const nutrientLabels = { calories_kcal: "kcal", protein_g: "g protein", carbs_g: "g carbs", fat_g: "g fat", sodium_mg: "mg sodium" } as const;
type Nutrients = { [K in keyof typeof nutrientLabels]?: number | null };
function NutritionValues({ values }: { values: Nutrients | null }) {
  return <p>{(Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).map(key => `${display(values?.[key])} ${nutrientLabels[key]}`).join(" · ")}</p>;
}
function NutrientInputs({ values, includeEnergy = true }: { values?: Nutrients; includeEnergy?: boolean }) {
  const keys = (Object.keys(nutrientLabels) as (keyof typeof nutrientLabels)[]).filter(key => includeEnergy || key !== "calories_kcal");
  return <>{keys.map(key => <label key={key}>{nutrientLabels[key]}<input name={key} type="number" min="0" step="any" defaultValue={values?.[key] ?? ""} /></label>)}</>;
}

export default async function SavedFoodsPage({ searchParams }: {
  searchParams: Promise<{ date?: string; q?: string; error?: string; editFood?: string; editRecipe?: string; editAlias?: string }>;
}) {
  const supabase = await createClient();
  const { data: identity } = await supabase.auth.getClaims();
  const ownerId = identity?.claims.sub;
  if (!ownerId) redirect("/login");
  const params = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : localDate();
  const [foodsResult, recipesResult, ingredientsResult, aliasesResult] = await Promise.all([
    supabase.from("nutrition_foods").select("*").eq("owner_id", ownerId).eq("archived", false).order("updated_at", { ascending: false }),
    supabase.from("nutrition_recipes").select("*").eq("owner_id", ownerId).eq("archived", false).order("updated_at", { ascending: false }),
    supabase.from("nutrition_recipe_ingredients").select("id,recipe_id,food_id,amount,unit").eq("owner_id", ownerId),
    supabase.from("nutrition_aliases").select("*").eq("owner_id", ownerId).order("normalized_alias"),
  ]);
  const allFoods = foodsResult.data || [];
  const allRecipes = recipesResult.data || [];
  const query = (params.q || "").toLowerCase();
  const foods = allFoods.filter(food => `${food.name} ${food.brand || ""}`.toLowerCase().includes(query));
  const recipes = allRecipes.filter(recipe => recipe.name.toLowerCase().includes(query));
  const editingFood = allFoods.find(food => food.id === params.editFood);
  const editingRecipe = allRecipes.find(recipe => recipe.id === params.editRecipe);
  const editingAlias = (aliasesResult.data || []).find(alias => alias.id === params.editAlias);
  const loadError = [foodsResult, recipesResult, ingredientsResult, aliasesResult].some(result => result.error);
  const recipeNutrition = await Promise.all(recipes.map(recipe => supabase.rpc("nutrition_recipe_portion", { p_recipe: recipe.id, p_amount: 1 })));

  return <main className="app-shell nutrition-page">
    <header className="topbar"><h1>My foods</h1><Link href={`/nutrition?date=${date}`}>Food diary</Link></header>
    {(params.error || loadError) && <p className="error" role="alert">{params.error || "Your saved foods could not be loaded. Please try again."}</p>}
    <section className="section"><h2>Saved foods and recipes</h2>
      <form key={params.q || ""} className="measurement-form"><input type="hidden" name="date" value={date} /><label>Search saved foods and recipes<input name="q" type="search" defaultValue={params.q || ""} /></label><button>Search</button></form>
      {foods.map(food => <details key={food.id}><summary>{food.name}{food.brand ? ` · ${food.brand}` : ""} · {display(food.calories_kcal)} kcal / {food.basis_amount} {food.basis_unit}</summary>
        <p>{food.food_state} · {food.source} · {food.source_version} · {food.serving_description}</p><Link href="/nutrition/sources">Source attribution and terms</Link><NutritionValues values={food} />
        <Link href={`/nutrition/foods?date=${date}&editFood=${food.id}#food-editor`}>Edit food</Link>
        <form action={archiveSavedItem}><input type="hidden" name="back" value="foods" /><input type="hidden" name="date" value={date} /><input type="hidden" name="kind" value="food" /><input type="hidden" name="id" value={food.id} /><button>Archive food</button></form>
      </details>)}
      {recipes.map((recipe, index) => <details key={recipe.id}><summary>{recipe.name} · recipe</summary>
        <p>Per serving · {recipe.batch_servings} servings per batch</p><NutritionValues values={recipeNutrition[index]?.data} />
        {recipeNutrition[index]?.error && <p className="error">Check this recipe’s ingredients before logging.</p>}
        <Link href={`/nutrition/foods?date=${date}&editRecipe=${recipe.id}#recipe-editor`}>Edit or make a modified copy</Link>
        <form action={archiveSavedItem}><input type="hidden" name="back" value="foods" /><input type="hidden" name="date" value={date} /><input type="hidden" name="kind" value="recipe" /><input type="hidden" name="id" value={recipe.id} /><button>Archive recipe</button></form>
      </details>)}
    </section>
    <section className="section"><details open={!!editingFood} id="food-editor"><summary>{editingFood ? "Edit food" : "Create custom food"}</summary>
      <form action={saveFood} className="measurement-form" key={editingFood?.id || "new"}><input type="hidden" name="back" value="foods" />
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
    <section className="section" id="aliases"><details open={!!editingAlias}><summary>Personal names and default portions</summary>
      {(aliasesResult.data || []).map(alias => <article className="nutrition-entry" key={alias.id}><strong>{alias.alias}</strong><p>{alias.default_amount == null ? "Ask for portion" : `${alias.default_amount} ${alias.default_unit}`}</p>
        <Link href={`/nutrition/foods?date=${date}&editAlias=${alias.id}#aliases`}>Correct alias/default</Link>
        <form action={deleteAlias}><input type="hidden" name="back" value="foods" /><input type="hidden" name="date" value={date} /><input type="hidden" name="id" value={alias.id} /><button>Remove alias</button></form>
      </article>)}
      <form action={saveAlias} className="measurement-form" key={editingAlias?.id || "new"}><input type="hidden" name="back" value="foods" />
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
    <nav className="bottom-nav"><Link href="/">Today</Link><Link href="/train">Train</Link><Link href="/nutrition">Food</Link><Link href="/history">Timeline</Link><Link href="/body">Body</Link><Link href="/setup">Setup</Link></nav>
  </main>;
}
