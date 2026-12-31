"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function owner() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) redirect("/login");
  return { supabase, ownerId: data.claims.sub };
}
function text(form: FormData, key: string) { return String(form.get(key) ?? "").trim(); }
function optionalNumber(form: FormData, key: string) {
  const value = text(form, key);
  if (!value) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`Enter a nonnegative ${key}`);
  return number;
}
function finish(form: FormData, date: string, error?: string, added?: string) {
  revalidatePath("/");
  revalidatePath("/nutrition", "layout");
  revalidatePath("/history");
  revalidatePath("/history/day/[date]", "page");
  const back = text(form,"back");
  const params = new URLSearchParams({ date });
  if (back === "add") params.set("meal", text(form,"meal"));
  if (error) params.set("error", error);
  else if (added && back === "add") params.set("added", added);
  redirect(`${back === "add" ? "/nutrition/add" : back === "foods" ? "/nutrition/foods" : "/nutrition"}?${params}`);
}
export async function saveFood(form: FormData) {
  const { supabase, ownerId } = await owner();
  const date = text(form,"date");
  let errorMessage: string | undefined;
  try {
    const energy = optionalNumber(form,"energy");
    const values = {
      ...(text(form,"id") ? {} : {
        source: ["AFCD","Open Food Facts"].includes(text(form,"source")) ? text(form,"source") : "custom",
        source_id: text(form,"source_id") || null, source_version: text(form,"source_version") || null,
      }),
      name: text(form,"name"), brand: text(form,"brand") || null,
      food_state: text(form,"food_state") || null, barcode: text(form,"barcode") || null,
      basis_amount: optionalNumber(form,"basis_amount"), basis_unit: text(form,"basis_unit"),
      serving_amount: optionalNumber(form,"serving_amount"), serving_description: text(form,"serving_description") || null,
      calories_kcal: energy === null ? null : text(form,"energy_unit") === "kJ" ? energy / 4.184 : energy,
      protein_g: optionalNumber(form,"protein_g"), carbs_g: optionalNumber(form,"carbs_g"),
      fat_g: optionalNumber(form,"fat_g"), sodium_mg: optionalNumber(form,"sodium_mg"), updated_at: new Date().toISOString(),
    };
    const id = text(form,"id");
    const { data: saved, error } = id
      ? await supabase.from("nutrition_foods").update(values).eq("owner_id",ownerId).eq("id",id).select("id").maybeSingle()
      : await supabase.from("nutrition_foods").insert({ ...values, owner_id: ownerId }).select("id").maybeSingle();
    if (error) errorMessage = error.code === "23505" ? "That barcode is already on one of your saved foods. Search for it by name." : error.message;
    else if (form.has("log_amount") && saved) {
      const { error: logError } = await supabase.rpc("nutrition_log_items", { p_items: [{
        food_id: saved.id, date, meal: text(form,"meal"), amount: Number(text(form,"log_amount")),
        unit: text(form,"log_unit") === "serving" ? "serving" : values.basis_unit, request_id: text(form,"request_id"), estimated: false,
      }] });
      if (logError) errorMessage = `Food saved, but not added to your diary: ${logError.message}`;
    }
  } catch (error) { errorMessage = error instanceof Error ? error.message : "Could not save food"; }
  finish(form,date,errorMessage,text(form,"name"));
}
export async function logFood(form: FormData) {
  const { supabase } = await owner();
  const date = text(form,"date");
  const { error } = await supabase.rpc("nutrition_log_items", { p_items: [{
    food_id: text(form,"food_id") || null, recipe_id: text(form,"recipe_id") || null, date, meal: text(form,"meal"), amount: Number(text(form,"amount")),
    unit: text(form,"unit"), request_id: text(form,"request_id"), estimated: form.get("estimated") === "on",
  }] });
  finish(form,date,error?.message,text(form,"name"));
}
export async function deleteEntry(form: FormData) {
  const { supabase, ownerId } = await owner();
  const { error } = await supabase.from("nutrition_entries").delete().eq("owner_id",ownerId).eq("id",text(form,"id"));
  finish(form,text(form,"date"),error?.message);
}
export async function convertDay(form: FormData) {
  const { supabase } = await owner();
  const { error } = await supabase.rpc("nutrition_convert_day", { p_date: text(form,"date") });
  finish(form,text(form,"date"),error?.message);
}

