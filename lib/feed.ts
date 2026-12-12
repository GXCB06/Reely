// The feed (/app/today): tabs, search phrases and picking rules. Pure, no server imports (tested directly).
import type { NormalizedVideo, SearchOrder, SearchRegion } from "./adapters/types";
import { captionLanguage } from "./region";
import { bestScore, labelFor, passesNoiseFilter, reachScore } from "./scoring";

/** Shared tabs, built once a day for everyone. The "products" tab is the user's own stored clips. */
export const TREND_KINDS = ["trending", "ai"] as const;
export type TrendKind = (typeof TREND_KINDS)[number];
export const FEED_TABS = [...TREND_KINDS, "products"] as const;
export type FeedTab = (typeof FEED_TABS)[number];
export const isTrendKind = (v: unknown): v is TrendKind => TREND_KINDS.includes(v as TrendKind);
export const isFeedTab = (v: unknown): v is FeedTab => FEED_TABS.includes(v as FeedTab);

/** What a clip can be borrowed for: the filter chips over the feed. */
export const FEED_TOPICS = ["selling", "review", "story", "howto", "trend"] as const;
export type FeedTopic = (typeof FEED_TOPICS)[number];
export const isFeedTopic = (v: unknown): v is FeedTopic => FEED_TOPICS.includes(v as FeedTopic);

export type FeedQuery = { platform: "tiktok" | "youtube"; text: string; region: SearchRegion; order: SearchOrder };

/**
 * What each tab searches (last 7 days). TikTok is 1 credit a phrase, YouTube is free. With TikTok's own trending feed
 * (1 credit, "trending" only) a full day costs 8 + 6 = 14 credits for everyone together.
 */
export const FEED_QUERIES: Record<TrendKind, FeedQuery[]> = {
  trending: [
    { platform: "tiktok", text: "ขายของออนไลน์", region: "th", order: "popular" },
    { platform: "tiktok", text: "เจ้าของธุรกิจ", region: "th", order: "popular" },
    { platform: "tiktok", text: "รีวิวของดีบอกต่อ", region: "th", order: "popular" },
    { platform: "tiktok", text: "เทรนด์ TikTok ล่าสุด", region: "th", order: "top" },
    { platform: "tiktok", text: "ไอเดียคอนเทนต์", region: "th", order: "top" },
    { platform: "tiktok", text: "small business", region: "global", order: "popular" },
    { platform: "tiktok", text: "marketing ideas", region: "global", order: "top" },
    { platform: "youtube", text: "ขายของออนไลน์", region: "th", order: "popular" },
    { platform: "youtube", text: "แม่ค้า", region: "th", order: "popular" },
    { platform: "youtube", text: "รีวิวสินค้า", region: "th", order: "popular" },
    { platform: "youtube", text: "small business", region: "global", order: "popular" },
  ],
  ai: [
    { platform: "tiktok", text: "คลิป AI", region: "th", order: "popular" },
    { platform: "tiktok", text: "สร้างวิดีโอด้วย AI", region: "th", order: "popular" },
    { platform: "tiktok", text: "โฆษณา AI", region: "th", order: "top" },
    { platform: "tiktok", text: "AI generated video", region: "global", order: "popular" },
    { platform: "tiktok", text: "AI ad made with AI", region: "global", order: "top" },
    { platform: "tiktok", text: "AI product commercial", region: "global", order: "popular" },
    { platform: "youtube", text: "คลิป AI", region: "th", order: "popular" },
    { platform: "youtube", text: "AI generated video", region: "global", order: "popular" },
  ],
};

/** "Trending now" means new: the trending feed also returns older clips. */
export const FEED_MAX_AGE_DAYS = 14;
export const FEED_MIN_VIEWS = 20_000;
/** Thai selling clips are smaller: in a week, most good ones never reach 20K (measured 2026-12-13). */
export const FEED_MIN_VIEWS_THAI = 5_000;
/** Clips the AI reads per tab, and how many it can keep. */
export const FEED_CANDIDATES = 48;
export const FEED_SIZE = 24;
const PER_CREATOR = 2;
/** At least this share of the clips is Thai, when there are enough: the users make content in Thai. */
const THAI_SHARE = 0.6;
/** No topic takes more than this share while others have clips (AI clips are mostly soap-style stories). */
const TOPIC_SHARE = 0.5;

/** "Part 2" says nothing the AI could turn into advice. */
const MIN_SUBSTANCE = 6;

const DAY = 864e5;

export const isThai = (v: { language?: string | null; caption: string }) => captionLanguage(v) === "th";

