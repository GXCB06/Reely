import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import en from "../messages/en.json";
import th from "../messages/th.json";
import { canvasPrompt } from "./ai/tasks";
import { type CanvasContent, parseInputs } from "./canvas";
import { COLLECTIONS, evidenceFor, inCollection, keepTiming, parseTemplate, pieces, rankTemplates, type TaggedPost, type TemplateBrief, templateSeconds, TEMPLATES, worksFor } from "./templates";

const post = (videoId: number, x: number, format: TaggedPost["format"], hook: TaggedPost["hook"]): TaggedPost => ({ videoId, x, format, hook });

describe("clip templates", () => {
  it("has words for every beat in both languages, and uses only its own blanks", () => {
    for (const m of [th, en]) {
      const items = m.templates.items as Record<string, { name: string; why: string; beats: { film: string; say: string }[] }>;
      expect(Object.keys(items).sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
      for (const t of TEMPLATES) {
        expect(items[t.id].beats.length, t.id).toBe(t.beats.length);
        const used = items[t.id].beats.flatMap((b) => [...pieces(b.film), ...pieces(b.say)]).flatMap((p) => ("fill" in p ? [p.fill] : []));
        expect([...new Set(used)].filter((f) => f !== "product").sort(), t.id).toEqual([...t.fills].sort());
        for (const f of t.fills) expect(m.templates.fills[f].label).toBeTruthy();
      }
    }
  });

  it("fits a short video and fills every collection", () => {
    for (const t of TEMPLATES) {
      expect(templateSeconds(t)).toBeGreaterThanOrEqual(20);
      expect(templateSeconds(t)).toBeLessThanOrEqual(35);
      // The canvas schemas: scripts have 3-7 beats, video shots run 3-8 seconds.
      expect(t.beats.length).toBeGreaterThanOrEqual(3);
      if (t.format === "video") expect(t.look && t.beats.every((b) => b.seconds >= 3 && b.seconds <= 8)).toBe(true);
    }
    for (const c of COLLECTIONS) expect(inCollection(c).length).toBeGreaterThanOrEqual(3);
  });

  it("stores only known templates and their own blanks", () => {
    expect(parseTemplate({ id: "nope" })).toBeNull();
    expect(parseTemplate({ id: "myth", fills: { myth: "  ร้านเล็กไม่ต้องทำบัญชี ", pain: "x", myth2: 3 } })).toEqual({ id: "myth", fills: { myth: "ร้านเล็กไม่ต้องทำบัญชี" } });
    expect(parseInputs({ clips: [], note: "", template: { id: "myth", fills: {} } }).template).toEqual({ id: "myth", fills: {} });
    expect(parseInputs({ clips: [], note: "" })).not.toHaveProperty("template");
  });

  it("says how a template does on the founder's channel, and never from too few posts", () => {
    const t = { id: "founderStory", tag: { format: "talkingHead", hook: "pain" } } as const;
    const two = [post(1, 3, "talkingHead", "pain"), post(2, 1, "talkingHead", "pain")];
    expect(evidenceFor(t, two, [])).toBeNull();
    const four = [...two, post(3, 2, "talkingHead", "question"), post(4, 9, "skit", "pain")];
    expect(evidenceFor(t, four, [])).toEqual({ basis: "format", posts: 3, medianX: 2, videoIds: [1, 3, 2] });
    expect(evidenceFor(t, [...four, post(5, 5, "talkingHead", "pain")], [])).toMatchObject({ basis: "formatHook", posts: 3, medianX: 3 });
    // A clip really made with the template beats everything else.
    expect(evidenceFor(t, four, [{ videoId: 8, x: 0.5, template: "founderStory" }])).toMatchObject({ basis: "made", posts: 1, medianX: 0.5 });
    expect(evidenceFor({ id: "stickman", tag: null }, four, [])).toBeNull();
    expect([2, 1, 0.5].map((medianX) => worksFor({ basis: "format", posts: 3, medianX, videoIds: [] }))).toEqual(["works", "usual", "below"]);
  });

  it("puts what works first and keeps the rest in order", () => {
    const e = (medianX: number) => ({ basis: "format" as const, posts: 3, medianX, videoIds: [] });
    const ids = rankTemplates(TEMPLATES, new Map([["myth", e(2)], ["povSkit", e(3)], ["painFix", e(0.4)]])).map((t) => t.id);
    expect(ids.slice(0, 3)).toEqual(["povSkit", "myth", "painFix"]);
  });

  it("gives the prompt the shots and blanks, and keeps the timing", () => {
    const template: TemplateBrief = {
      name: "Myth",
      beats: [
        { label: "hook", from: 0, to: 4, film: "to camera", say: "Many think {myth}" },
        { label: "setup", from: 4, to: 10, film: "x", say: "y" },
        { label: "cta", from: 10, to: 14, film: "x", say: "z" },
      ],
      fills: [{ key: "myth", label: "What people get wrong", value: null }],
    };
    const base = { refs: [], product: { name: "X", url: null, description: null, audience: null }, goal: "startup" as const, note: "", page: null, instructions: "", locale: "th", template };
    const p = canvasPrompt({ ...base, format: "script" });
    expect(p).toContain("Exactly 3 beats");
    expect(p).toContain("{myth} (What people get wrong): not given");
    expect(p).not.toContain("Beats in order");
    expect(canvasPrompt({ ...base, format: "hooks" })).not.toContain("Exactly 3 beats");
    // A video made from a script follows the script instead.
    expect(canvasPrompt({ ...base, format: "video", video: { look: "drawn", from: { format: "script" } } })).not.toContain("Exactly 3 beats");

    const beat = { label: "demo" as const, time: "0:09", voiceover: "a", onScreen: "", visual: "", from: "" };
    const script = { format: "script", title: "t", durationSeconds: 50, beats: [beat, beat, beat], caption: "", hashtags: [], borrowed: "" } as CanvasContent;
    expect(keepTiming(script, template)).toMatchObject({ durationSeconds: 14, beats: [{ label: "hook", time: "0:00" }, { label: "setup", time: "0:04" }, { label: "cta", time: "0:10" }] });
    expect(keepTiming({ ...script, beats: [beat] } as CanvasContent, template)).toMatchObject({ durationSeconds: 50 });
  });
});
