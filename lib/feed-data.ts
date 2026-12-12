import "server-only";
import { after } from "next/server";
import { adapters } from "@/lib/adapters";
import { tiktokTrendingFeed } from "@/lib/adapters/tiktok-scrapecreators";
import type { NormalizedVideo, Platform } from "@/lib/adapters/types";
import { rateFeed } from "@/lib/ai/tasks";
import { saveVideos } from "@/lib/cache";
import { type ResultRow, type VideoRow, videoFromResultRow, videoFromRow } from "@/lib/db-mappers";
import { bestOfSearch, FEED_DAYS, FEED_QUERIES, FEED_SIZE, type FeedItem, isThai, nextStep, pickCandidates, pickItems, type TrendKind } from "@/lib/feed";
import { bestOrder } from "@/lib/ranking";
import { isBroader } from "@/lib/results";
import { labelFor, reachScore } from "@/lib/scoring";
import type { ScoredVideo } from "@/lib/search";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { persistThumbnails } from "@/lib/thumbs";
import { bangkokDay } from "@/lib/today";
import { loadAccount } from "@/lib/tracking";

type TrendRow = { day: string; candidates: number[]; items: FeedItem[]; rated_at: string | null; claimed_at: string; attempts: number };
const TREND_COLS = "day, candidates, items, rated_at, claimed_at, attempts";

const stateOf = (r: TrendRow | null) =>
  r && { candidates: r.candidates.length, rated: r.rated_at !== null, claimedAt: r.claimed_at, attempts: r.attempts };

export type TrendFeed = {
  items: (FeedItem & { video: ScoredVideo })[];
  /** The Thai day the items are from; null when there is no feed yet. */
  day: string | null;
  /** What opening the page should do about today's feed. */
  step: ReturnType<typeof nextStep>;
};

/** A shared tab from the database: today's, or the last finished day's while today's is being built. No external calls. */
export async function getTrendFeed(kind: TrendKind): Promise<TrendFeed> {
  const supabase = await createClient();
  const today = bangkokDay();
  const { data, error } = await supabase.from("trend_feeds").select(TREND_COLS).eq("kind", kind).order("day", { ascending: false }).limit(7);
  // Without the table (migration 0023 not run yet) nothing may be built: the result couldn't be kept, so every visit would pay.
  if (error) return { items: [], day: null, step: "done" };
  const rows = (data ?? []) as TrendRow[];
  const shown = rows.find((r) => r.rated_at && r.items.length);
  const videos = shown ? await videosById(shown.items.map((i) => i.videoId)) : new Map<number, ScoredVideo>();
  return {
    items: (shown?.items ?? []).flatMap((i) => (videos.has(i.videoId) ? [{ ...i, video: videos.get(i.videoId)! }] : [])),
    day: shown?.day ?? null,
    step: nextStep(stateOf(rows.find((r) => r.day === today) ?? null)),
  };
}

/** Stored clips by id, scored by views ÷ followers (no paid usual-views lookups for the feed). */
async function videosById(ids: number[]): Promise<Map<number, ScoredVideo>> {
  if (!ids.length) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.from("videos").select("*").in("id", ids);
  return new Map(
    ((data ?? []) as VideoRow[]).map((r) => {
      const reach = reachScore(r.views, r.creator_followers);
      const label = labelFor(null, reach, { views: r.views, followers: r.creator_followers });
      return [r.id, videoFromRow(r, { reach, usual: null, usualViews: null, label })];
    }),
  );
}

async function collect(kind: TrendKind): Promise<NormalizedVideo[]> {
  const searches = FEED_QUERIES[kind].map((q) =>
    adapters[q.platform].searchVideos(q.text, { region: q.region, days: FEED_DAYS[kind], order: q.order }).catch((e) => {
      console.warn("[feed] search failed", q.platform, q.text, (e as Error).message);
      return [] as NormalizedVideo[];
    }),
  );
  if (kind === "trending") {
    searches.push(
      tiktokTrendingFeed().catch((e) => {
        console.warn("[feed] trending feed failed", (e as Error).message);
        return [] as NormalizedVideo[];
      }),
    );
  }
  return (await Promise.all(searches)).flatMap((found) => bestOfSearch(found, kind));
}

/**
 * Brings today's shared tab up to date: pays for the clips once a day (cost rule 24), then has the AI pick and explain
 * them. Each step is claimed in the database first, so two visitors at the same moment never pay twice.
 */
