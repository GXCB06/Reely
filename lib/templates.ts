// Clip templates (v0.4 round 4): ready-made formulas with timed shots and blanks to fill in, used in the Content Canvas.
// Written by us, not copied from anyone's clip. The words live in messages/*.json (`templates.items.{id}`); this file holds
// the structure and the maths behind "does this formula work on MY channel?". Pure (client and server).
import type { HookType, PostFormat } from "@/lib/account-analysis";
import type { BEAT_LABELS } from "@/lib/ai/schemas";
import type { CanvasContent, CanvasFormat } from "@/lib/canvas";
import type { VideoLook } from "@/lib/video-prompts";

type BeatLabel = (typeof BEAT_LABELS)[number];

/** The shelves on the templates page, in order. */
export const COLLECTIONS = ["sell", "review", "story", "teach", "noFace", "ai"] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** The blanks a template can have. Their labels and examples are in `templates.fills`. */
export const FILL_KEYS = ["customer", "pain", "feature", "result", "oldWay", "question", "downside", "story", "myth", "task", "reasons", "whatIf"] as const;
export type FillKey = (typeof FILL_KEYS)[number];
export const FILL_MAX = 160;
/** Only the founder knows these: left empty, the script shows a [placeholder] instead of something made up. */
export const TRUE_ONLY: ReadonlySet<FillKey> = new Set(["result", "story", "downside"]);

export type Template = {
  id: string;
  collections: Collection[];
  /** The canvas format it is written in: a script, or AI video prompts in `look`. */
  format: Extract<CanvasFormat, "script" | "demo" | "shopReview" | "video">;
  look?: VideoLook;
  /** How My channels tags posts like this one. Null when the tags have no match (videos made by AI). */
  tag: { format: PostFormat; hook: HookType } | null;
  beats: { label: BeatLabel; seconds: number }[];
  fills: FillKey[];
};

const beats = (...list: [BeatLabel, number][]) => list.map(([label, seconds]) => ({ label, seconds }));