/** Thai or English, or too few words to tell: users can't follow a clip in another language. */
function readable(v: NormalizedVideo): boolean {
  const language = captionLanguage(v);
  if (language) return language === "th" || language === "en";
  // Without hashtags: English ones made a Hindi caption look Latin.
  const letters = v.caption.replace(/[#@]\S+/g, "").match(/\p{L}/gu) ?? [];
  return letters.filter((c) => /\p{Script=Latin}/u.test(c)).length >= letters.length * 0.7;
}

/** The caption without its part number and reach hashtags: what is left tells clips apart, and says what they are about. */
const substance = (caption: string) =>
  caption
    .toLowerCase()
    .replace(/#(fyp|foryou|foryoupage|viral|shorts?|reels?|trending)(?![\p{L}\p{M}\p{N}_])/gu, "")
    .replace(/(part|parte|ep|episode|ตอนที่|ตอน)[\s.:]*\d+/gu, "")
    .replace(/[^\p{L}\p{M}]/gu, "");

/** New, big enough and best first; at most 2 clips per account, mostly Thai, no copies and no captions that say nothing. */
export function pickCandidates<T extends NormalizedVideo>(videos: T[], now = Date.now(), size = FEED_CANDIDATES): T[] {
  const seen = new Set<string>();
  const perCreator = new Map<string, number>();
  const ranked = videos
    .filter((v) => passesNoiseFilter(v.views, v.creatorFollowers) && (v.views ?? 0) >= (isThai(v) ? FEED_MIN_VIEWS_THAI : FEED_MIN_VIEWS))
    .filter((v) => readable(v) && substance(v.caption).length >= MIN_SUBSTANCE)
    .filter((v) => v.publishedAt !== null && now - new Date(v.publishedAt).getTime() <= FEED_MAX_AGE_DAYS * DAY)
    .map((v) => {
      const label = labelFor(null, reachScore(v.views, v.creatorFollowers), { views: v.views, followers: v.creatorFollowers });
      return { v, score: bestScore({ ...v, label }) };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ v }) => v)
    .filter((v) => {
      const key = `${v.platform}:${v.platformVideoId}`;
      const text = substance(v.caption).slice(0, 60);
      if (seen.has(key) || seen.has(text)) return false;
      seen.add(key).add(text);
      const creator = `${v.platform}:${v.creatorHandle}`;
      const n = perCreator.get(creator) ?? 0;
      perCreator.set(creator, n + 1);
      return n < PER_CREATOR;
    });
  const thai = ranked.filter(isThai);
  const other = ranked.filter((v) => !isThai(v));
  const thaiCount = Math.min(thai.length, Math.max(Math.ceil(size * THAI_SHARE), size - other.length));
  const keep = new Set([...thai.slice(0, thaiCount), ...other.slice(0, size - thaiCount)]);
  return ranked.filter((v) => keep.has(v));
}

export type FeedRating = { fit: number; topic: FeedTopic; th: string; en: string };
export type FeedItem = { videoId: number; topic: FeedTopic; use: { th: string; en: string } };

/**
 * The clips the AI called usable: best fit first, then Thai, then the candidates' own order. Foreign clips and any one
 * topic are capped; clips over a cap only fill places nothing else can. A clip with no "how to use it" line is left out:
 * that line is the point of the feed.
 */
export function pickItems(clips: { id: number; thai: boolean }[], ratings: (FeedRating | null)[], size = FEED_SIZE): FeedItem[] {
  const ranked = clips
    .map(({ id, thai }, i) => ({ videoId: id, thai, i, r: ratings[i] ?? null }))
    .filter((x): x is { videoId: number; thai: boolean; i: number; r: FeedRating } => !!x.r && x.r.fit > 0 && !!x.r.th.trim() && !!x.r.en.trim())
    .sort((a, b) => b.r.fit - a.r.fit || Number(b.thai) - Number(a.thai) || a.i - b.i);
  const topics = new Map<FeedTopic, number>();
  let foreign = 0;
  const within: typeof ranked = [];
  const over: typeof ranked = [];
  for (const x of ranked) {
    const n = topics.get(x.r.topic) ?? 0;
    if (n >= size * TOPIC_SHARE || (!x.thai && foreign >= size * (1 - THAI_SHARE))) {
      over.push(x);
      continue;
    }
    topics.set(x.r.topic, n + 1);
    if (!x.thai) foreign++;
    within.push(x);
  }
  return [...within, ...over]
    .slice(0, size)
    .map(({ videoId, r }) => ({ videoId, topic: r.topic, use: { th: r.th.trim(), en: r.en.trim() } }));
}

/** A step someone started this long ago is dead (its function has stopped): another visitor may take over. */
export const CLAIM_MS = 3 * 60_000;
/** Collecting costs credits, so an empty day is tried at most this often; the AI step is free to try again. */
export const MAX_ATTEMPTS = 3;

export type FeedState = { candidates: number; rated: boolean; claimedAt: string; attempts: number } | null;

/** What a visit should do with today's row: pay for clips, only ask the AI, or nothing (done, or someone is on it). */
export function nextStep(state: FeedState, now = Date.now()): "collect" | "rate" | "wait" | "done" {
  if (!state) return "collect";
  if (state.rated) return "done";
  if (now - new Date(state.claimedAt).getTime() < CLAIM_MS) return "wait";
  if (state.candidates > 0) return "rate";
  return state.attempts < MAX_ATTEMPTS ? "collect" : "done";
}
