import { describe, expect, it } from "vitest";
import { orderForRecipe, resolveRecipe, typicalLength } from "./channel-recipe";

const post = (dbId: number, usual: number | null, durationSeconds: number | null) => ({ dbId, usual, durationSeconds });
const idea = (basedOn: string[]) => ({ title: "t", hook: "h", angle: "a", why: "w", basedOn });

describe("resolveRecipe", () => {
  const posts = [post(11, 5, 20), post(12, 2, 30), post(13, 0.5, 60)];

  it("keeps only points and ideas that cite a real post, in the page's order", () => {
    const r = resolveRecipe(
      {
        summary: "s",
        points: [
          { kind: "cta", point: "asks for a comment", posts: ["p2"] },
          { kind: "hook", point: "starts with a question", posts: ["P1", "P1", "P9"] },
          { kind: "look", point: "made up", posts: ["P7", "C1", ""] },
        ],
        ideas: [idea(["P1", "P3"]), idea(["P8"]), idea([])],
      },
      posts,
    );
    expect(r.points).toEqual([
      { kind: "hook", point: "starts with a question", videoIds: [11] },
      { kind: "cta", point: "asks for a comment", videoIds: [12] },
    ]);
    expect(r.ideas).toEqual([{ title: "t", hook: "h", angle: "a", why: "w", videoIds: [11, 13] }]);
    expect(r.postsRead).toBe(3);
    expect(r.hits).toBe(2);
  });

  it("lets the AI cite hits only, or the 5 biggest when there are fewer than 3", () => {
    const many = orderForRecipe([post(1, 0.5, 1), post(2, 3, 1), post(3, null, 1), post(4, 9, 1), post(5, 2, 1)]);
    expect(many.posts.map((p) => p.dbId)).toEqual([4, 2, 5, 1, 3]);
    expect(many.citable).toBe(3);
    expect(orderForRecipe([1, 2, 3, 4, 5, 6].map((i) => post(i, 1, 1))).citable).toBe(5);
    const r = resolveRecipe({ summary: "s", points: [], ideas: [idea(["P4"]), idea(["P4", "P3"])] }, many.posts, many.citable);
    expect(r.ideas.map((i) => i.videoIds)).toEqual([[5]]);
  });

  it("measures the typical length of hits and of the rest", () => {
    expect(typicalLength(posts)).toEqual({ hits: 25, others: 60 });
    expect(typicalLength([post(1, null, 15), post(2, 3, null)])).toEqual({ hits: null, others: 15 });
  });
});
