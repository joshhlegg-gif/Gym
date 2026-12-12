"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { lookupFoods, saveFood } from "./actions";
import type { FoodCandidate } from "@/lib/food-sources";

type Controls = { stop: () => void };
export default function FoodLookup({ date, query }: { date: string; query: string }) {
  const [barcode, setBarcode] = useState("");
  const [candidates, setCandidates] = useState<FoodCandidate[]>([]);
  const [message, setMessage] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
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
  async function lookup(kind: "product" | "search", value: string) {
    setBusy(true);
    setMessage("");
    setCandidates([]);
    setSavedId(null);
    try {
      const result = await lookupFoods(kind, value);
      setCandidates(result.candidates);
      setSavedId(result.savedId || null);
      setMessage(result.message || "");
    } catch { setMessage("Lookup is unavailable. Use saved foods or create a custom food."); }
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
        void lookup("product", value);
      });
      if (generation.current !== current || handled) scanner.stop();
      else controls.current = scanner;
    } catch {
      stop();
      setMessage("Camera is unavailable or permission was denied. Enter the barcode below.");
    }
  }
  return <section className="section">
    <h2>Find a food</h2>
    <p>Australian reference foods appear with your saved-food search. Branded lookup sends the search words or barcode to Open Food Facts.</p>
    <button type="button" disabled={busy || !query.trim()} onClick={() => void lookup("search", query)}>Search Australian branded products for “{query || "…"}”</button>
    <form onSubmit={event => { event.preventDefault(); stop(); void lookup("product", barcode); }} className="measurement-form">
      <label>EAN / UPC barcode<input value={barcode} onChange={event => setBarcode(event.target.value)} inputMode="numeric" pattern="[0-9]{8}|[0-9]{12,14}" required /></label>
      <button disabled={busy}>Look up barcode</button>
      <button type="button" disabled={scanning || busy} onClick={() => void scan()}>Scan with camera</button>
      {scanning && <button type="button" onClick={stop}>Stop camera</button>}
      <video ref={video} playsInline muted autoPlay hidden={!scanning} style={{ width: "100%", maxHeight: 280 }} aria-label="Barcode camera preview" />
    </form>
    {busy && <p role="status">Looking up food…</p>}{message && <p role="status">{message}</p>}
    {savedId && <p><Link href={`/nutrition?date=${date}&editFood=${savedId}#food-editor`}>Review your saved product</Link> · use its saved-food row to log a portion.</p>}
    {candidates.map((candidate, index) => <FoodReview key={`${candidate.source_id}:${index}`} candidate={candidate} date={date} />)}
    {barcode && !busy && !savedId && !candidates.length && <FoodReview candidate={{ name: "", brand: null, barcode, basis_amount: null, basis_unit: null, calories_kcal: null, protein_g: null, carbs_g: null, fat_g: null, sodium_mg: null, source: "Open Food Facts", source_id: "", source_version: "" }} date={date} custom />}
    <p className="muted">Product data from <a href="https://world.openfoodfacts.org">Open Food Facts</a> under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. Review against your label.</p>
  </section>;
}

export function FoodReview({ candidate, date, custom = false }: { candidate: FoodCandidate; date: string; custom?: boolean }) {
  return <details><summary>{custom ? "Create a custom food for this barcode" : `${candidate.name || "Unnamed product"}${candidate.brand ? ` · ${candidate.brand}` : ""} · ${candidate.source} · ${candidate.basis_amount ?? "Confirm"} ${candidate.basis_unit ?? "basis"}`}</summary>
    <form action={saveFood} className="measurement-form">
      <input type="hidden" name="date" value={date} /><input type="hidden" name="source" value={custom ? "custom" : candidate.source} />
      <input type="hidden" name="source_id" value={candidate.source_id} /><input type="hidden" name="source_version" value={candidate.source_version} />
      <p>Review the identity, basis and available nutrients. Correct the values against your label before saving. Blank values remain unknown.</p>
      <label>Name<input name="name" required defaultValue={candidate.name} /></label><label>Brand<input name="brand" defaultValue={candidate.brand || ""} /></label>
      <label>Barcode<input name="barcode" inputMode="numeric" defaultValue={candidate.barcode || ""} /></label>
      <label>Raw / cooked state<input name="food_state" /></label>
      <label>Label basis quantity<input name="basis_amount" type="number" min="0.001" step="any" required defaultValue={candidate.basis_amount ?? ""} /></label>
      <label>Label basis unit<select name="basis_unit" required defaultValue={candidate.basis_unit || ""}><option value="" disabled>Confirm label unit</option><option>g</option><option>mL</option><option value="serving">serving</option></select></label>
      <label>One serving contains (in basis units)<input name="serving_amount" type="number" min="0.001" step="any" /></label><label>Serving description<input name="serving_description" /></label>
      <label>Energy<input name="energy" type="number" min="0" step="any" defaultValue={candidate.calories_kcal ?? ""} /></label><label>Energy unit<select name="energy_unit"><option>kcal</option><option>kJ</option></select></label>
      {([['protein_g','Protein (g)'],['carbs_g','Carbs (g)'],['fat_g','Fat (g)'],['sodium_mg','Sodium (mg)']] as const).map(([key,label]) => <label key={key}>{label}<input name={key} type="number" min="0" step="any" defaultValue={candidate[key] ?? ""} /></label>)}
      <button className="primary">Save reviewed food</button>
    </form>
  </details>;
}
