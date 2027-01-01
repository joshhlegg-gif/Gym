"use client";

const restChoices = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300];
const restLabel = (seconds: number) => seconds === 0 ? "No rest" : `Rest ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const weightStep = (value: number) => value < 10 ? 0.5 : value < 40 ? 1 : 2.5;

export function Stepper({ name, label, value, onChange }: { name: "weight_kg" | "reps"; label: string; value: string; onChange: (value: string) => void }) {
  const move = (direction: 1 | -1) => {
    const number = Number(value) || 0;
    // Stepping down uses the size below, so 40 → 39 and 39 → 40.
    const step = name === "reps" ? 1 : weightStep(direction > 0 ? number : number - 0.01);
    onChange(String(Math.max(0, Math.round((number + direction * step) * 100) / 100)));
  };
  return (
    <div className="stepper">
      <button type="button" aria-label={`Less ${label}`} onClick={() => move(-1)}>−</button>
      <label><input name={name} type="number" step="any" min="0" inputMode={name === "reps" ? "numeric" : "decimal"} value={value} onChange={(event) => onChange(event.target.value)} /><span>{label}</span></label>
      <button type="button" aria-label={`More ${label}`} onClick={() => move(1)}>+</button>
    </div>
  );
}

export function RestSelect({ initial }: { initial: number }) {
  const choices = restChoices.includes(initial) ? restChoices : [...restChoices, initial].sort((a, b) => a - b);
  return (
    <select name="rest_seconds" aria-label="Rest after this set" defaultValue={initial}>
      {choices.map((seconds) => <option key={seconds} value={seconds}>{restLabel(seconds)}</option>)}
    </select>
  );
}

export function RirSelect({ initial }: { initial: number | null }) {
  const choices = [0, 1, 2, 3, 4, 5];
  if (initial != null && !choices.includes(initial)) choices.push(initial);
  return (
    <select name="rir" aria-label="Reps in reserve" defaultValue={initial ?? ""}>
      <option value="">RIR</option>
      {choices.sort((a, b) => a - b).map((rir) => <option key={rir} value={rir}>RIR {rir}</option>)}
    </select>
  );
}

export function TypeSelect({ initial }: { initial: string }) {
  return (
    <select name="set_type" aria-label="Set type" defaultValue={initial}>
      <option value="working">Working</option><option value="warmup">Warmup</option><option value="backoff">Backoff</option><option value="drop">Drop</option><option value="rest_pause">Rest-pause</option>
    </select>
  );
}