export async function buildTrendFeed(kind: TrendKind): Promise<"ready" | "wait" | "failed"> {
  const admin = createAdminClient();
  if (!admin) return "failed";
  const day = bangkokDay();
  const { data, error } = await admin.from("trend_feeds").select(TREND_COLS).eq("day", day).eq("kind", kind).maybeSingle();
  if (error) return "failed";
  const row = data as TrendRow | null;
  const step = nextStep(stateOf(row));
  if (step === "done") return "ready";
  if (step === "wait") return "wait";

  const now = new Date().toISOString();
  if (!row) {
    const { error: taken } = await admin.from("trend_feeds").insert({ day, kind, claimed_at: now });
    if (taken) return taken.code === "23505" ? "wait" : "failed";
  } else {
    const { data: mine } = await admin
      .from("trend_feeds")
      .update({ claimed_at: now, attempts: step === "collect" ? row.attempts + 1 : row.attempts })
      .eq("day", day)
      .eq("kind", kind)
      .eq("claimed_at", row.claimed_at)
      .select("day");
    if (!mine?.length) return "wait";
  }

  let ids = row?.candidates ?? [];
  if (step === "collect") {
    const picked = pickCandidates(await collect(kind), kind);
    const stored = await saveVideos(picked);
    ids = picked.flatMap((v) => stored.get(`${v.platform}:${v.platformVideoId}`) ?? []);
    if (!ids.length) return "failed";
    await admin.from("trend_feeds").update({ candidates: ids }).eq("day", day).eq("kind", kind);
    after(() => persistThumbnails(picked));
  }

  const videos = await videosById(ids);
  const known = ids.filter((id) => videos.has(id));
  const ratings = await rateFeed(kind, known.map((id) => videos.get(id)!));
  if (!ratings) return "failed";
  const items = pickItems(known.map((id) => ({ id, thai: isThai(videos.get(id)!) })), ratings, kind);
  const { error: saving } = await admin
    .from("trend_feeds")
    .update({ items, rated_at: new Date().toISOString() })
    .eq("day", day)
    .eq("kind", kind);
  const thai = (list: number[]) => list.filter((id) => videos.has(id) && isThai(videos.get(id)!)).length;
  console.info(`[feed] ${kind} ${day}: ${ids.length} candidates (${thai(ids)} Thai), ${items.length} kept (${thai(items.map((i) => i.videoId))} Thai)`);
  return saving ? "failed" : "ready";
}

const PRODUCT_DAYS = 90;
const TRACKED_DAYS = 30;
const PRODUCT_RUNS = 8;
const TRACKED_ACCOUNTS = 10;
const PER_CREATOR = 2;

export type ProductFeedItem = { video: ScoredVideo; from: { product: string } | { account: string } };
export type ProductFeed = { items: ProductFeedItem[]; lastSearched: string | null };

/**
 * "My products": clips that beat their account's usual in the user's own researches (exact matches only), plus, with
 * all products together, tracked accounts' recent hits (they belong to no product). Stored data only: no credits, no AI.
 */
export async function loadProductFeed(products: { id: string; name: string }[], productId: string | null): Promise<ProductFeed> {
  const supabase = await createClient();
  const wanted = productId ? products.filter((p) => p.id === productId) : products;
  if (!wanted.length) return { items: [], lastSearched: null };
  const nameOf = new Map(wanted.map((p) => [p.id, p.name]));
  const now = Date.now();
  const recent = (v: ScoredVideo, days: number) => !!v.publishedAt && now - new Date(v.publishedAt).getTime() <= days * 864e5;

  const [{ data: runs }, { data: votes }, { data: tracked }] = await Promise.all([
    supabase
      .from("research_runs")
      .select("id, product_id, created_at")
      .in("product_id", [...nameOf.keys()])
      .eq("status", "done")
      .order("created_at", { ascending: false })
      .limit(PRODUCT_RUNS),
    supabase.from("clip_feedback").select("video_id").in("product_id", [...nameOf.keys()]).eq("vote", -1),
    productId ? Promise.resolve({ data: [] }) : supabase.from("tracked_accounts").select("platform, handle").order("created_at").limit(TRACKED_ACCOUNTS),
  ]);
  const disliked = new Set((votes ?? []).map((v) => v.video_id as number));
  const productOfRun = new Map((runs ?? []).map((r) => [r.id as string, nameOf.get(r.product_id as string) ?? ""]));

  const [{ data: rows }, accounts] = await Promise.all([
    productOfRun.size
      ? supabase
          .from("run_results")
          .select("run_id, keyword, reach_score, usual_score, usual_views, label, copyable, creator_fit, account_type, creator_why, relevance, videos(*)")
          .in("run_id", [...productOfRun.keys()])
          .in("label", ["breakout", "strong"])
          .limit(600)
      : Promise.resolve({ data: [] }),
    Promise.all(((tracked ?? []) as { platform: Platform; handle: string }[]).map((a) => loadAccount(a.platform, a.handle, now))),
  ]);

  const fromRuns = ((rows ?? []) as unknown as (ResultRow & { run_id: string })[]).flatMap((r): ProductFeedItem[] => {
    const video = videoFromResultRow(r);
    return video && !isBroader(video) && recent(video, PRODUCT_DAYS) ? [{ video, from: { product: productOfRun.get(r.run_id) ?? "" } }] : [];
  });
  const fromAccounts = accounts.flatMap((a) =>
    a.videos.filter((v) => v.label !== "normal" && recent(v, TRACKED_DAYS)).map((video): ProductFeedItem => ({ video, from: { account: a.handle } })),
  );

  const score = bestOrder(null, null);
  const seen = new Set<number>();
  const perCreator = new Map<string, number>();
  const items = [...fromRuns, ...fromAccounts]
    .filter(({ video: v }) => v.dbId !== undefined && !disliked.has(v.dbId))
    .sort((a, b) => score(b.video) - score(a.video))
    .filter(({ video: v }) => {
      if (seen.has(v.dbId!)) return false;
      seen.add(v.dbId!);
      const key = `${v.platform}:${v.creatorHandle}`;
      const n = perCreator.get(key) ?? 0;
      perCreator.set(key, n + 1);
      return n < PER_CREATOR;
    })
    .slice(0, FEED_SIZE);
  return { items, lastSearched: (runs?.[0]?.created_at as string | undefined) ?? null };
}
