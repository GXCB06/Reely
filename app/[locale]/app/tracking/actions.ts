"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_CLIPS } from "@/lib/canvas";
import { canvasFromIdea } from "@/lib/canvas-data";
import { getRecipe, makeRecipe } from "@/lib/channel-recipe-data";
import { recordEvent } from "@/lib/event-log";
import { parseHandle } from "@/lib/handles";
import { createClient } from "@/lib/supabase/server";

const MAX_TRACKED = 20;
const platformSchema = z.enum(["tiktok", "youtube", "instagram"]);

/** Adds an account to the user's tracking list. Posts are fetched the next time the page opens. */
export async function trackAccountAction(input: string, platform: "tiktok" | "youtube" | "instagram") {
  const parsed = parseHandle(input);
  const fallbackPlatform = platformSchema.safeParse(platform);
  if (!parsed || !fallbackPlatform.success) return { ok: false as const, error: "invalid" };
  const target = { platform: parsed.platform ?? fallbackPlatform.data, handle: parsed.handle };

  const supabase = await createClient();
  const { count } = await supabase.from("tracked_accounts").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_TRACKED) return { ok: false as const, error: "limit" };

  const { error } = await supabase
    .from("tracked_accounts")
    .upsert(target, { onConflict: "user_id,platform,handle", ignoreDuplicates: true });
  if (error) return { ok: false as const, error: "save" };
  revalidatePath("/[locale]/app/tracking", "page");
  return { ok: true as const, ...target };
}

export async function untrackAccountAction(id: string) {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  await supabase.from("tracked_accounts").delete().eq("id", parsed.data);
  revalidatePath("/[locale]/app/tracking", "page");
  return { ok: true as const };
}

const recipeTarget = z.object({ platform: platformSchema, handle: z.string().min(1).max(100), productId: z.string().uuid() });

/** "Make clips like this channel": one AI call over the account's cached posts, kept until it has newer ones. No credits. */
export async function makeRecipeAction(platform: string, handle: string, productId: string, locale: string) {
  const parsed = recipeTarget.extend({ locale: z.enum(["th", "en"]) }).safeParse({ platform, handle, productId, locale });
  if (!parsed.success) return { ok: false as const, error: "failed" as const };
  const supabase = await createClient();
  const res = await makeRecipe(supabase, parsed.data.platform, parsed.data.handle, parsed.data.productId, parsed.data.locale);
  if (!res.ok) return res;
  await recordEvent(supabase, { name: "channel_recipe", source: "tracking", props: { platform: parsed.data.platform, fresh: res.fresh, ideas: res.ideas } });
  return { ok: true as const };
}

/** One of the recipe's ideas: a new canvas for that product, with the clips it builds on. */
export async function recipeIdeaToCanvasAction(platform: string, handle: string, productId: string, index: number) {
  const parsed = recipeTarget.extend({ index: z.number().int().min(0).max(9) }).safeParse({ platform, handle, productId, index });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const stored = await getRecipe(supabase, parsed.data.platform, parsed.data.handle, parsed.data.productId);
  const idea = stored?.recipe.ideas[parsed.data.index];
  if (!idea) return { ok: false as const };
  const id = await canvasFromIdea(supabase, parsed.data.productId, idea);
  if (!id) return { ok: false as const };
  await recordEvent(supabase, { name: "idea_to_canvas", source: "tracking", props: { clips: Math.min(idea.videoIds.length, MAX_CLIPS) } });
  revalidatePath("/[locale]/app/canvas", "layout");
  return { ok: true as const, id };
}
