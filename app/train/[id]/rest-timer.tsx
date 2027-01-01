"use client";

import { useEffect, useState } from "react";

type TimerState = {
  endAt: number | null;
  pausedSeconds: number | null;
  durationSeconds: number;
  alerted: boolean;
};

function remainingSeconds(timer: TimerState) {
  if (timer.endAt == null) return timer.pausedSeconds ?? 0;
  return Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
}

// Tells the server to move or cancel the alert that arrives outside the app.
function moveAlert(seconds: number | null) {
  void fetch("/api/rest-alert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seconds }), keepalive: true }).catch(() => {});
}

let audio: AudioContext | null = null;
function beep() {
  if (!audio) return;
  for (const offset of [0, 0.3, 0.6]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.4, audio.currentTime + offset);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + offset + 0.22);
    tone.connect(volume).connect(audio.destination);
    tone.start(audio.currentTime + offset);
    tone.stop(audio.currentTime + offset + 0.25);
  }
}

// startKey is the newest logged set. It is remembered, so reloading or dismissing never restarts an old rest.
export function RestTimer({ workoutId, startSeconds, startKey }: { workoutId: string; startSeconds: number | null; startKey: string }) {
  const storageKey = `gym-rest-timer:${workoutId}`;
  const startedStorageKey = `gym-rest-started:${workoutId}`;
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [editedSeconds, setEditedSeconds] = useState("");

  function save(next: TimerState | null) {
    if (next) localStorage.setItem(storageKey, JSON.stringify(next));
    else localStorage.removeItem(storageKey);
    setTimer(next);
    setRemaining(next ? remainingSeconds(next) : 0);
    moveAlert(next?.endAt ? remainingSeconds(next) : null);
  }

  // Phones only allow sound after a tap, so get it ready on the first one.
  useEffect(() => {
    const ready = () => {
      audio ??= new AudioContext();
      if (audio.state !== "running") void audio.resume();
    };
    window.addEventListener("pointerup", ready);
    return () => window.removeEventListener("pointerup", ready);
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    const restored = stored ? JSON.parse(stored) as TimerState : null;
    const seconds = startSeconds != null && localStorage.getItem(startedStorageKey) !== startKey ? startSeconds : null;
    const next = seconds === 0 ? null : seconds
      ? { endAt: Date.now() + seconds * 1000, pausedSeconds: null, durationSeconds: seconds, alerted: false }
      : restored;

    if (seconds != null) {
      localStorage.setItem(startedStorageKey, startKey);
    }

    if (next) localStorage.setItem(storageKey, JSON.stringify(next));
    else localStorage.removeItem(storageKey);
    const frame = window.requestAnimationFrame(() => {
      setRemaining(next ? remainingSeconds(next) : 0);
      setTimer(next);
    });
    return () => window.cancelAnimationFrame(frame);
    // startSeconds counts down on every refresh, so only a new set (startKey) restarts the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey, storageKey, startedStorageKey]);

  useEffect(() => {
    if (!timer?.endAt || timer.alerted) return;

    const tick = () => {
      const seconds = remainingSeconds(timer);
      setRemaining(seconds);
      if (seconds > 0) return;

      const expired = { ...timer, alerted: true };
      localStorage.setItem(storageKey, JSON.stringify(expired));
      setTimer(expired);
      // If the phone was locked, the notification already covered it.
      if (Date.now() - timer.endAt! < 3000) {
        navigator.vibrate?.([180, 90, 180]);
        beep();
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [storageKey, timer]);

  if (!timer) return null;

  const isPaused = timer.endAt == null;
  const isExpired = !isPaused && remaining === 0;
  const label = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const applyEditedSeconds = () => {
    const seconds = Number(editedSeconds);
    if (!Number.isFinite(seconds) || seconds < 0) return;
    save({ endAt: isPaused ? null : Date.now() + seconds * 1000, pausedSeconds: isPaused ? seconds : null, durationSeconds: seconds, alerted: false });
    setEditedSeconds("");
  };

  return (
    <aside className={`rest-timer${isExpired ? " is-complete" : ""}`}>
      <strong role={isExpired ? "status" : undefined}>{isExpired ? "Rest complete" : `Rest ${label}`}</strong>
      <div className="rest-timer-controls">
        {!isExpired && (isPaused ? (
          <button type="button" onClick={() => save({ ...timer, endAt: Date.now() + remaining * 1000, pausedSeconds: null })}>Resume</button>
        ) : (
          <button type="button" onClick={() => save({ ...timer, endAt: null, pausedSeconds: remaining })}>Pause</button>
        ))}
        <button type="button" onClick={() => {
          const nextRemaining = remaining + 30;
          save(isPaused
            ? { ...timer, pausedSeconds: nextRemaining, alerted: false }
            : { ...timer, endAt: Date.now() + nextRemaining * 1000, pausedSeconds: null, alerted: false });
        }}>+30s</button>
        <button type="button" onClick={() => save(null)}>Dismiss</button>
      </div>
      {!isExpired && <details><summary>Change</summary>
        <div className="rest-timer-edit">
          <label>Seconds left<input type="number" min="0" inputMode="numeric" value={editedSeconds} onChange={(event) => setEditedSeconds(event.target.value)} placeholder={String(remaining)} /></label>
          <button type="button" onClick={applyEditedSeconds}>Apply</button>
          <button type="button" onClick={() => save({ ...timer, endAt: Date.now() + timer.durationSeconds * 1000, pausedSeconds: null, alerted: false })}>Restart</button>
        </div>
      </details>}
    </aside>
  );
}