export const TEMPLATES: Template[] = [
  { id: "painFix", collections: ["sell"], format: "demo", tag: { format: "productShowcase", hook: "pain" }, beats: beats(["pain", 4], ["feature", 8], ["result", 7], ["cta", 4]), fills: ["pain", "feature", "result"] },
  { id: "resultFirst", collections: ["sell", "noFace"], format: "demo", tag: { format: "screenDemo", hook: "boldClaim" }, beats: beats(["result", 4], ["pain", 5], ["demo", 11], ["cta", 4]), fills: ["result", "pain"] },
  { id: "threeReasons", collections: ["sell"], format: "script", tag: { format: "talkingHead", hook: "boldClaim" }, beats: beats(["hook", 4], ["feature", 7], ["feature", 7], ["feature", 7], ["cta", 4]), fills: ["customer", "reasons"] },
  { id: "oldVsNew", collections: ["sell", "review", "noFace"], format: "demo", tag: { format: "productShowcase", hook: "question" }, beats: beats(["hook", 3], ["pain", 8], ["demo", 8], ["payoff", 5], ["cta", 4]), fills: ["oldWay", "feature"] },
  { id: "honestReview", collections: ["review"], format: "shopReview", tag: { format: "review", hook: "boldClaim" }, beats: beats(["hook", 4], ["proof", 9], ["proof", 7], ["takeaway", 7], ["cta", 4]), fills: ["feature", "downside", "customer"] },
  { id: "unboxing", collections: ["review", "noFace"], format: "shopReview", tag: { format: "review", hook: "other" }, beats: beats(["hook", 3], ["setup", 6], ["demo", 10], ["proof", 6], ["cta", 4]), fills: ["feature"] },
  { id: "answerComment", collections: ["review", "teach"], format: "script", tag: { format: "talkingHead", hook: "question" }, beats: beats(["hook", 4], ["demo", 11], ["proof", 6], ["cta", 4]), fills: ["question"] },
  { id: "founderStory", collections: ["story"], format: "script", tag: { format: "talkingHead", hook: "pain" }, beats: beats(["hook", 4], ["story", 11], ["payoff", 9], ["cta", 4]), fills: ["story", "customer"] },
  { id: "behindDay", collections: ["story", "noFace"], format: "script", tag: { format: "behindScenes", hook: "pov" }, beats: beats(["hook", 3], ["story", 7], ["story", 7], ["payoff", 6], ["cta", 3]), fills: ["feature"] },
  { id: "povSkit", collections: ["story"], format: "script", tag: { format: "skit", hook: "pov" }, beats: beats(["hook", 3], ["pain", 8], ["feature", 8], ["payoff", 6], ["cta", 3]), fills: ["customer", "pain"] },
  { id: "threeSteps", collections: ["teach", "noFace"], format: "script", tag: { format: "tutorial", hook: "howTo" }, beats: beats(["hook", 3], ["demo", 7], ["demo", 7], ["demo", 7], ["cta", 4]), fills: ["task"] },
  { id: "myth", collections: ["teach"], format: "script", tag: { format: "talkingHead", hook: "boldClaim" }, beats: beats(["hook", 4], ["setup", 6], ["takeaway", 11], ["cta", 4]), fills: ["myth"] },
  { id: "textSlides", collections: ["teach", "noFace"], format: "script", tag: { format: "textSlides", hook: "question" }, beats: beats(["hook", 3], ["pain", 5], ["takeaway", 5], ["takeaway", 5], ["cta", 4]), fills: ["question"] },
  { id: "stickman", collections: ["ai", "story", "noFace"], format: "video", look: "drawn", tag: null, beats: beats(["hook", 5], ["pain", 7], ["payoff", 7], ["cta", 5]), fills: ["customer", "pain"] },
  { id: "blockStory", collections: ["ai", "sell", "noFace"], format: "video", look: "blocks3d", tag: null, beats: beats(["hook", 5], ["pain", 6], ["feature", 7], ["payoff", 6], ["cta", 5]), fills: ["pain", "feature"] },
  { id: "whatIf", collections: ["ai", "teach", "noFace"], format: "video", look: "simulation", tag: null, beats: beats(["hook", 4], ["setup", 7], ["payoff", 7], ["takeaway", 6], ["cta", 5]), fills: ["whatIf"] },
];

export const templateById = (id: string): Template | null => TEMPLATES.find((t) => t.id === id) ?? null;
export const inCollection = (c: Collection | null) => TEMPLATES.filter((t) => !c || t.collections.includes(c));
export const isCollection = (v: unknown): v is Collection => COLLECTIONS.includes(v as Collection);
export const templateSeconds = (t: Pick<Template, "beats">) => t.beats.reduce((n, b) => n + b.seconds, 0);