export async function saveRecipe(form: FormData) {
  const { supabase } = await owner();
  const date = text(form,"date");
  let errorMessage: string | undefined;
  try {
    const ingredients = JSON.parse(text(form,"ingredients"));
    if (!Array.isArray(ingredients) || ingredients.length > 100) throw new Error("Choose up to 100 ingredients");
    const { error } = await supabase.rpc("nutrition_save_recipe", {
      p_id: text(form,"intent") === "copy" ? null : text(form,"id") || null,
      p_name: text(form,"name"), p_servings: Number(text(form,"batch_servings")), p_ingredients: ingredients,
    });
    errorMessage = error?.message;
  } catch (error) { errorMessage = error instanceof Error ? error.message : "Could not save recipe"; }
  finish(form,date,errorMessage);
}
export async function editEntry(form: FormData) {
  const { supabase } = await owner();
  const { error } = await supabase.rpc("nutrition_edit_entry", {
    p_id: text(form,"id"), p_date: text(form,"entry_date"), p_meal: text(form,"meal"), p_amount: Number(text(form,"amount")),
  });
  finish(form,text(form,"entry_date"),error?.message);
}
export async function repeatEntry(form: FormData) {
  const { supabase } = await owner();
  const { error } = await supabase.rpc("nutrition_repeat_entry", {
    p_id: text(form,"id"), p_date: text(form,"entry_date"), p_meal: text(form,"meal"), p_request_id: text(form,"request_id"),
  });
  finish(form,text(form,"entry_date"),error?.message,text(form,"name"));
}
export async function saveAlias(form: FormData) {
  const { supabase, ownerId } = await owner();
  let errorMessage: string | undefined;
  try {
    const [kind,id] = text(form,"target").split(":");
    const values = { owner_id: ownerId, alias: text(form,"alias"), food_id: kind === "food" ? id : null,
      recipe_id: kind === "recipe" ? id : null, default_amount: optionalNumber(form,"default_amount"),
      default_unit: text(form,"default_unit") || null };
    if (values.default_amount === null) values.default_unit = null;
    const aliasId = text(form,"id");
    const { error } = aliasId
      ? await supabase.from("nutrition_aliases").update(values).eq("owner_id",ownerId).eq("id",aliasId)
      : await supabase.from("nutrition_aliases").insert(values);
    errorMessage = error?.message;
  } catch (error) { errorMessage = error instanceof Error ? error.message : "Could not save alias"; }
  finish(form,text(form,"date"),errorMessage);
}
export async function deleteAlias(form: FormData) {
  const { supabase, ownerId } = await owner();
  const { error } = await supabase.from("nutrition_aliases").delete().eq("owner_id",ownerId).eq("id",text(form,"id"));
  finish(form,text(form,"date"),error?.message);
}
export async function logEstimate(form: FormData) {
  const { supabase } = await owner();
  let errorMessage: string | undefined;
  try {
    const { error } = await supabase.rpc("nutrition_log_items", {p_items: [{
      name: text(form,"name"), date: text(form,"date"), meal: text(form,"meal"), amount: 1, unit: "serving", estimated: true,
      calories_kcal: optionalNumber(form,"calories_kcal"), protein_g: optionalNumber(form,"protein_g"),
      carbs_g: optionalNumber(form,"carbs_g"), fat_g: optionalNumber(form,"fat_g"), sodium_mg: optionalNumber(form,"sodium_mg"),
      request_id: text(form,"request_id"),
    }]});
    errorMessage = error?.message;
  } catch (error) { errorMessage = error instanceof Error ? error.message : "Could not save estimate"; }
  finish(form,text(form,"date"),errorMessage,text(form,"name"));
}

export async function lookupFoods(kind: "product" | "search", rawValue: string) {
  const { supabase, ownerId } = await owner();
  const value = rawValue.trim();
  const empty: import("@/lib/food-sources").FoodCandidate[] = [];
  if (kind !== "product" && kind !== "search") return { candidates: empty, message: "Choose a lookup type." };
  if (kind === "product") {
    if (!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(value)) return { candidates: empty, message: "Enter an 8, 12, 13 or 14 digit barcode." };
    const { data, error } = await supabase.from("nutrition_foods").select("id").eq("owner_id",ownerId).eq("barcode",value).eq("archived",false).maybeSingle();
    if (error) return { candidates: empty, message: "Saved-food lookup failed. Please try again." };
    if (data) return { candidates: empty, savedId: data.id, message: "Found it in your saved foods." };
  } else if (value.length < 2 || value.length > 100) return { candidates: empty, message: "Use 2–100 search characters." };
  const { data: allowed, error } = await supabase.rpc("nutrition_lookup_allowed",{ p_kind: kind });
  if (error || !allowed) return { candidates: empty, message: "Please wait a few seconds before another product lookup. Saved foods and manual entry remain available." };
  try {
    const { lookupOpenFoodFacts } = await import("@/lib/food-sources");
    const candidates = await lookupOpenFoodFacts(kind,value);
    return { candidates, notFound: !candidates.length, message: candidates.length ? "" : "Not in the product database. Add it once from the label and it will scan next time." };
  } catch {
    return { candidates: empty, message: "Open Food Facts is unavailable. Use saved foods or create a custom food." };
  }
}

export async function correctEstimate(form: FormData) {
  const { supabase } = await owner();
  let errorMessage: string | undefined;
  try {
    const { error } = await supabase.rpc("nutrition_correct_estimate", { p_id: text(form,"id"), p_values: {
      name: text(form,"name"), calories_kcal: optionalNumber(form,"calories_kcal"), protein_g: optionalNumber(form,"protein_g"),
      carbs_g: optionalNumber(form,"carbs_g"), fat_g: optionalNumber(form,"fat_g"), sodium_mg: optionalNumber(form,"sodium_mg"),
    }});
    errorMessage = error?.message;
  } catch (error) { errorMessage = error instanceof Error ? error.message : "Could not correct estimate"; }
  finish(form,text(form,"date"),errorMessage);
}
export async function saveTrackingStatus(form: FormData) {
  const { supabase, ownerId } = await owner();
  const status = text(form,"tracking_status");
  if (!["tracked","partial","untracked"].includes(status)) finish(form,text(form,"date"),"Choose a tracking status");
  const { error } = await supabase.from("daily_logs").upsert({ owner_id: ownerId, date: text(form,"date"), tracking_status: status }, { onConflict: "owner_id,date" });
  finish(form,text(form,"date"),error?.message);
}
export async function archiveSavedItem(form: FormData) {
  const { supabase, ownerId } = await owner();
  const table = text(form,"kind") === "recipe" ? "nutrition_recipes" : "nutrition_foods";
  const { error } = await supabase.from(table).update({archived:true}).eq("id",text(form,"id")).eq("owner_id",ownerId);
  finish(form,text(form,"date"),error?.message);
}
