import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { abandonWorkout, addSessionExercise, completeWorkout, moveSessionExercise, removeSessionExercise, saveNextGoal, saveSessionExerciseNotes, saveWorkoutNotes } from "../actions";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow-condensed/latin-600.css";
import { ConfirmForm } from "./confirm-form";
import { ExerciseLog, type LogSet } from "./exercise-log";
import { PullToRefresh } from "./pull-to-refresh";
import { RestAlerts } from "./rest-alerts";
import { RestTimer } from "./rest-timer";
import { WorkoutError } from "./workout-error";

// Logging a set keeps running until its rest alert is sent.
export const maxDuration = 300;

type WorkoutSet = {
  id: string;
  set_number: number;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  rir: number | null;
  source_set_id?: string | null;
  rest_seconds: number | null;
  completed_at?: string | null;
};

function formatSet(set: WorkoutSet) {
  return `${set.weight_kg ?? "—"} kg × ${set.reps ?? "—"}${set.rir != null ? ` · RIR ${set.rir}` : ""}`;
}

function relationName(value: { name: string } | { name: string }[] | null | undefined) {
  return Array.isArray(value) ? value[0]?.name : value?.name;
}

function formatRepRange(repMin: number | null, repMax: number | null) {
  if (repMin != null && repMax != null) return repMin === repMax ? `${repMin} reps` : `${repMin}–${repMax} reps`;
  if (repMin != null) return `${repMin}+ reps`;
  if (repMax != null) return `Up to ${repMax} reps`;
  return null;
}

function previousMatch(currentSet: WorkoutSet, currentSets: WorkoutSet[], previousSets: WorkoutSet[]) {
  const ordinal = currentSets
    .filter((set) => set.set_type === currentSet.set_type && set.set_number <= currentSet.set_number)
    .length;
  return previousSets.filter((set) => set.set_type === currentSet.set_type)[ordinal - 1];
}

// Last session's sets that have not been logged today. Sets typed in by hand use up the next one of the same type.
function setsStillToLog(currentSets: WorkoutSet[], previousSets: WorkoutSet[]) {
  const logged = new Set(currentSets.map((set) => set.source_set_id));
  const remaining = previousSets.filter((set) => !logged.has(set.id));
  for (const set of currentSets.filter((item) => !item.source_set_id)) {
    const match = remaining.findIndex((item) => item.set_type === set.set_type);
    if (match >= 0) remaining.splice(match, 1);
  }
  return remaining;
}

// The rest still to run after the newest logged set.
function restRunning(sets: WorkoutSet[]) {
  const latest = sets.filter((set) => set.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))[0];
  if (!latest || latest.rest_seconds == null) return { setId: latest?.id, key: "", seconds: null };
  return { setId: latest.id, key: latest.id, seconds: Math.max(0, latest.rest_seconds - (Date.now() - new Date(latest.completed_at!).getTime()) / 1000) };
}

// Rest after a set: what was used last time, or 30 seconds between warmups, or the exercise's usual rest.
function restAfter(set: WorkoutSet, sets: WorkoutSet[], usual: number) {
  if (set.rest_seconds != null) return set.rest_seconds;
  const next = sets[sets.indexOf(set) + 1];
  return set.set_type === "warmup" && next?.set_type === "warmup" ? Math.min(30, usual) : usual;
}

