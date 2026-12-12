import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { TREND_KINDS } from "@/lib/feed";
import { buildTrendFeed } from "@/lib/feed-data";
import { createClient } from "@/lib/supabase/server";

/** Nine searches and up to four AI calls, all in parallel: usually well under a minute. */
export const maxDuration = 120;

const body = z.object({ kind: z.enum(TREND_KINDS) });

/**
 * Builds today's shared feed tab (once a day for everyone; `buildTrendFeed` decides what is still missing). A route, not
 * a server action: the same page may be building today's ideas, and a page runs its server actions one at a time.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return Response.json({ error: "auth" }, { status: 401 });
  const { data } = await (await createClient()).auth.getClaims();
  if (!data?.claims) return Response.json({ error: "auth" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const status = await buildTrendFeed(parsed.data.kind);
  return Response.json({ status }, { status: status === "failed" ? 502 : 200 });
}