/** Each beat with the second it starts at and ends at. */
export function timed(t: Pick<Template, "beats">): { label: BeatLabel; seconds: number; from: number; to: number }[] {
  let at = 0;
  return t.beats.map((b) => {
    const from = at;
    at += b.seconds;
    return { ...b, from, to: at };
  });
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// ---------- On a canvas ----------

/** The template a canvas uses, with the blanks the founder filled in. */
export type TemplateInput = { id: string; fills: Partial<Record<FillKey, string>> };

/** A stored or submitted template, checked: unknown templates and blanks are dropped, long answers cut. */
export function parseTemplate(raw: unknown): TemplateInput | null {
  const r = (raw ?? {}) as { id?: unknown; fills?: unknown };
  const t = typeof r.id === "string" ? templateById(r.id) : null;
  if (!t) return null;
  const given = (r.fills && typeof r.fills === "object" ? r.fills : {}) as Record<string, unknown>;
  const fills = Object.fromEntries(
    t.fills.flatMap((k) => {
      const v = given[k];
      return typeof v === "string" && v.trim() ? [[k, v.trim().slice(0, FILL_MAX)]] : [];
    }),
  );
  return { id: t.id, fills };
}

/** A line split into words and blanks ("{pain}"), so a page can show the blanks as blanks. */
export type Piece = { text: string } | { fill: FillKey | "product" };
export function pieces(line: string): Piece[] {
  return line
    .split(/(\{[a-zA-Z]+\})/)
    .filter(Boolean)
    .map((p) => (/^\{[a-zA-Z]+\}$/.test(p) ? { fill: p.slice(1, -1) as FillKey | "product" } : { text: p }));
}

/** What the canvas prompt reads: the template in the user's language. */
export type TemplateBrief = {
  name: string;
  beats: { label: BeatLabel; from: number; to: number; film: string; say: string }[];
  fills: { key: FillKey; label: string; value: string | null }[];
};

/**
 * A script or video plan written from a template keeps the template's timing (and a script its beat names), whatever the
 * AI wrote; a version with another number of beats is left alone.
 */
export function keepTiming(c: CanvasContent, t: Pick<TemplateBrief, "beats">): CanvasContent {
  if (c.format === "video") {
    return c.shots.length === t.beats.length ? { ...c, shots: c.shots.map((s, i) => ({ ...s, seconds: t.beats[i].to - t.beats[i].from })) } : c;
  }
  if (!("beats" in c) || c.beats.length !== t.beats.length) return c;
  return { ...c, durationSeconds: t.beats.at(-1)!.to, beats: c.beats.map((b, i) => ({ ...b, label: t.beats[i].label, time: clock(t.beats[i].from) })) };
}

// ---------- Does it work on my channel? ----------

/** Fewer posts than this say nothing. */
export const EVIDENCE_MIN = 3;

/** One of the founder's own posts: its tag and its views ÷ that channel's usual. */
export type TaggedPost = { videoId: number; x: number; format: PostFormat; hook: HookType };
/** A posted clip that was written with a template. */
export type MadePost = { videoId: number; x: number; template: string };

/**
 * How a template does on the founder's own channels. `made`: posts written with this very template (even one counts, it is
 * the real thing). Otherwise posts of the same kind: same format and opening if there are enough, else the same format.
 */
export type Evidence = { basis: "made" | "formatHook" | "format"; posts: number; medianX: number; videoIds: number[] };

const medianOf = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function evidenceFor(t: Pick<Template, "id" | "tag">, posts: TaggedPost[], made: MadePost[]): Evidence | null {
  const sum = (basis: Evidence["basis"], list: { videoId: number; x: number }[]): Evidence => ({
    basis,
    posts: list.length,
    medianX: medianOf(list.map((p) => p.x)),
    videoIds: [...list].sort((a, b) => b.x - a.x).slice(0, 4).map((p) => p.videoId),
  });
  const own = made.filter((p) => p.template === t.id);
  if (own.length) return sum("made", own);
  if (!t.tag) return null;
  const sameFormat = posts.filter((p) => p.format === t.tag!.format);
  const sameBoth = sameFormat.filter((p) => p.hook === t.tag!.hook);
  if (sameBoth.length >= EVIDENCE_MIN) return sum("formatHook", sameBoth);
  return sameFormat.length >= EVIDENCE_MIN ? sum("format", sameFormat) : null;
}

/** Above the channel's usual by enough to say so; the same amount under it is "below your usual". */
export const WORKS_AT = 1.2;
export const worksFor = (e: Evidence | null): "works" | "usual" | "below" | null =>
  !e ? null : e.medianX >= WORKS_AT ? "works" : e.medianX <= 1 / WORKS_AT ? "below" : "usual";

/** What already works for the founder first, the rest in the order written. */
export function rankTemplates(list: Template[], evidence: ReadonlyMap<string, Evidence>): Template[] {
  const score = (t: Template) => {
    const e = evidence.get(t.id) ?? null;
    return worksFor(e) === "works" ? e!.medianX : 0;
  };
  return [...list].sort((a, b) => score(b) - score(a));
}
