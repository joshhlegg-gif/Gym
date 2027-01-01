"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { addSet, deleteSet, updateActiveSet } from "../actions";
import { RestSelect, RirSelect, Stepper, TypeSelect } from "./set-fields";

export type LogSet = { id: string; set_type: string; weight_kg: number | null; reps: number | null; rir: number | null; rest: number; last: string | null };

const typeNames: Record<string, string> = { warmup: "Warmup", backoff: "Backoff", drop: "Drop", rest_pause: "Rest-pause" };
const shown = (value: number | null) => value == null ? "" : String(value);
const count = (sets: number) => `${sets} set${sets === 1 ? "" : "s"}`;

function Tick() {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

function LogButton({ label, next }: { label: string; next: boolean }) {
  const { pending } = useFormStatus();
  return <button className={`log-tick${next ? " is-next" : ""}`} disabled={pending} aria-label={`Log ${label}`}>{pending ? "…" : <Tick />}</button>;
}

function Ids({ workoutId, exerciseId }: { workoutId: string; exerciseId: string }) {
  return <><input type="hidden" name="workout_id" value={workoutId} /><input type="hidden" name="session_exercise_id" value={exerciseId} /></>;
}

type RowProps = { set: LogSet; label: string; open: boolean; workoutId: string; exerciseId: string };

// A set still to do. Nothing is saved until its tick is tapped.
function SetToDo({ set, label, open, workoutId, exerciseId, sourceId, next, onOpen, onSkip, onLogged }: RowProps & { sourceId?: string; next: boolean; onOpen: () => void; onSkip?: () => void; onLogged?: () => void }) {
  const [weight, setWeight] = useState(shown(set.weight_kg));
  const [reps, setReps] = useState(shown(set.reps));
  return (
    <form className={`log-row${open ? " is-open" : ""}`} action={async (formData) => { await addSet(formData); onLogged?.(); }}>
      <Ids workoutId={workoutId} exerciseId={exerciseId} />
      {sourceId && <input type="hidden" name="source_set_id" value={sourceId} />}
      <div className="log-line">
        <span className={`log-label${set.set_type === "warmup" ? " is-warmup" : ""}`}>{label}</span>
        <span className="log-last">{set.last && `last ${set.last}`}</span>
        <button type="button" className="log-number" aria-expanded={open} aria-label={`${label} weight ${weight || "not set"} kg, change`} onClick={onOpen}>{weight || "–"}</button>
        <button type="button" className="log-number" aria-expanded={open} aria-label={`${label} reps ${reps || "not set"}, change`} onClick={onOpen}>{reps || "–"}</button>
        <LogButton label={label} next={next} />
      </div>
      <div className="log-panel" hidden={!open}>
        <Stepper name="weight_kg" label="kg" value={weight} onChange={setWeight} />
        <Stepper name="reps" label="reps" value={reps} onChange={setReps} />
        <div className="log-options">
          <TypeSelect initial={set.set_type} />
          <RestSelect initial={set.rest} />
          {onSkip && <button type="button" className="log-text-button" onClick={onSkip}>Skip</button>}
        </div>
      </div>
    </form>
  );
}

// A logged set. Tapping it opens the same controls to correct or delete it.
function SetDone({ set, label, open, workoutId, exerciseId, onToggle }: RowProps & { onToggle: () => void }) {
  const [weight, setWeight] = useState(shown(set.weight_kg));
  const [reps, setReps] = useState(shown(set.reps));
  return (
    <div className={`log-row${open ? " is-open" : ""}`}>
      <button type="button" className="log-line" aria-expanded={open} aria-label={`${label}, logged ${shown(set.weight_kg) || "no"} kg for ${shown(set.reps) || "no"} reps, change`} onClick={onToggle}>
        <span className={`log-label${set.set_type === "warmup" ? " is-warmup" : ""}`}>{label}</span>
        <span className="log-last">{set.last && `last ${set.last}`}{set.rir != null && ` · RIR ${set.rir}`}</span>
        <span className="log-number">{shown(set.weight_kg) || "–"}</span>
        <span className="log-number">{shown(set.reps) || "–"}</span>
        <span className="log-tick is-done"><Tick /></span>
      </button>
      {open && <form className="log-panel" action={async (formData) => { await updateActiveSet(formData); onToggle(); }}>
        <Ids workoutId={workoutId} exerciseId={exerciseId} /><input type="hidden" name="set_id" value={set.id} />
        <Stepper name="weight_kg" label="kg" value={weight} onChange={setWeight} />
        <Stepper name="reps" label="reps" value={reps} onChange={setReps} />
        <div className="log-options">
          <TypeSelect initial={set.set_type} />
          <RestSelect initial={set.rest} />
          <RirSelect initial={set.rir} />
        </div>
        <div className="log-options"><button className="log-save">Save change</button><button className="log-text-button" formAction={deleteSet}>Delete</button></div>
      </form>}
    </div>
  );
}

export function ExerciseLog({ workoutId, exerciseId, name, goal, target, done, planned, usualRest, current, startOpen, children }: {
  workoutId: string; exerciseId: string; name: string; goal: string | null; target: string | null;
  done: LogSet[]; planned: LogSet[]; usualRest: number; current: boolean; startOpen: boolean; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(startOpen);
  const [wasCurrent, setWasCurrent] = useState(current);
  const [menu, setMenu] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // The next exercise opens by itself. A finished one stays open so nothing above your thumb moves.
  if (current !== wasCurrent) {
    setWasCurrent(current);
    if (current) setExpanded(true);
  }

  const toDo = planned.filter((set) => !skipped.includes(set.id));
  const lastDone = done.at(-1);
  // With nothing to copy from last time, there is always an empty set ready.
  const showNew = adding || (planned.length === 0 && done.every((set) => !set.last));
  const newSet: LogSet = { id: "new", set_type: lastDone?.set_type ?? "working", weight_kg: lastDone?.weight_kg ?? null, reps: lastDone?.reps ?? null, rir: null, rest: lastDone?.rest ?? usualRest, last: null };
  const rows = [...done, ...toDo, ...(showNew ? [newSet] : [])];
  const nextId = toDo[0]?.id ?? (showNew ? "new" : null);
  const open = rows.some((set) => set.id === openId) ? openId : nextId;
  const label = (set: LogSet) => typeNames[set.set_type] ?? `Set ${rows.slice(0, rows.indexOf(set) + 1).filter((row) => !typeNames[row.set_type]).length}`;
  const shared = (set: LogSet) => ({ set, label: label(set), open: open === set.id, workoutId, exerciseId });
  const finished = done.length > 0 && toDo.length === 0;
  const status = finished ? `${count(done.length)} ✓` : done.length ? `${done.length} of ${done.length + toDo.length}` : toDo.length ? count(toDo.length) : "";

  return (
    <section className={`log-exercise${expanded ? " is-expanded" : ""}`}>
      <div className="log-heading">
        <button type="button" className={finished ? "is-finished" : ""} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <h2>{name}</h2>
          {expanded ? (goal || target) && <span className="log-target">{goal && <strong>Goal: {goal}</strong>}{target && <span>{target}</span>}</span> : <span>{status}</span>}
        </button>
        {expanded && <button type="button" className="log-menu-button" aria-expanded={menu} aria-label={`${name}: notes, history and order`} onClick={() => setMenu(!menu)}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </button>}
      </div>
      <div hidden={!expanded}>
        <div className="log-menu" hidden={!menu}>{children}</div>
        {done.map((set) => <SetDone key={`${set.id}:${set.weight_kg}:${set.reps}`} {...shared(set)} onToggle={() => setOpenId(open === set.id ? null : set.id)} />)}
        {toDo.map((set) => <SetToDo key={set.id} {...shared(set)} sourceId={set.id} next={set.id === nextId} onOpen={() => setOpenId(set.id)} onSkip={() => setSkipped((ids) => [...ids, set.id])} />)}
        {/* Naming the set it copies stops an extra set from using up one still to do. */}
        {showNew && <SetToDo key={`new:${done.length}`} {...shared(newSet)} sourceId={lastDone?.id} next={nextId === "new"} onOpen={() => setOpenId("new")} onSkip={adding ? () => setAdding(false) : undefined} onLogged={() => setAdding(false)} />}
        {!showNew && <button type="button" className="log-add" onClick={() => { setAdding(true); setOpenId("new"); }}>+ Add set</button>}
      </div>
    </section>
  );
}
