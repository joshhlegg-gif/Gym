"use client";

import { useEffect, useState } from "react";

type Status = "checking" | "install" | "unsupported" | "blocked" | "off" | "on";

function keyBytes(key: string) {
  const text = atob((key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

// Turns on notifications so the rest timer can alert while the phone is locked or another app is open.
export function RestAlerts() {
  const [status, setStatus] = useState<Status>("checking");
  const [publicKey, setPublicKey] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let current = true;
    async function check(): Promise<Status> {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        const standalone = window.matchMedia("(display-mode: standalone)").matches;
        return /iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone ? "install" : "unsupported";
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      if (Notification.permission === "denied") return "blocked";
      // The key is fetched now because the phone only shows its permission prompt straight after a tap.
      const response = await fetch("/api/push");
      const { publicKey: key } = response.ok ? await response.json() : { publicKey: "" };
      if (current) setPublicKey(key ?? "");
      return await registration.pushManager.getSubscription() ? "on" : "off";
    }
    check().catch(() => "unsupported" as const).then((next) => { if (current) setStatus(next); });
    return () => { current = false; };
  }, []);

  async function turnOn() {
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const response = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription) });
      if (!response.ok) throw new Error();
      const { sent } = await response.json();
      setStatus("on");
      setMessage(sent ? "Test alert sent. It should arrive in a few seconds." : "Alerts are on, but the test alert didn't send. Try again in a minute.");
    } catch {
      if (Notification.permission === "denied") setStatus("blocked");
      else setMessage("Alerts couldn't be turned on. Please try again.");
    }
  }
  async function turnOff() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
      await subscription.unsubscribe();
    }
    setMessage("");
    setStatus("off");
  }

  if (status === "checking") return null;
  return (
    <section className="section logger-utility rest-alerts">
      {status === "off" && <><p>Get an alert when rest is over, even with your phone locked.</p><button type="button" className="primary" disabled={!publicKey} onClick={() => void turnOn()}>Turn on rest alerts</button></>}
      {status === "on" && <details><summary>Rest alerts are on</summary><div className="logger-set-actions"><button type="button" className="secondary-button" onClick={() => void turnOn()}>Send a test</button><button type="button" className="secondary-button" onClick={() => void turnOff()}>Turn off</button></div></details>}
      {status === "install" && <p>For rest alerts with your phone locked, add this app to your Home Screen: tap Share, then Add to Home Screen. Then open it from there.</p>}
      {status === "blocked" && <p>Notifications are blocked for this app. Allow them in your phone&apos;s settings to get rest alerts.</p>}
      {status === "unsupported" && <p className="muted">This browser can&apos;t send rest alerts outside the app.</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
