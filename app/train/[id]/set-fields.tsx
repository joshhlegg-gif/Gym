"use client";

import { useState } from "react";

const restChoices = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300];
const restLabel = (seconds: number) => seconds === 0 ? "No rest" : `Rest ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const weightStep = (value: number) => value < 10 ? 0.5 : value < 40 ? 1 : 2.5;

export function Stepper({ name, label, initial }: { name: "weight_kg" | "reps"; label: string; initial: number | null }) {
  const [value, setValue] = useState(initial == null ? "" : String(initial));
  const move = (direction: 1 | -1) => setValue((current) => {
    const number = Number(current) || 0;
    // Stepping down uses the size below, so 40 → 39 and 39 → 40.
    const step = name === "reps" ? 1 : weightStep(direction > 0 ? number : number - 0.01);
    return String(Math.max(0, Math.round((number + direction * step) * 100) / 100));
  });
  return (
    <div className="stepper">
      <button type="button" aria-label={`Less ${label}`} onClick={() => move(-1)}>▼</button>
      <label><input name={name} type="number" step="any" min="0" inputMode={name === "reps" ? "numeric" : "decimal"} value={value} onChange={(event) => setValue(event.target.value)} /><small>{label}</small></label>
      <button type="button" aria-label={`More ${label}`} onClick={() => move(1)}>▲</button>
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
