import "server-only";
import type { Platform } from "@/lib/adapters/types";
import { writeChannelRecipe } from "@/lib/ai/tasks";
import { orderForRecipe, RECIPE_MIN_POSTS, resolveRecipe, type StoredRecipe } from "@/lib/channel-recipe";
import { isGoal } from "@/lib/goals";
import type { createClient } from "@/lib/supabase/server";
import { loadAccount } from "@/lib/tracking";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Posts the AI reads, biggest against the account's usual first. */
const RECIPE_POSTS = 40;

export async function getRecipe(
  supabase: Supabase,
  platform: Platform,
  handle: string,
  productId: string,
): Promise<{ recipe: StoredRecipe; madeAt: string } | null> {
  const { data } = await supabase
    .from("channel_recipes")
    .select("recipe, made_at")
    .eq("platform", platform)
    .eq("handle", handle)
    .eq("product_id", productId)
    .maybeSingle();
  return data ? { recipe: data.recipe as StoredRecipe, madeAt: data.made_at as string } : null;
}

export type RecipeResult = { ok: true; fresh: boolean; ideas: number } | { ok: false; error: "noPosts" | "failed" };

/**
 * "Make clips like this channel": one AI call over the account's cached posts, kept until the account has newer ones (a
 * second tap before then returns the stored one). No credits.
 */
export async function makeRecipe(supabase: Supabase, platform: Platform, handle: string, productId: string, locale: string): Promise<RecipeResult> {
  const [stored, stats, { data: product }] = await Promise.all([
    getRecipe(supabase, platform, handle, productId),
    loadAccount(platform, handle, Date.now(), RECIPE_POSTS),
    supabase.from("products").select("name, url, description, audience, goal").eq("id", productId).maybeSingle(),
  ]);
  if (stored && (!stats.fetchedAt || Date.parse(stored.madeAt) >= Date.parse(stats.fetchedAt))) {
    return { ok: true, fresh: false, ideas: stored.recipe.ideas.length };
  }
  if (!product) return { ok: false, error: "failed" };
  const { posts, citable } = orderForRecipe(stats.videos.filter((v): v is typeof v & { dbId: number } => v.dbId !== undefined));
  if (posts.length < RECIPE_MIN_POSTS) return { ok: false, error: "noPosts" };

  const raw = await writeChannelRecipe({
    handle,
    platform,
    posts: posts.map((v) => ({ views: v.views, usual: v.usual, seconds: v.durationSeconds, caption: v.caption, thumbnailUrl: v.thumbnailUrl })),
    citable,
    product: {
      name: product.name as string,
      url: (product.url as string | null) ?? null,
      description: (product.description as string | null) ?? null,
      audience: (product.audience as string | null) ?? null,
    },
    goal: isGoal(product.goal) ? product.goal : null,
    locale,
  });
  const recipe = raw && resolveRecipe(raw, posts, citable);
  if (!recipe?.ideas.length) return { ok: false, error: "failed" };
  const { error } = await supabase
    .from("channel_recipes")
    .upsert({ platform, handle, product_id: productId, recipe, made_at: new Date().toISOString() }, { onConflict: "user_id,platform,handle,product_id" });
  return error ? { ok: false, error: "failed" } : { ok: true, fresh: true, ideas: recipe.ideas.length };
}
