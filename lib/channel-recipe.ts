// "Make clips like this channel" (v0.4 round 2): what works on someone else's account and 5 ideas for the user's product.
// The AI cites the account's posts as P1, P2…; this turns labels into video ids and drops claims without one. Pure.
import type { ChannelRecipeOutput } from "@/lib/ai/schemas";
import type { AuditIdea } from "@/lib/channel-audit";

/** What a point is about, in the order the page shows them. */
export const RECIPE_KINDS = ["topic", "hook", "format", "look", "cta"] as const;
export type RecipeKind = (typeof RECIPE_KINDS)[number];
export type RecipePoint = { kind: RecipeKind; point: string; videoIds: number[] };

/** What `channel_recipes.recipe` stores. */
export type StoredRecipe = {
  summary: string;
  points: RecipePoint[];
  ideas: AuditIdea[];
  /** Typical length in seconds of the hits and of the other posts; measured, not written by the AI. */
  length: { hits: number | null; others: number | null };
  postsRead: number;
  hits: number;
};

/** Fewer posts than this say nothing about what works on an account. */
export const RECIPE_MIN_POSTS = 5;
/** A hit on the account: 2x its own usual views or more. */
export const RECIPE_HIT = 2;

type Post = { usual: number | null; durationSeconds: number | null };
const isHit = (p: Post) => (p.usual ?? 0) >= RECIPE_HIT;

/**
 * Biggest against the account's usual first, and how many of them the AI may cite (P1…Pn): the hits, or the 5 biggest on
 * an account with fewer than 3. Without this, ideas were based on posts that did worse than the account's usual.
 */
export function orderForRecipe<T extends Post>(posts: T[]): { posts: T[]; citable: number } {
  const sorted = [...posts].sort((a, b) => (b.usual ?? 0) - (a.usual ?? 0));
  const hits = sorted.filter(isHit).length;
  return { posts: sorted, citable: hits >= 3 ? hits : Math.min(5, sorted.length) };
}

function median(list: number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

export function typicalLength(posts: Post[]): StoredRecipe["length"] {
  const seconds = (list: Post[]) => list.flatMap((p) => (p.durationSeconds ? [p.durationSeconds] : []));
  return { hits: median(seconds(posts.filter(isHit))), others: median(seconds(posts.filter((p) => !isHit(p)))) };
}

/**
 * `posts[i]` is P{i+1}, up to `citable` (`orderForRecipe`). Points and ideas that cite no such post are dropped: every one
 * must open a clip that proves it.
 */
export function resolveRecipe(raw: ChannelRecipeOutput, posts: (Post & { dbId: number })[], citable = posts.length): StoredRecipe {
  const ids = (labels: string[]) => [
    ...new Set(
      labels.flatMap((l) => {
        const n = l.trim().toUpperCase().match(/^P\s*(\d+)$/)?.[1];
        return (n && Number(n) <= citable && posts[Number(n) - 1]?.dbId) || [];
      }),
    ),
  ];
  return {
    summary: raw.summary,
    points: raw.points
      .map((p) => ({ kind: p.kind, point: p.point, videoIds: ids(p.posts) }))
      .filter((p) => p.videoIds.length > 0)
      .sort((a, b) => RECIPE_KINDS.indexOf(a.kind) - RECIPE_KINDS.indexOf(b.kind)),
    ideas: raw.ideas.map(({ basedOn, ...idea }) => ({ ...idea, videoIds: ids(basedOn) })).filter((i) => i.videoIds.length > 0),
    length: typicalLength(posts),
    postsRead: posts.length,
    hits: posts.filter(isHit).length,
  };
}
