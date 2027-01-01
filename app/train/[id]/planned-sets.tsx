"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { addSet } from "../actions";

type PlannedSet = { id: string; set_type: string; weight_kg: number | null; reps: number | null };

function LogButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button className="planned-log" disabled={pending} aria-label={label}>{pending ? "…" : "✓"}</button>;
}

// Last session's sets, ready to adjust. Nothing here is saved until its tick is tapped.
export function PlannedSets({ sets, workoutId, sessionExerciseId, restSeconds }: { sets: PlannedSet[]; workoutId: string; sessionExerciseId: string; restSeconds: number }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const remaining = sets.filter((set) => !skipped.includes(set.id));
  if (!remaining.length) return null;
  return (
    <div className="planned-sets">
      <p className="eyebrow">From last time · tap ✓ to log</p>
      <div className="planned-row planned-head" aria-hidden="true"><span>Type</span><span>kg</span><span>Reps</span><span /><span /></div>
      {remaining.map((set) => (
        <form action={addSet} className="planned-row" key={set.id}>
          <input type="hidden" name="workout_id" value={workoutId} />
          <input type="hidden" name="session_exercise_id" value={sessionExerciseId} />
          <input type="hidden" name="source_set_id" value={set.id} />
          <input type="hidden" name="rest_seconds" value={restSeconds} />
          <select name="set_type" aria-label="Set type" defaultValue={set.set_type}>
            <option>working</option><option>warmup</option><option>backoff</option><option>drop</option><option>rest_pause</option>
          </select>
          <input name="weight_kg" type="number" step="any" min="0" inputMode="decimal" aria-label="Weight (kg)" defaultValue={set.weight_kg ?? ""} />
          <input name="reps" type="number" min="0" inputMode="numeric" aria-label="Reps" defaultValue={set.reps ?? ""} />
          <LogButton label={`Log ${set.set_type} set`} />
          <button type="button" className="planned-skip" aria-label={`Skip ${set.set_type} set`} onClick={() => setSkipped((ids) => [...ids, set.id])}>×</button>
        </form>
      ))}
    </div>
  );
}
