import { z } from "zod";
import { HOOK_TYPES, POST_FORMATS } from "@/lib/account-analysis";
import { RECIPE_KINDS } from "@/lib/channel-recipe";
import { FEED_TOPICS } from "@/lib/feed";
import { GOALS } from "@/lib/goals";

export const MAX_KEYWORDS = 5;

export const planSchema = z.object({
  keywords: z.array(z.string().min(2).max(80)).min(1).max(MAX_KEYWORDS),
  exclusions: z.array(z.string().min(2).max(40)).max(10),
});
export type ResearchPlan = z.infer<typeof planSchema>;

const goalField = z
  .enum(GOALS)
  .describe("What the user wants the clips for: sell (affiliate / TikTok Shop), shop (local business), startup (app or SaaS), brand (personal brand)");
const keywordText = z.string().min(2).max(80);
const keywordRegion = z.enum(["th", "global"]).describe("th = a Thai-language phrase; global = an English phrase");
const keywordEnglish = z.string().max(80).describe("The same phrase in natural English (for Instagram search)");
const competitorsField = z
  .array(z.string().min(1).max(40))
  .max(6)
  .describe("Brand names of direct competitors or similar products people search for (the saved list if given)");
const productFields = {
  productName: z.string().min(1).max(80).describe("The product or brand name; a short descriptive name if none is given"),
  whatItIs: z.string().max(300).describe("One sentence: what the product does"),
  audience: z.string().max(200).describe("Who it is for, a few words"),
};

/** Chat home: what Reely understood from the user's text, link and/or image, plus the search plan. */
export const understandingSchema = z.object({
  goal: goalField,
  reply: z.string().max(400),
  keywords: z
    .array(z.object({ text: keywordText, region: keywordRegion, english: keywordEnglish.optional() }))
    .min(1)
    .max(MAX_KEYWORDS),
  exclusions: z.array(z.string().min(2).max(40)).max(10),
  competitors: competitorsField,
  ...productFields,
});
export type Understanding = z.infer<typeof understandingSchema>;

/**
 * What the AI actually writes for a plan: only what Reely doesn't know yet, in the order the chat shows it (reply,
 * then keywords), so it streams in usefully and finishes sooner. A saved product skips its name, description and
 * audience (and competitors when saved); keywords get English versions only when Reels is on.
 */
export function planOutputSchema(o: { knownProduct: boolean; knownCompetitors: boolean; english: boolean }) {
  return z.object({
    goal: goalField,
    reply: z
      .string()
      .max(300)
      .describe("1-2 short sentences (max 30 words) to the user: what they want the clips for and what videos you will look for"),
    keywords: z
      .array(z.object({ text: keywordText, region: keywordRegion, ...(o.english ? { english: keywordEnglish } : {}) }))
      .min(1)
      .max(MAX_KEYWORDS),
    exclusions: z.array(z.string().min(2).max(40)).max(8),
    ...(o.knownCompetitors ? {} : { competitors: competitorsField }),
    ...(o.knownProduct ? {} : productFields),
  });
}

/** A plan while it streams in: any field may still be missing, keywords arrive one by one. */
export type PlanDraft = Partial<Omit<Understanding, "keywords">> & {
  keywords?: Partial<Understanding["keywords"][number]>[];
};

/** What /api/plan sends, one JSON object per line. */
export type PlanEvent =
  | { type: "draft"; plan: PlanDraft }
  | { type: "done"; understanding: Understanding & { source: "ai" | "sample" }; linkRead: boolean | null }
  | { type: "error" };

/** Run time: English versions of Thai keywords, for Instagram (when Reels was turned on after planning). */
export const englishKeywordsSchema = z.object({ english: z.array(z.string().max(80)) });

/**
 * Per search result: relevance to the user's product (0 unrelated, 1 same field, 2 on topic), how easily a small
 * business could film a similar clip with a phone (0 can't be copied, 1 needs production, 2 easy), and whether the
 * account is itself a similar product promoting itself.
 */
