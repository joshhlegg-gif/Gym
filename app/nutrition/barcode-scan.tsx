"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { lookupFoods } from "./actions";
import { CandidateFood } from "./candidate-food";
import type { FoodCandidate } from "@/lib/food-sources";

type Controls = { stop: () => void };
export default function BarcodeScan({ date, meal }: { date: string; meal: string }) {
  const [barcode, setBarcode] = useState("");
  const [candidates, setCandidates] = useState<FoodCandidate[]>([]);
  const [message, setMessage] = useState("");
  const [notFound, setNotFound] = useState<string | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const controls = useRef<Controls | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; controls.current?.stop(); }, []);
  function stop() {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    setScanning(false);
  }
  async function lookup(value: string) {
    setBusy(true);
    setMessage("");
    setCandidates([]);
    setNotFound(null);
    try {
      const result = await lookupFoods("product", value);
      setCandidates(result.candidates);
      setMessage(result.message || "");
      if (result.savedId) router.push(`/nutrition/add?date=${date}&meal=${meal}&food=${result.savedId}`);
      else if (result.notFound) setNotFound(value);
    } catch { setMessage("Lookup is unavailable. Search for the food instead."); }
    finally { setBusy(false); }
  }
  async function scan() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage("Camera scanning needs HTTPS and camera access. Enter the barcode below.");
      return;
    }
    stop();
    const current = generation.current;
    setScanning(true);
    setMessage("");
    try {
      const [{ BrowserMultiFormatOneDReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      if (generation.current !== current || !video.current) return;
      const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]]]);
      const reader = new BrowserMultiFormatOneDReader(hints);
      let handled = false;
      const scanner = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: "environment" } } }, video.current, (result, _error, activeControls) => {
        if (!result || handled || generation.current !== current) return;
        const value = result.getText();
        if (!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(value)) return;
        handled = true;
        activeControls.stop();
        setBarcode(value);
        setScanning(false);
        void lookup(value);
      });
      if (generation.current !== current || handled) scanner.stop();
      else controls.current = scanner;
    } catch {
      stop();
      setMessage("Camera is unavailable or permission was denied. Enter the barcode below.");
    }
  }
  return <div className="food-scan">
    {scanning
      ? <button type="button" className="secondary-button" onClick={stop}>Stop camera</button>
      : <button type="button" className="secondary-button" disabled={busy} onClick={() => void scan()}>Scan barcode</button>}
    <video ref={video} playsInline muted autoPlay hidden={!scanning} aria-label="Barcode camera preview" />
    {busy && <p role="status">Looking up food…</p>}{message && <p role="status">{message}</p>}
    {candidates.map((candidate, index) => <CandidateFood key={`${candidate.source_id}:${index}`} candidate={candidate} date={date} meal={meal} open />)}
    {notFound && <CandidateFood key={notFound} candidate={{ name: "", brand: null, barcode: notFound, basis_amount: 100, basis_unit: "g", calories_kcal: null, protein_g: null, carbs_g: null, fat_g: null, sodium_mg: null, source: "Open Food Facts", source_id: "", source_version: "" }} date={date} meal={meal} custom open />}
    <details><summary>Type a barcode</summary>
      <form onSubmit={event => { event.preventDefault(); stop(); void lookup(barcode); }} className="measurement-form">
        <label>Barcode number<input value={barcode} onChange={event => setBarcode(event.target.value)} inputMode="numeric" pattern="[0-9]{8}|[0-9]{12,14}" required /></label>
        <button className="secondary-button" disabled={busy}>Look up</button>
      </form>
    </details>
  </div>;
}
