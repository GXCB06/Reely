import { describe, expect, it } from "vitest";
import type { NormalizedVideo } from "./adapters/types";
import { CLAIM_MS, FEED_QUERIES, type FeedRating, isFeedTab, isFeedTopic, MAX_ATTEMPTS, nextStep, pickCandidates, pickItems } from "./feed";

const NOW = new Date("2026-12-13T05:00:00Z").getTime();
let n = 0;
const clip = (over: Partial<NormalizedVideo> = {}): NormalizedVideo => ({
  platform: "tiktok",
  platformVideoId: String(++n),
  url: "https://example.test",
  thumbnailUrl: null,
  caption: "ไอเดียขายของหน้าร้าน",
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
      [ok, clip({ views: 5_000 }), clip({ publishedAt: new Date(NOW - 30 * 864e5).toISOString() }), clip({ publishedAt: null }), clip({ creatorFollowers: 5 })],
      NOW,
    );
    expect(picked).toEqual([ok]);
  });

  it("drops repeats and keeps at most 2 clips per account", () => {
    const a = clip({ creatorHandle: "same" });
    const picked = pickCandidates([a, { ...a }, clip({ creatorHandle: "same" }), clip({ creatorHandle: "same" })], NOW);
    expect(picked).toHaveLength(2);
    expect(new Set(picked.map((v) => v.platformVideoId)).size).toBe(2);
  });

  it("keeps room for Thai clips when bigger foreign ones would fill the list", () => {
    const thai = Array.from({ length: 10 }, () => clip());
    const english = Array.from({ length: 10 }, () => clip({ caption: "Packing orders for my small business today", views: 5_000_000 }));
    const picked = pickCandidates([...english, ...thai], NOW, 10);
    expect(picked).toHaveLength(10);
    expect(picked.filter((v) => v.caption.startsWith("ไอเดีย"))).toHaveLength(6);
  });

  it("fills up with the other language when there are few Thai clips", () => {
    const english = Array.from({ length: 10 }, () => clip({ caption: "Packing orders for my small business today" }));
    expect(pickCandidates([clip(), ...english], NOW, 8)).toHaveLength(8);
    expect(pickCandidates([...Array.from({ length: 10 }, () => clip()), english[0]], NOW, 8)).toHaveLength(8);
  });
});

describe("pickItems", () => {
  const rating = (fit: number, over: Partial<FeedRating> = {}): FeedRating => ({ fit, topic: "selling", th: "ถ่ายตอนแพ็กของ", en: "Film yourself packing", ...over });

  it("puts the best fit first, in order, and leaves out unusable, unrated and unexplained clips", () => {
    const items = pickItems([1, 2, 3, 4, 5, 6], [rating(1), rating(0), rating(2), null, rating(2, { th: " " }), rating(2, { topic: "story" })]);
    expect(items.map((i) => i.videoId)).toEqual([3, 6, 1]);
    expect(items[1].topic).toBe("story");
    expect(items[0].use).toEqual({ th: "ถ่ายตอนแพ็กของ", en: "Film yourself packing" });
  });

  it("stops at the feed's size", () => {
    expect(pickItems([1, 2, 3], [rating(1), rating(1), rating(1)], 2)).toHaveLength(2);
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
