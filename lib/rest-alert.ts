import "server-only";

import { after } from "next/server";
import * as webpush from "web-push";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
// The hosting plan stops a function after five minutes, so longer rests only alert inside the app.
export const longestAlertSeconds = 270;

export async function publicPushKey(supabase: Client, ownerId: string) {
  const read = () => supabase.from("push_keys").select("public_key").eq("owner_id", ownerId).maybeSingle();
  const { data } = await read();
  if (data) return data.public_key as string;
  const keys = webpush.generateVAPIDKeys();
  await supabase.from("push_keys").upsert({ owner_id: ownerId, public_key: keys.publicKey, private_key: keys.privateKey }, { onConflict: "owner_id", ignoreDuplicates: true });
  return (await read()).data?.public_key as string | undefined;
}

export async function sendPush(supabase: Client, ownerId: string, title: string, body: string) {
  const [{ data: keys }, { data: subscriptions }] = await Promise.all([
    supabase.from("push_keys").select("public_key,private_key").eq("owner_id", ownerId).maybeSingle(),
    supabase.from("push_subscriptions").select("endpoint,p256dh,auth").eq("owner_id", ownerId),
  ]);
  if (!keys) return 0;
  const results = await Promise.all((subscriptions ?? []).map(async ({ endpoint, p256dh, auth }) => {
    try {
      await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ title, body }), {
        vapidDetails: { subject: "https://gym-ecru-tau-46.vercel.app", publicKey: keys.public_key, privateKey: keys.private_key },
        TTL: 60, urgency: "high",
      });
      return 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await supabase.from("push_subscriptions").delete().eq("owner_id", ownerId).eq("endpoint", endpoint);
      else console.error("Rest alert was not delivered", status ?? error);
      return 0;
    }
  }));
  return results.reduce<number>((total, sent) => total + sent, 0);
}

// Replaces any running alert. Zero or null just cancels it. Runs after the response, so logging a set stays fast.
export function setRestAlert(supabase: Client, ownerId: string, seconds: number | null) {
  const endsAt = Date.now() + (seconds ?? 0) * 1000;
  after(async () => {
    if (!seconds || seconds > longestAlertSeconds) {
      await supabase.from("rest_alerts").delete().eq("owner_id", ownerId);
      return;
    }
    const token = crypto.randomUUID();
    const { error } = await supabase.from("rest_alerts").upsert({ owner_id: ownerId, token, ends_at: new Date(endsAt).toISOString() });
    if (error) return console.error("Rest alert was not scheduled", error.message);
    const { count } = await supabase.from("push_subscriptions").select("endpoint", { count: "exact", head: true }).eq("owner_id", ownerId);
    if (!count) return;
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, endsAt - Date.now())));
    const { data: current } = await supabase.from("rest_alerts").select("token").eq("owner_id", ownerId).maybeSingle();
    if (current?.token === token) await sendPush(supabase, ownerId, "Rest complete", "Time for your next set.");
  });
}