export const relevanceSchema = z.object({
  scores: z.array(
    z.object({
      i: z.number().int().min(0),
      score: z.number().int().min(0).max(2),
      copy: z.number().int().min(0).max(2),
      brand: z.boolean().describe("The account itself is a product, app or brand like the user's (or a named competitor) promoting itself"),
    }),
  ),
});

export const ACCOUNT_TYPES = ["brand", "creator", "media", "founder", "other"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Search: how well each ACCOUNT (not one clip) fits the product, judged from a few of its captions. */
export const creatorFitSchema = z.object({
  creators: z.array(
    z.object({
      i: z.number().int().min(0),
      fit: z.number().int().min(0).max(2).describe("2 in the product's field (incl. competitors), 1 same audience, 0 unrelated"),
      type: z.enum(ACCOUNT_TYPES),
      why: z.string().max(120).describe("What the account mostly posts, at most 10 words, in the user's language"),
    }),
  ),
});

/** Instagram accounts the AI knows for a product's category (checked by reading their reels; a made-up handle is free). */
export const igSuggestSchema = z.object({
  handles: z.array(z.string().max(40)).max(8).describe("Instagram usernames without @, most relevant first"),
});

/** Relevance test set (owner-only): a strict judge, separate from the search's own relevance check. */
export const judgeSchema = z.object({
  labels: z.array(
    z.object({
      i: z.number().int().min(0),
      label: z.number().int().min(0).max(2).describe("2 on target and adaptable, 1 same audience or adjacent topic, 0 off-topic"),
      reason: z.string().max(160).describe("Why, in at most 12 English words"),
    }),
  ),
});
export type Judged = z.infer<typeof judgeSchema>["labels"];

/** Results page: one "how you'd use this clip" line per top video. */
export const clipIdeasSchema = z.object({
  ideas: z.array(
    z.object({
      i: z.number().int().min(0),
      idea: z.string().describe("One sentence, max 25 words: what to borrow from this video and what to show for the user's product"),
    }),
  ),
});

/**
 * Results page follow-up: what the user typed under a research, answered from that research's clips. Reely only
 * answers about these results or proposes a new search (it is not an open-ended chat).
 */
/** Instagram account search: which found accounts likely post short videos in the product's field. */
export const accountPickSchema = z.object({
  keep: z.array(z.number().int().min(0)).max(8).describe("Line numbers of the accounts to keep, most promising first"),
});

export const FOLLOW_UP_KINDS = ["answer", "clips", "hooks", "script", "research"] as const;

export const followUpSchema = z.object({
  kind: z
    .enum(FOLLOW_UP_KINDS)
    .describe(
      "answer: a question about these clips; clips: show or pick clips; hooks: list opening lines; script: write a script from one clip; research: they want videos that are not here",
    ),
  reply: z.string().describe("1-4 short sentences in the user's language; cite clips by @handle and their numbers"),
  clips: z.array(z.number().int().min(0)).max(6).describe("Line numbers of the clips the reply is about (best first); up to 6 for kind=clips, else up to 3"),
  hooks: z
    .array(
      z.object({
        clip: z.number().int().min(0).describe("Line number of the clip"),
        hook: z.string().max(160).describe("Its opening line, copied word for word from that clip's caption or spoken hook"),
        hookType: z.string().max(30).describe("Short label in the user's language, e.g. question, bold claim, POV, problem callout, list"),
        format: z.string().max(30).describe("Short label in the user's language, e.g. talking head, demo, review, skit, tutorial"),
      }),
    )
    .max(5)
    .describe("kind=hooks only, best first; else empty"),
  scriptClip: z.number().int().min(-1).describe("kind=script: line number of the clip to adapt (-1 = the reference clip, or none)"),
  brief: z.string().max(400).describe("kind=research only: the new search brief in the user's language, else empty"),
});
export type FollowUp = z.infer<typeof followUpSchema>;

/** The parts a short video can have, for the real-hook breakdown. */
export const HOOK_BEATS = ["hook", "setup", "problem", "demo", "proof", "story", "twist", "payoff", "cta"] as const;

/** Video page, from the clip's timed transcript: the opening line as spoken, and the structure with timing. */
export const hookBreakdownSchema = z.object({
  hook: z.string().describe("The opening line exactly as spoken, copied from the transcript (what viewers hear first)"),
  hookTranslated: z.string().describe("The opening line in the user's language, or an empty string when it already is"),
  hookType: z.string().describe("Short label, e.g. question, bold claim, POV, problem callout, list, story, how-to, shock"),
  hookWhy: z.string().describe("1-2 sentences: why this opening stops the scroll"),
  beats: z
    .array(
      z.object({
        label: z.enum(HOOK_BEATS),
        start: z.number().min(0),
        end: z.number().min(0),
        summary: z.string().describe("What happens in this part, max 15 words"),
      }),
    )
    .min(2)
    .max(7),
  cta: z.string().describe("What the video asks viewers to do at the end, or 'none'"),
});
export type HookBreakdown = z.infer<typeof hookBreakdownSchema>;

/** Plan page: 7 days of posts, each borrowing from one reference clip. */
export const weekPlanSchema = z.object({
  days: z
    .array(
      z.object({
        day: z.number().int().min(1).max(7),
        i: z.number().int().min(0).describe("Line number of the reference clip"),
        title: z.string().describe("Max 10 words: what to post that day, as an action"),
        hook: z.string().describe("The opening line to say, max 14 words, new words (not copied)"),
        format: z.string().describe("Max 4 words, e.g. talking head, screen demo, skit, before/after"),
        why: z.string().describe("One sentence: why this works now, citing the reference clip's numbers"),
      }),
    )
    .min(5)
    .max(7),
});
export type WeekPlan = z.infer<typeof weekPlanSchema>;

export const videoAnalysisSchema = z.object({
  hook: z.string().describe("The opening line or on-screen hook, quoted or closely paraphrased from the caption"),
  hookType: z.string().describe("Short label, e.g. question, bold claim, POV, problem callout, list, story, how-to"),
  format: z.string().describe("e.g. talking head, screen demo, slideshow, skit, interview, before/after"),
  angle: z.string().describe("Why a viewer cares: the promise, fear or curiosity the video plays on"),
  cta: z.string().describe("What the video asks viewers to do, or 'none'"),
  whyItWorked: z.string().describe("2-3 sentences. A hypothesis, grounded in the numbers given"),
});
export type VideoAnalysis = z.infer<typeof videoAnalysisSchema>;

// The first 5 are the default structure; the rest are used by the goal structures (GOAL_BEATS in tasks.ts).
export const BEAT_LABELS = ["hook", "setup", "demo", "payoff", "cta", "pain", "feature", "result", "proof", "story", "offer", "takeaway"] as const;

export const scriptSchema = z.object({
  title: z.string().describe("Working title for the video, max 8 words"),
  durationSeconds: z.number().int().min(10).max(90),
  beats: z
    .array(
      z.object({
        label: z.enum(BEAT_LABELS),
        time: z.string().describe("Start time like 0:00"),
        voiceover: z.string().describe("What is said out loud"),
        onScreen: z.string().describe("Short on-screen text, or empty"),
        visual: z.string().describe("What the camera shows"),
      }),
    )
    .min(3)
    .max(6),
  caption: z.string().describe("Post caption, 1-2 sentences"),
  hashtags: z.array(z.string()).max(6),
  borrowed: z.string().describe("One sentence: what structure is borrowed from the original and what is new"),
});
export type Script = z.infer<typeof scriptSchema>;

/** A repeatable formula behind several winning videos ("Demo that kills a boring chore"). */
export const patternSchema = z.object({
  name: z.string().describe("Max 6 words, a memorable name for the formula"),
  why: z.string().describe("1-2 sentences: why it works, citing views, multipliers or saves of the examples"),
  hook: z.string().describe("A fill-in-the-blank opening line the user could say, max 14 words, e.g. 'Still ___ by hand? Watch this.'"),
  idea: z.string().describe("One sentence: a concrete video the user could shoot with this formula for THEIR product"),
  examples: z.array(z.number().int().min(0)).min(1).max(3).describe("Line numbers of the videos that use it"),
});

export const runSummarySchema = z.object({
  headline: z.string().describe("Max 10 words, e.g. 'Accounting software videos work on short-form.'"),
  highlight: z.string().describe("One word from the headline to emphasise"),
  summary: z.string().describe("One sentence about how many videos clearly beat their usual views"),
  takeaway: z.string().describe("2-3 sentences: the pattern behind the winners, citing @handles and numbers"),
  patterns: z.array(patternSchema).min(1).max(5),
});

/** Stored with the run: example line numbers replaced by video ids. */
export type Pattern = Omit<z.infer<typeof patternSchema>, "examples"> & { videoIds: number[] };
export type RunSummary = Omit<z.infer<typeof runSummarySchema>, "patterns"> & {
  patterns?: Pattern[];
  /** "How you'd use it" lines for the top videos, by video id. */
  ideas?: { videoId: number; idea: string }[];
  source: "ai" | "sample";
};

/** Feed: which trending clips a small business can borrow from, and how (both languages: the feed is shared). */
export const feedSchema = z.object({
  clips: z.array(
    z.object({
      i: z.number().int().min(0),
      fit: z.number().int().min(0).max(2).describe("2 easy to borrow for marketing, 1 possible, 0 no use or wrong tab"),
      topic: z.enum(FEED_TOPICS.trending),
      th: z.string().describe("Thai, max 18 words: how a marketer can borrow this clip's idea. Empty when fit is 0"),
      en: z.string().describe("The same line in English, max 16 words. Empty when fit is 0"),
    }),
  ),
});

/** Feed, AI-style tab: how each clip looks, a name for that style, and how a business can use it. */
export const feedStyleSchema = z.object({
  clips: z.array(
    z.object({
      i: z.number().int().min(0),
      fit: z.number().int().min(0).max(2).describe("2 clear made-not-filmed style worth copying, 1 possible, 0 filmed, gameplay or not a style"),
      topic: z.enum(FEED_TOPICS.ai),
      titleTh: z.string().describe("Thai, max 8 words: 'what it tells · how it looks'. Empty when fit is 0"),
      titleEn: z.string().describe("The same name in English, max 8 words. Empty when fit is 0"),
      th: z.string().describe("Thai, max 18 words: what a business could make in this style. Empty when fit is 0"),
      en: z.string().describe("The same line in English, max 16 words. Empty when fit is 0"),
    }),
  ),
});

/** Today page: 3-5 "post this today" ideas picked from new breakouts. */
export const todaySchema = z.object({
  ideas: z
    .array(
      z.object({
        i: z.number().int().min(0).describe("Line number of the video this idea comes from"),
        title: z.string().describe("Max 10 words: what to post today, as an action"),
        why: z.string().describe("1-2 sentences: why this video worked, citing its views, multiplier or saves"),
        hook: z.string().describe("An opening line the user could say, max 14 words"),
        angle: z.string().describe("One sentence: how to do it for the user's product"),
      }),
    )
    .min(1)
    .max(5),
});

/** Format explorer, step 1: what the format of one video is, and how to search for more of it. */
export const formatSchema = z.object({
  name: z.string().describe("Max 6 words, a memorable name for the format, e.g. 'Wizard cat typing at a computer'"),
  howTo: z.string().describe("1-2 sentences: how creators make this format"),
  keepSame: z.string().describe("What must stay the same for the format to be recognised (sound, visual, structure)"),
  makeYours: z.string().describe("What creators change to make it their own (topic, text, setting)"),
  whoFor: z
    .array(
      z.object({
        segment: z.enum(["b2b", "consumer", "local"]),
        idea: z.string().describe("One sentence: how this kind of business could use the format"),
      }),
    )
    .min(1)
    .max(3),
  searchPhrases: z.array(z.string().min(2).max(60)).min(1).max(2).describe("Short phrases people search to find this format"),
});
export type FormatDescription = z.infer<typeof formatSchema>;

/** Format explorer, step 2: which candidates really use the format, and the topics people applied it to. */
export const formatMatchSchema = z.object({
  scores: z.array(z.object({ i: z.number().int().min(0), score: z.number().int().min(0).max(2) })),
  topics: z
    .array(
      z.object({
        topic: z.string().describe("Max 5 words: the subject people applied the format to"),
        examples: z.array(z.number().int().min(0)).min(1).max(4),
      }),
    )
    .max(6),
});

/** Chat "Enhance": a rough line rewritten into a brief, plus which of the 4 parts it now covers. */
export const enhanceSchema = z.object({
  brief: z.string().max(1000).describe("The improved brief, 2-4 sentences, in the user's language"),
  covered: z.object({
    topic: z.boolean(),
    audience: z.boolean(),
    angle: z.boolean(),
    avoid: z.boolean(),
  }),
});
export type Enhanced = z.infer<typeof enhanceSchema>;

/** Content Canvas outputs (v0.3 Part A). `from` names the reference clip a part borrows from, so nothing is unsourced. */
const fromRef = z.string().describe("The @handle of the reference clip this borrows from, or empty when it is new");

export const canvasScriptSchema = z.object({
  title: z.string().describe("Working title for the video, max 8 words"),
  durationSeconds: z.number().int().min(10).max(90),
  beats: z
    .array(
      z.object({
        label: z.enum(BEAT_LABELS),
        time: z.string().describe("Start time like 0:00"),
        voiceover: z.string().describe("What is said out loud"),
        onScreen: z.string().describe("Short on-screen text, or empty"),
        visual: z.string().describe("What the camera shows"),
        from: fromRef,
      }),
    )
    .min(3)
    .max(7),
  caption: z.string().describe("Post caption, 1-2 sentences, without hashtags (they go in hashtags)"),
  hashtags: z.array(z.string()).max(6),
  borrowed: z.string().describe("One sentence: what is borrowed from which reference and what is new"),
});

export const canvasHooksSchema = z.object({
  hooks: z
    .array(
      z.object({
        line: z.string().describe("What is said in the first 1-2 seconds, max 12 words"),
        onScreen: z.string().describe("Short on-screen text for that moment"),
        why: z.string().describe("One line: why it stops the scroll"),
        from: fromRef,
      }),
    )
    .length(3),
});

export const canvasBriefSchema = z.object({
  title: z.string().describe("Working title for the video, max 8 words"),
  summary: z.string().describe("One or two sentences: the video the creator should make"),
  shots: z
    .array(
      z.object({
        shot: z.string().describe("What the camera shows"),
        line: z.string().describe("What is said, or empty"),
        note: z.string().describe("Direction for the creator, or empty"),
      }),
    )
    .min(3)
    .max(8),
  mustSay: z.array(z.string()).max(4).describe("Points the video must get across"),
  avoid: z.array(z.string()).max(4).describe("Things not to do or claim"),
  from: z.array(z.string()).max(6).describe("@handles of the reference clips used"),
});

export const canvasCaptionSchema = z.object({
  options: z
    .array(z.object({ caption: z.string().describe("1-2 sentences, without hashtags (they go in hashtags)"), hashtags: z.array(z.string()).max(6) }))
    .length(3),
});

/** "AI video prompts" (v0.4 round 3). The look and cast are added to every shot's prompt in lib/video-prompts.ts. */
export const canvasVideoSchema = z.object({
  title: z.string().describe("Working title for the video, max 8 words"),
  look: z.string().describe("English. The visual style of the whole video in one sentence: medium, colours, light, camera feel"),
  cast: z
    .string()
    .describe("English. The character or object that comes back in several shots, described so a tool draws it the same each time (age, clothes, colours). Empty when nothing repeats"),
  shots: z
    .array(
      z.object({
        source: z.enum(["ai", "real"]).describe("real = the founder must film or screen-record this one"),
        seconds: z.number().int().min(3).max(8),
        scene: z.string().describe("What happens in the shot, one short sentence; for a real shot, what to film or record"),
        prompt: z
          .string()
          .describe("English, 25-60 words, for an AI video tool: subject, one clear action, setting, camera move, light, ambient sound. Not the style or the 9:16 format. Empty for a real shot"),
        voiceover: z.string().describe("The line said over this shot, or empty"),
        onScreen: z.string().describe("Short text to add in the editing app, or empty"),
      }),
    )
    .min(3)
    .max(8),
  caption: z.string().describe("Post caption, 1-2 sentences, with no hashtags"),
});
export type CanvasVideo = z.infer<typeof canvasVideoSchema>;

export type CanvasScript = z.infer<typeof canvasScriptSchema>;
export type CanvasHooks = z.infer<typeof canvasHooksSchema>;
export type CanvasBrief = z.infer<typeof canvasBriefSchema>;
export type CanvasCaption = z.infer<typeof canvasCaptionSchema>;

/** "Analyse my channel" (v0.3 Part B2). Posts are cited by their labels (P3), watched clips by theirs (C2). */
const postLabels = z.array(z.string()).max(5).describe("Labels like P3 of the founder's posts this comes from");
export const channelAuditSchema = z.object({
  summary: z.string().describe("1-2 sentences: what works on this channel"),
  commonInHits: z.array(z.object({ point: z.string(), posts: postLabels })).min(1).max(5),
  weakPattern: z.array(z.object({ point: z.string(), posts: postLabels })).max(3),
  gaps: z
    .array(z.object({ point: z.string(), clips: z.array(z.string()).max(4).describe("Labels like C2 of the watched clips") }))
    .max(3),
  ideas: z
    .array(
      z.object({
        title: z.string().describe("Working title, max 8 words"),
        hook: z.string().describe("The opening line, max 12 words"),
        angle: z.string().describe("One sentence: what the video shows"),
        why: z.string().describe("One sentence: why it should work, from the cited posts or clips"),
        basedOn: z.array(z.string()).max(4).describe("Labels (P… or C…) it builds on"),
      }),
    )
    .length(5),
});
export type ChannelAuditOutput = z.infer<typeof channelAuditSchema>;

/** "Make clips like this channel": what works on someone else's account, and ideas for the user's product. */
export const channelRecipeSchema = z.object({
  summary: z.string().describe("1-2 sentences: what this channel does that gets more views than its usual"),
  points: z
    .array(
      z.object({
        kind: z
          .enum(RECIPE_KINDS)
          .describe("topic, hook (first line), format (how it unfolds), look (how it is shot or drawn), cta (what viewers are asked to do)"),
        point: z.string().describe("One sentence, concrete enough to copy"),
        posts: postLabels,
      }),
    )
    .min(2)
    .max(6),
  ideas: z
    .array(
      z.object({
        title: z.string().describe("Working title, max 8 words"),
        hook: z.string().describe("The opening line, max 12 words, new words: not the channel's own"),
        angle: z.string().describe("1-2 sentences: what to film or make, shot by shot in brief, for the user's product"),
        why: z.string().describe("One sentence: which of the channel's habits it borrows, from the cited posts"),
        basedOn: z.array(z.string()).min(1).max(3).describe("Labels (P…) of the posts it builds on"),
      }),
    )
    .length(5),
});
export type ChannelRecipeOutput = z.infer<typeof channelRecipeSchema>;

/** My channels charts: each post's format and hook type, from fixed lists (labels P1, P2… as in the audit). */
export const postTagsSchema = z.object({
  tags: z.array(
    z.object({
      post: z.string().describe("The post's label, e.g. P3"),
      format: z.enum(POST_FORMATS),
      hook: z.enum(HOOK_TYPES),
    }),
  ),
});
export type PostTagsOutput = z.infer<typeof postTagsSchema>;
