"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { addSet } from "../actions";
import { RestSelect, Stepper } from "./set-fields";

type PlannedSet = { id: string; set_type: string; weight_kg: number | null; reps: number | null; rest: number };

function LogButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button className="planned-log" disabled={pending} aria-label={label}>{pending ? "…" : "✓"}</button>;
}

// Last session's sets, ready to adjust. Nothing here is saved until its tick is tapped.
export function PlannedSets({ sets, workoutId, sessionExerciseId }: { sets: PlannedSet[]; workoutId: string; sessionExerciseId: string }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const remaining = sets.filter((set) => !skipped.includes(set.id));
  if (!remaining.length) return null;
  return (
    <div className="planned-sets">
      <p className="eyebrow">From last time · tap ✓ to log</p>
      {remaining.map((set) => (
        <form action={addSet} className="planned-row" key={set.id}>
          <input type="hidden" name="workout_id" value={workoutId} />
          <input type="hidden" name="session_exercise_id" value={sessionExerciseId} />
          <input type="hidden" name="source_set_id" value={set.id} />
          <div className="planned-options">
            <select name="set_type" aria-label="Set type" defaultValue={set.set_type}>
              <option>working</option><option>warmup</option><option>backoff</option><option>drop</option><option>rest_pause</option>
            </select>
            <RestSelect initial={set.rest} />
            <button type="button" className="planned-skip" aria-label={`Skip ${set.set_type} set`} onClick={() => setSkipped((ids) => [...ids, set.id])}>×</button>
          </div>
          <div className="planned-values">
            <Stepper name="weight_kg" label="kg" initial={set.weight_kg} />
            <Stepper name="reps" label="reps" initial={set.reps} />
          </div>
          <LogButton label={`Log ${set.set_type} set`} />
        </form>
      ))}
    </div>
  );
}
