import { describe, expect, it } from "vitest";
import type { NormalizedVideo } from "./adapters/types";
import { bestOfSearch, CLAIM_MS, FEED_QUERIES, type FeedRating, isFeedTab, isFeedTopic, MAX_ATTEMPTS, nextStep, pickCandidates, pickItems } from "./feed";

const NOW = new Date("2026-12-13T05:00:00Z").getTime();
let n = 0;
/** A different word per clip: clips with the same caption count as copies. */
const word = (i: number) => String(i).replace(/\d/g, (d) => "กขคงจชดตทน"[Number(d)]);
const clip = (over: Partial<NormalizedVideo> = {}): NormalizedVideo => ({
  platform: "tiktok",
  platformVideoId: String(++n),
  url: "https://example.test",
  thumbnailUrl: null,
  caption: `ไอเดียขายของหน้าร้าน ${word(n)}`,
  creatorHandle: `creator${n}`,
  creatorName: null,
  creatorFollowers: 10_000,
  views: 100_000,
  likes: 5_000,
  comments: 100,
  shares: 100,
  saves: 100,
  durationSeconds: 20,
  publishedAt: new Date(NOW - 3 * 864e5).toISOString(),
  country: "TH",
  hasShop: false,
  sound: null,
  ...over,
});

describe("pickCandidates", () => {
  it("keeps only new clips with real views", () => {
    const ok = clip();
    const picked = pickCandidates(
      [ok, clip({ views: 4_000 }), clip({ publishedAt: new Date(NOW - 30 * 864e5).toISOString() }), clip({ publishedAt: null }), clip({ creatorFollowers: 5 })],
      "trending",
      NOW,
    );
    expect(picked).toEqual([ok]);
  });

  it("drops repeats and keeps at most 2 clips per account", () => {
    const a = clip({ creatorHandle: "same" });
    const picked = pickCandidates([a, { ...a }, clip({ creatorHandle: "same" }), clip({ creatorHandle: "same" })], "trending", NOW);
    expect(picked).toHaveLength(2);
    expect(new Set(picked.map((v) => v.platformVideoId)).size).toBe(2);
  });

  it("keeps room for Thai clips when bigger foreign ones would fill the list", () => {
    const thai = Array.from({ length: 10 }, () => clip());
    const english = Array.from({ length: 10 }, (_, i) => clip({ caption: `Packing orders for my small business ${"abcdefghij"[i]}`, views: 5_000_000 }));
    const picked = pickCandidates([...english, ...thai], "trending", NOW, 10);
    expect(picked).toHaveLength(10);
    expect(picked.filter((v) => v.caption.startsWith("ไอเดีย"))).toHaveLength(6);
  });

  it("fills up with the other language when there are few Thai clips", () => {
    const english = Array.from({ length: 10 }, (_, i) => clip({ caption: `Packing orders for my small business ${"abcdefghij"[i]}` }));
    expect(pickCandidates([clip(), ...english], "trending", NOW, 8)).toHaveLength(8);
    expect(pickCandidates([...Array.from({ length: 10 }, () => clip()), english[0]], "trending", NOW, 8)).toHaveLength(8);
  });
});

describe("pickCandidates: what Thai sellers can use", () => {
  const en = "Packing orders for my small business today";

  it("asks fewer views of Thai clips", () => {
    expect(pickCandidates([clip({ views: 8_000 }), clip({ caption: en, views: 8_000 })], "trending", NOW).map((v) => v.caption)).not.toContain(en);
    expect(pickCandidates([clip({ views: 8_000 })], "trending", NOW)).toHaveLength(1);
  });

  it("drops copies, other languages and captions that say nothing", () => {
    const copies = [clip({ caption: en }), clip({ caption: `${en} #fyp` })];
    expect(pickCandidates(copies, "trending", NOW)).toHaveLength(1);
    const unusable = [clip({ caption: "Part 2" }), clip({ caption: "Parte 1 #fyp" }), clip({ caption: "12 महीने चलने वाला LED बल्ब का Small Business #shortsfeed #smallbusiness #businessideas" }), clip({ caption: en, language: "de" })];
    expect(pickCandidates(unusable, "trending", NOW)).toEqual([]);
  });
});

