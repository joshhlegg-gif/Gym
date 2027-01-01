import { setRestAlert } from "@/lib/rest-alert";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300;

// Called when the running timer is paused, resumed, changed or dismissed.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) return new Response(null, { status: 401 });
  const { seconds } = await request.json().catch(() => ({ seconds: undefined }));
  if (seconds !== null && !(Number.isFinite(seconds) && seconds >= 0)) return new Response(null, { status: 400 });
  setRestAlert(supabase, data.claims.sub, seconds);
  return new Response(null, { status: 204 });
}