export default async function WorkoutPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const ownerId = auth?.claims.sub;
  if (!ownerId) redirect("/login");

  const { data: workout } = await supabase
    .from("workout_sessions")
    .select(
      "id,template_id,started_at,notes,workout_templates(name),session_exercises(id,position,exercise_id,notes,goal,exercises(name),workout_sets(id,set_number,set_type,weight_kg,reps,rir,source_set_id,rest_seconds,completed_at))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!workout) notFound();

  const exerciseIds = (workout.session_exercises ?? []).map((exercise) => exercise.exercise_id);
  const [{ data: plans }, { data: completedSessions }, { data: availableExercises }] = await Promise.all([
    workout.template_id
      ? supabase
          .from("template_exercises")
          .select("exercise_id,rep_min,rep_max,default_rest_seconds,next_goal")
          .eq("template_id", workout.template_id)
      : Promise.resolve({ data: [] }),
    workout.template_id && exerciseIds.length
      ? supabase
          .from("workout_sessions")
          .select("id,started_at")
          .eq("owner_id", ownerId)
          .eq("status", "completed")
          .eq("template_id", workout.template_id)
          .neq("id", id)
          .lt("started_at", workout.started_at)
          .order("started_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("exercises")
      .select("id,name")
      .eq("owner_id", ownerId)
      .eq("archived", false)
      .order("name"),
  ]);

  const previousSessionIds = completedSessions?.map((session) => session.id) ?? [];
  const { data: previousExercises } = previousSessionIds.length && exerciseIds.length
    ? await supabase
        .from("session_exercises")
        .select("session_id,exercise_id,workout_sets(id,set_number,set_type,weight_kg,reps,rir,rest_seconds)")
        .eq("owner_id", ownerId)
        .in("session_id", previousSessionIds)
        .in("exercise_id", exerciseIds)
    : { data: [] };

  const latestRest = restRunning((workout.session_exercises ?? []).flatMap((exercise) => exercise.workout_sets ?? []));
  const planByExercise = new Map(plans?.map((plan) => [plan.exercise_id, plan]));
  const historyByExercise = new Map<string, { date: string; sets: WorkoutSet[] }[]>();

  for (const exercise of workout.session_exercises ?? []) {
    const history = (completedSessions ?? []).flatMap((session) => {
      const previousExercise = previousExercises?.find(
        (item) => item.session_id === session.id && item.exercise_id === exercise.exercise_id,
      );
      if (!previousExercise?.workout_sets?.length) return [];
      return [{
        date: session.started_at,
        sets: [...(previousExercise.workout_sets ?? [])].sort((a, b) => a.set_number - b.set_number),
      }];
    }).slice(0, 5);

    historyByExercise.set(exercise.id, history);
  }

  const shortDate = (date: string) => new Date(date).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Melbourne" });
  const exercises = [...(workout.session_exercises ?? [])].sort((a, b) => a.position - b.position).map((exercise) => {
    const plan = planByExercise.get(exercise.exercise_id);
    const history = historyByExercise.get(exercise.id) ?? [];
    const lastSets = history[0]?.sets ?? [];
    const currentSets = [...(exercise.workout_sets ?? [])].sort((a, b) => a.set_number - b.set_number);
    const usualRest = plan?.default_rest_seconds ?? 120;
    const values = (set: WorkoutSet | undefined) => set ? `${set.weight_kg ?? "–"} × ${set.reps ?? "–"}` : null;
    const done: LogSet[] = currentSets.map((set) => ({
      ...set,
      rest: set.rest_seconds ?? usualRest,
      last: values(lastSets.find((item) => item.id === set.source_set_id) ?? previousMatch(set, currentSets, lastSets)),
    }));
    const planned: LogSet[] = setsStillToLog(currentSets, lastSets).map((set) => ({ ...set, rest: restAfter(set, lastSets, usualRest), last: values(set) }));
    return { ...exercise, plan, history, usualRest, done, planned };
  });

  // Open the exercise being worked on, or the next unfinished one after it.
  const unfinished = (exercise: (typeof exercises)[number]) => exercise.planned.length > 0 || exercise.done.length === 0;
  const latestIndex = exercises.findIndex((exercise) => exercise.done.some((set) => set.id === latestRest.setId));
  const currentId = exercises.slice(Math.max(0, latestIndex)).find(unfinished)?.id;
  // An earlier one that was passed over only opens on loading, because opening it later would push the page down.
  const startId = currentId ?? exercises.find(unfinished)?.id;
  const setsDone = exercises.reduce((total, exercise) => total + exercise.done.length, 0);
  const setsLeft = exercises.reduce((total, exercise) => total + exercise.planned.length, 0);
  const lastSession = completedSessions?.[0];

  return (
    <main className="logbook">
      <PullToRefresh />
      <header className="log-top">
        <Link href="/train" aria-label="Exit workout"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></Link>
        <div><h1>{relationName(workout.workout_templates) ?? "Workout"}</h1><p>{setsDone} of {setsDone + setsLeft} sets{lastSession && ` · last ${shortDate(lastSession.started_at)}`}</p></div>
        <ConfirmForm action={completeWorkout} question={setsLeft ? `Finish workout? ${setsLeft} set${setsLeft === 1 ? " isn't" : "s aren't"} logged.` : "Finish workout?"}>
          <input type="hidden" name="workout_id" value={id} />
          <button type="submit">Finish</button>
        </ConfirmForm>
      </header>
      <RestTimer workoutId={id} startSeconds={latestRest.seconds} startKey={latestRest.key} />
      {error && <WorkoutError message={error} />}

      {exercises.map((exercise, index) => {
        const { plan, history } = exercise;
        return (
          <ExerciseLog
            key={exercise.id}
            workoutId={id}
            exerciseId={exercise.id}
            name={relationName(exercise.exercises) ?? "Exercise"}
            goal={exercise.goal}
            target={formatRepRange(plan?.rep_min ?? null, plan?.rep_max ?? null)}
            done={exercise.done}
            planned={exercise.planned}
            usualRest={exercise.usualRest}
            current={exercise.id === currentId}
            startOpen={exercise.id === startId}
          >
            {history.length === 0 && <p>No previous sets in this workout yet.</p>}
            {history.map((entry) => <p key={entry.date}><strong>{shortDate(entry.date)}</strong> {entry.sets.map(formatSet).join(", ")}</p>)}
            <form action={saveSessionExerciseNotes}>
              <input type="hidden" name="workout_id" value={id} /><input type="hidden" name="session_exercise_id" value={exercise.id} />
              <label>Notes<input name="notes" defaultValue={exercise.notes ?? ""} /></label><button type="submit">Save</button>
            </form>
            {plan && <form action={saveNextGoal}>
              <input type="hidden" name="workout_id" value={id} /><input type="hidden" name="session_exercise_id" value={exercise.id} />
              <label>Goal for next time<input name="next_goal" key={plan.next_goal ?? ""} defaultValue={plan.next_goal ?? ""} placeholder="95 kg × 8–10" /></label><button type="submit">Save</button>
            </form>}
            <div className="log-menu-actions">
              {(["up", "down"] as const).map((direction) => <form action={moveSessionExercise} key={direction}>
                <input type="hidden" name="workout_id" value={id} /><input type="hidden" name="session_exercise_id" value={exercise.id} /><input type="hidden" name="direction" value={direction} />
                <button type="submit" disabled={direction === "up" ? index === 0 : index === exercises.length - 1}>Move {direction}</button>
              </form>)}
              {exercise.done.length === 0 && <form action={removeSessionExercise}>
                <input type="hidden" name="workout_id" value={id} /><input type="hidden" name="session_exercise_id" value={exercise.id} />
                <button type="submit">Skip exercise</button>
              </form>}
            </div>
          </ExerciseLog>
        );
      })}

      <section className="log-extras">
        <details>
          <summary>+ Add exercise</summary>
          <form action={addSessionExercise}>
            <input type="hidden" name="workout_id" value={id} />
            <label>Exercise
              <select name="exercise_id" required defaultValue="">
                <option value="" disabled>Select exercise</option>
                {(availableExercises ?? []).map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
              </select>
            </label>
            <button type="submit">Add</button>
          </form>
        </details>
        <details>
          <summary>Workout notes</summary>
          <form action={saveWorkoutNotes}>
            <input type="hidden" name="workout_id" value={id} />
            <label>Notes<textarea name="notes" rows={2} defaultValue={workout.notes ?? ""} /></label>
            <button type="submit">Save</button>
          </form>
        </details>
        <RestAlerts />
        <ConfirmForm action={abandonWorkout} question="Abandon this workout? It won't count as a finished session.">
          <input type="hidden" name="workout_id" value={id} />
          <button type="submit" className="log-abandon">Abandon workout</button>
        </ConfirmForm>
      </section>
    </main>
  );
}