describe("pickItems", () => {
  const ids = (list: number[], thai = true) => list.map((id) => ({ id, thai }));
  const rating = (fit: number, over: Partial<FeedRating> = {}): FeedRating => ({ fit, topic: "selling", th: "ถ่ายตอนแพ็กของ", en: "Film yourself packing", ...over });

  it("puts the best fit first, in order, and leaves out unusable, unrated and unexplained clips", () => {
    const items = pickItems(ids([1, 2, 3, 4, 5, 6]), [rating(1), rating(0), rating(2), null, rating(2, { th: " " }), rating(2, { topic: "story" })], "trending");
    expect(items.map((i) => i.videoId)).toEqual([3, 6, 1]);
    expect(items[1].topic).toBe("story");
    expect(items[0].use).toEqual({ th: "ถ่ายตอนแพ็กของ", en: "Film yourself packing" });
  });

  it("stops at the feed's size", () => {
    expect(pickItems(ids([1, 2, 3]), [rating(1), rating(1), rating(1)], "trending", 2)).toHaveLength(2);
  });

  it("keeps most places for Thai clips, and fills up with foreign ones when there are few", () => {
    const foreign = ids([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], false);
    const thai = ids([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    const topics = ["selling", "review", "story", "howto"] as const;
    const ratings = [...foreign, ...thai].map((c, i) => rating(c.thai ? 1 : 2, { topic: topics[i % 4] }));
    const items = pickItems([...foreign, ...thai], ratings, "trending", 10);
    expect(items.filter((i) => i.videoId > 10)).toHaveLength(6);
    expect(pickItems(foreign, ratings, "trending", 10)).toHaveLength(10);
  });

  it("lets no topic take more than half while others have clips", () => {
    const ratings = [...Array.from({ length: 8 }, () => rating(2, { topic: "story" })), rating(1), rating(1)];
    const items = pickItems(ids([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), ratings, "trending", 4);
    expect(items.map((i) => i.videoId)).toEqual([1, 2, 9, 10]);
  });
});

describe("AI styles", () => {
  it("takes only the biggest clips of each search, so styles stay mixed", () => {
    const found = Array.from({ length: 12 }, (_, i) => clip({ views: (i + 1) * 10_000 }));
    expect(bestOfSearch(found, "ai").map((v) => v.views)).toEqual([12, 11, 10, 9, 8, 7, 6, 5].map((x) => x * 10_000));
  });

  it("keeps clips for a month: a style lasts longer than a trend", () => {
    const old = clip({ publishedAt: new Date(NOW - 25 * 864e5).toISOString() });
    expect(pickCandidates([old], "ai", NOW)).toHaveLength(1);
    expect(pickCandidates([old], "trending", NOW)).toEqual([]);
  });

  it("shows the style's name when the AI gave one in both languages", () => {
    const base = { fit: 2, topic: "drawn" as const, th: "a", en: "b" };
    const items = pickItems([{ id: 1, thai: true }, { id: 2, thai: true }], [{ ...base, title: { th: "เรื่องผี · สติ๊กแมน", en: "Ghost story · stickman" } }, { ...base, title: { th: "", en: "x" } }], "ai");
    expect(items[0].title?.en).toBe("Ghost story · stickman");
    expect(items[1].title).toBeUndefined();
  });
});

describe("nextStep", () => {
  const at = (ms: number) => new Date(NOW - ms).toISOString();

  it("pays only when there is nothing yet, never while someone is on it", () => {
    expect(nextStep(null, NOW)).toBe("collect");
    expect(nextStep({ candidates: 0, rated: false, claimedAt: at(1_000), attempts: 1 }, NOW)).toBe("wait");
    expect(nextStep({ candidates: 40, rated: false, claimedAt: at(1_000), attempts: 1 }, NOW)).toBe("wait");
  });

  it("retries a failed AI step without paying again", () => {
    expect(nextStep({ candidates: 40, rated: false, claimedAt: at(CLAIM_MS + 1), attempts: MAX_ATTEMPTS }, NOW)).toBe("rate");
  });

  it("stops paying after a few empty tries, and does nothing once done", () => {
    expect(nextStep({ candidates: 0, rated: false, claimedAt: at(CLAIM_MS + 1), attempts: 1 }, NOW)).toBe("collect");
    expect(nextStep({ candidates: 0, rated: false, claimedAt: at(CLAIM_MS + 1), attempts: MAX_ATTEMPTS }, NOW)).toBe("done");
    expect(nextStep({ candidates: 40, rated: true, claimedAt: at(1_000), attempts: 1 }, NOW)).toBe("done");
  });
});

describe("cost and links", () => {
  it("costs at most 15 credits a day: one per TikTok search, plus the trending feed", () => {
    const tiktok = Object.values(FEED_QUERIES).flat().filter((q) => q.platform === "tiktok").length;
    expect(tiktok + 1).toBeLessThanOrEqual(15);
  });

  it("ignores unknown tabs and topics from the address bar", () => {
    expect(isFeedTab("products")).toBe(true);
    expect(isFeedTab("other")).toBe(false);
    expect(isFeedTopic(["selling"])).toBe(false);
  });
});
