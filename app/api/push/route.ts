import { publicPushKey, sendPush } from "@/lib/rest-alert";
import { createClient } from "@/lib/supabase/server";

async function owner() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, ownerId: data?.claims.sub };
}

export async function GET() {
  const { supabase, ownerId } = await owner();
  if (!ownerId) return new Response(null, { status: 401 });
  return Response.json({ publicKey: await publicPushKey(supabase, ownerId) }, { headers: { "Cache-Control": "no-store" } });
}

// Saves this device and sends one test alert to it.
export async function POST(request: Request) {
  const { supabase, ownerId } = await owner();
  if (!ownerId) return new Response(null, { status: 401 });
  const body = await request.json().catch(() => null);
  const { endpoint, keys } = body ?? {};
  if (typeof endpoint !== "string" || typeof keys?.p256dh !== "string" || typeof keys?.auth !== "string") return new Response(null, { status: 400 });
  const { error } = await supabase.from("push_subscriptions").upsert({ endpoint, owner_id: ownerId, p256dh: keys.p256dh, auth: keys.auth });
  if (error) return new Response(null, { status: 500 });
  const sent = await sendPush(supabase, ownerId, "Rest alerts are on", "You'll get one of these when your rest is over.");
  return Response.json({ sent });
}

export async function DELETE(request: Request) {
  const { supabase, ownerId } = await owner();
  if (!ownerId) return new Response(null, { status: 401 });
  const { endpoint } = await request.json().catch(() => ({}));
  const { error } = await supabase.from("push_subscriptions").delete().eq("owner_id", ownerId).eq("endpoint", String(endpoint));
  return new Response(null, { status: error ? 500 : 204 });
}
