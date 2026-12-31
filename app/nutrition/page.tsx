import Link from "next/link";
import { redirect } from "next/navigation";
import { localDate } from "@/lib/date";
import { dayTotals, meals } from "@/lib/nutrition-format";
import { createClient } from "@/lib/supabase/server";
import { convertDay, correctEstimate, deleteEntry, editEntry, saveTrackingStatus } from "./actions";

const round = (value: number) => Math.round(value).toLocaleString();
const estimateFields = [["calories_kcal", "Calories"], ["protein_g", "Protein (g)"], ["carbs_g", "Carbs (g)"], ["fat_g", "Fat (g)"], ["sodium_mg", "Sodium (mg)"]] as const;

function shiftDate(date: string, days: number) {
  return new Date(new Date(`${date}T00:00:00.000Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
function Remaining({ label, unit, eaten, target, missing }: { label: string; unit: string; eaten: number; target: number | null | undefined; missing: number }) {
  const left = target == null ? null : target - eaten;
  return <div className="food-remaining">
    <p className="eyebrow">{label}</p>
    <p className="food-remaining-value">{round(left == null ? eaten : Math.abs(left))}<small> {unit} {left == null ? "eaten" : left < 0 ? "over" : "left"}</small></p>
    {target != null && <progress max={target} value={Math.min(eaten, target)} aria-label={`${round(eaten)} of ${round(target)} ${unit} eaten`} />}
    <p className="muted">{target == null ? "No target for this date" : `${round(eaten)} of ${round(target)} ${unit}`}</p>
    {missing > 0 && <p className="muted">{missing} item{missing === 1 ? " has" : "s have"} no {label.toLowerCase()} on file</p>}
  </div>;
}

export default async function NutritionPage({ searchParams }: { searchParams: Promise<{ date?: string; error?: string }> }) {
  const supabase = await createClient();
  const { data: identity } = await supabase.auth.getClaims();
  const ownerId = identity?.claims.sub;
  if (!ownerId) redirect("/login");
  const params = await searchParams;
  const today = localDate();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date || "") ? params.date! : today;
  const [entriesResult, dailyResult, phaseResult] = await Promise.all([
    supabase.from("nutrition_entries").select("*").eq("owner_id", ownerId).eq("date", date).order("created_at"),
    supabase.from("daily_logs").select("*").eq("owner_id", ownerId).eq("date", date).maybeSingle(),
    supabase.from("phases").select("target_calories_kcal,target_protein_g").eq("owner_id", ownerId).lte("start_date", date).or(`end_date.is.null,end_date.gte.${date}`).order("start_date", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const entries = entriesResult.data ?? [];
  const daily = dailyResult.data;
  const legacy = !!daily && !daily.nutrition_itemized && [daily.calories_kcal, daily.protein_g, daily.carbs_g, daily.fat_g, daily.sodium_mg].some(value => value != null);
  const totals = dayTotals(entries, daily);
  const loadError = [entriesResult, dailyResult, phaseResult].some(result => result.error);
  const finished = daily?.tracking_status === "tracked";
  const dateLabel = date === today ? "Today" : date === shiftDate(today, -1) ? "Yesterday" : new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00.000Z`));

  return <main className="app-shell nutrition-page">
    <header className="topbar"><h1>Food</h1><Link href={`/nutrition/foods?date=${date}`}>My foods</Link></header>
    {(params.error || loadError) && <p className="error" role="alert">{params.error || "Your food diary could not be loaded. Please try again."}</p>}
    <nav className="food-dates" aria-label="Day"><Link href={`/nutrition?date=${shiftDate(date, -1)}`} aria-label="Previous day">‹</Link>
      <strong>{dateLabel}</strong><Link href={`/nutrition?date=${shiftDate(date, 1)}`} aria-label="Next day">›</Link></nav>
    <section className="section food-summary">
      <Remaining label="Calories" unit="kcal" eaten={totals.calories} target={phaseResult.data?.target_calories_kcal} missing={totals.missingCalories} />
      <Remaining label="Protein" unit="g" eaten={totals.protein} target={phaseResult.data?.target_protein_g} missing={totals.missingProtein} />
    </section>
    {legacy && <section className="section"><p>This day has imported totals, so foods can&apos;t be added to it yet. Switching replaces those totals with what you log.</p>
      <form action={convertDay}><input type="hidden" name="date" value={date} /><button className="secondary-button">Switch this day to food logging</button></form></section>}
    {meals.map(meal => {
      const items = entries.filter(entry => entry.meal === meal);
      return <section className="section food-list" key={meal}>
        <header className="food-meal"><h2>{meal[0].toUpperCase() + meal.slice(1)}</h2>{items.length > 0 && <span className="muted">{round(items.reduce((total, entry) => total + Number(entry.calories_kcal ?? 0), 0))} kcal</span>}</header>
        {items.map(entry => <details className="food-entry" key={entry.id}>
          <summary><span>{entry.name}<small>{Number(entry.amount).toLocaleString()} {entry.unit}{entry.protein_g == null ? "" : ` · ${round(entry.protein_g)} g protein`}{entry.estimated ? " · estimate" : ""}</small></span><strong>{entry.calories_kcal == null ? "?" : round(entry.calories_kcal)}</strong></summary>
          <form action={editEntry} className="measurement-grid"><input type="hidden" name="id" value={entry.id} />
            <label>Amount ({entry.unit})<input name="amount" type="number" inputMode="decimal" min="0.001" step="any" required defaultValue={entry.amount} /></label>
            <label>Meal<select name="meal" defaultValue={meal}>{meals.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>Date<input name="entry_date" type="date" required defaultValue={date} /></label>
            <button className="secondary-button">Save change</button>
          </form>
          {!entry.food_id && !entry.recipe_id && <details><summary>Fix the estimate</summary><form action={correctEstimate} className="measurement-grid">
            <input type="hidden" name="id" value={entry.id} /><input type="hidden" name="date" value={date} />
            <label>Name<input name="name" required defaultValue={entry.name} /></label>
            {estimateFields.map(([key, label]) => <label key={key}>{label}<input name={key} type="number" inputMode="decimal" min="0" step="any" defaultValue={entry[key] ?? ""} /></label>)}
            <button className="secondary-button">Save estimate</button>
          </form></details>}
          {Array.isArray(entry.source_snapshot?.ingredients) && <details><summary>Ingredients</summary>{entry.source_snapshot.ingredients.map((ingredient: { name: string; amount: number; unit: string }, index: number) => <p key={index}>{ingredient.name} · {ingredient.amount} {ingredient.unit} in batch</p>)}</details>}
          <form action={deleteEntry}><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="date" value={date} /><button className="secondary-button">Delete</button></form>
        </details>)}
        {!legacy && <Link className="food-add-link" href={`/nutrition/add?date=${date}&meal=${meal}`}>+ Add food</Link>}
      </section>;
    })}
    <form action={saveTrackingStatus} className="food-finish"><input type="hidden" name="date" value={date} /><input type="hidden" name="tracking_status" value={finished ? "partial" : "tracked"} />
      {finished ? <><p className="notice">Day finished. Everything you ate is logged.</p><button className="quiet-button">Reopen day</button></> : <button className="primary">Finish day</button>}
    </form>
    <p><Link href={`/history/day/${date}`}>Day details</Link></p>
    <nav className="bottom-nav"><Link href="/">Today</Link><Link href="/train">Train</Link><Link href="/nutrition" aria-current="page">Food</Link><Link href="/history">Timeline</Link><Link href="/body">Body</Link><Link href="/setup">Setup</Link></nav>
  </main>;
}
