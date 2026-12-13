"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeCanvas } from "@/lib/ai/tasks";
import {
  CANVAS_FORMATS,
  CANVAS_PER_DAY,
  CANVAS_REFINES,
  type CanvasContent,
  INSTRUCTIONS_MAX,
  isScript,
  MAX_CLIPS,
  NOTE_MAX,
  parseInputs,
  SCRIPT_FORMATS,
  versionText,
} from "@/lib/canvas";
import { matchCandidates } from "@/lib/did-it-work";
import { MAIN_NODE, NODE_ID, nodeClips, outputNode, parseBoard } from "@/lib/canvas-board";
import { canvasRefs, loadCanvas } from "@/lib/canvas-data";
import { importClip } from "@/lib/clip-import";
import { parseClipLink } from "@/lib/clip-link";
import { recordEvent } from "@/lib/event-log";
import { EVENT_SOURCES } from "@/lib/events";
import { getFormat, loadFormatVideos } from "@/lib/formats";
import { readLink } from "@/lib/link-preview";
import { createClient } from "@/lib/supabase/server";
import { parseTemplate, templateById } from "@/lib/templates";
import { templateBrief } from "@/lib/templates-data";
import { cut } from "@/lib/utils";
import { VIDEO_LOOKS, type VideoLook } from "@/lib/video-prompts";

// Every action runs as the signed-in user: RLS keeps canvases and their versions to their owner.

const uuid = z.string().uuid();
const lang = z.enum(["th", "en"]);
const refresh = () => revalidatePath("/[locale]/app/canvas", "layout");

/** A new canvas for one of the user's products, optionally starting with some clips ("Open in canvas"). */
export async function createCanvasAction(productId: string, clipIds: number[] = []) {
  const parsed = z
    .object({ productId: uuid, clipIds: z.array(z.number().int().positive()).max(MAX_CLIPS) })
    .safeParse({ productId, clipIds });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("canvases")
    .insert({ product_id: parsed.data.productId, inputs: { clips: [...new Set(parsed.data.clipIds)], note: "", link: null } })
    .select("id")
    .single();
  refresh();
  return error || !data ? { ok: false as const } : { ok: true as const, id: data.id as string };
}

const templateInput = z.object({ id: z.string().max(40), fills: z.record(z.string().max(20), z.string().max(400)) });

/** "Use this formula for my product": a new canvas that follows a clip template, with its blanks filled in. */
export async function canvasFromTemplateAction(productId: string, template: { id: string; fills: Record<string, string> }, title: string) {
  const parsed = z.object({ productId: uuid, template: templateInput, title: z.string().trim().min(1).max(80) }).safeParse({ productId, template, title });
  const checked = parsed.success ? parseTemplate(parsed.data.template) : null;
  if (!parsed.success || !checked) return { ok: false as const };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("canvases")
    .insert({ product_id: parsed.data.productId, title: parsed.data.title, inputs: { clips: [], note: "", link: null, template: checked } })
    .select("id")
    .single();
  refresh();
  return error || !data ? { ok: false as const } : { ok: true as const, id: data.id as string, format: templateById(checked.id)!.format };
}

/** The blanks of a canvas's template, or null to stop using the template. */
export async function setTemplateAction(canvasId: string, template: { id: string; fills: Record<string, string> } | null) {
  const parsed = z.object({ canvasId: uuid, template: templateInput.nullable() }).safeParse({ canvasId, template });
  if (!parsed.success) return { ok: false as const };
  return { ok: await updateInputs(parsed.data.canvasId, (i) => ({ ...i, template: parsed.data.template && parseTemplate(parsed.data.template) })) };
}

/** "Use this formula" on an explored format: a new canvas with its example clips and how-to as the note. */
export async function canvasFromFormatAction(productId: string, seedVideoId: number) {
  const parsed = z.object({ productId: uuid, seedVideoId: z.number().int().positive() }).safeParse({ productId, seedVideoId });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const found = await getFormat(parsed.data.seedVideoId);
  if (!found) return { ok: false as const };
  const best = await loadFormatVideos(found.videoIds);
  const clips = [...new Set([found.seedVideoId, ...best.flatMap((v) => (v.dbId ? [v.dbId] : []))])].slice(0, 3);
  const { data, error } = await supabase
    .from("canvases")
    .insert({
      product_id: parsed.data.productId,
      title: cut(found.data.name, 80),
      inputs: { clips, note: cut([found.data.name, found.data.howTo, found.data.keepSame].filter(Boolean).join("\n"), NOTE_MAX), link: null },
    })
    .select("id")
    .single();
  refresh();
  return error || !data ? { ok: false as const } : { ok: true as const, id: data.id as string };
}

/** For "Add to canvas" on a clip: the user's recent canvases and their products (for "New canvas for …"). */
export async function listCanvasesAction() {
  const supabase = await createClient();
  const [{ data: canvases }, { data: products }] = await Promise.all([
    supabase.from("canvases").select("id, title, product_id, inputs").order("updated_at", { ascending: false }).limit(8),
    supabase.from("products").select("id, name").order("created_at"),
  ]);
  const nameOf = new Map((products ?? []).map((p) => [p.id as string, p.name as string]));
  return {
    canvases: (canvases ?? []).map((c) => ({
      id: c.id as string,
      title: c.title as string,
      product: nameOf.get(c.product_id as string) ?? "",
      clips: parseInputs(c.inputs).clips,
    })),
    products: (products ?? []).map((p) => ({ id: p.id as string, name: p.name as string })),
  };
}

/** "Add to canvas" from a clip card or video page: into an existing canvas, or a new one for a product. */
export async function addToCanvasAction(target: { canvasId: string } | { productId: string }, videoId: number, source: string) {
  const parsed = z
    .object({
      target: z.union([z.object({ canvasId: uuid }), z.object({ productId: uuid })]),
      videoId: z.number().int().positive(),
      source: z.enum(EVENT_SOURCES),
    })
    .safeParse({ target, videoId, source });
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const t = parsed.data.target;
  let canvasId: string;
  if ("canvasId" in t) {
    const supabase = await createClient();
    const { data } = await supabase.from("canvases").select("inputs").eq("id", t.canvasId).maybeSingle();
    if (!data) return { ok: false as const, error: "invalid" as const };
    if (parseInputs(data.inputs).clips.length >= MAX_CLIPS) return { ok: false as const, error: "full" as const };
    if (!(await updateInputs(t.canvasId, (i) => ({ ...i, clips: [...new Set([...i.clips, parsed.data.videoId])] })))) {
      return { ok: false as const, error: "invalid" as const };
    }
    canvasId = t.canvasId;
  } else {
    const res = await createCanvasAction(t.productId, [parsed.data.videoId]);
    if (!res.ok) return { ok: false as const, error: "invalid" as const };
    canvasId = res.id;
  }
  await recordEvent(await createClient(), { name: "canvas_add", source: parsed.data.source, props: { fresh: "productId" in t } });
  return { ok: true as const, id: canvasId };
}

/**
 * "Open in canvas" on a research: a new canvas for its product with the research's best 3 exact matches (the same
 * order as its best 10), ready to generate.
 */
export async function openInCanvasAction(runId: string) {
  if (!uuid.safeParse(runId).success) return { ok: false as const };
  const supabase = await createClient();
  const { data: run } = await supabase.from("research_runs").select("product_id").eq("id", runId).maybeSingle();
  if (!run?.product_id) return { ok: false as const };
  const { data: rows } = await supabase.from("run_results").select("video_id, relevance").eq("run_id", runId).order("rank").limit(40);
  const best = (rows ?? []).filter((r) => r.relevance !== 0 && r.relevance !== 1).slice(0, 3).map((r) => r.video_id as number);
  const res = await createCanvasAction(run.product_id as string, best);
  if (res.ok) await recordEvent(supabase, { name: "canvas_open", source: "research", props: { clips: best.length } });
  return res;
}

/** Reads, changes and writes a canvas's inputs (the user's own row only). */
async function updateInputs(canvasId: string, change: (inputs: ReturnType<typeof parseInputs>) => ReturnType<typeof parseInputs>) {
  const supabase = await createClient();
  const { data } = await supabase.from("canvases").select("inputs").eq("id", canvasId).maybeSingle();
  if (!data) return false;
  const { error } = await supabase
    .from("canvases")
    .update({ inputs: parseInputs(change(parseInputs(data.inputs))), updated_at: new Date().toISOString() })
    .eq("id", canvasId);
  refresh();
  return !error;
}

export async function addClipsAction(canvasId: string, ids: number[]) {
  const parsed = z.object({ canvasId: uuid, ids: z.array(z.number().int().positive()).min(1).max(MAX_CLIPS) }).safeParse({ canvasId, ids });
  if (!parsed.success) return { ok: false as const };
  const ok = await updateInputs(parsed.data.canvasId, (i) => ({ ...i, clips: [...new Set([...i.clips, ...parsed.data.ids])] }));
  return { ok };
}

export async function removeClipAction(canvasId: string, id: number) {
  const parsed = z.object({ canvasId: uuid, id: z.number().int().positive() }).safeParse({ canvasId, id });
  if (!parsed.success) return { ok: false as const };
  return { ok: await updateInputs(parsed.data.canvasId, (i) => ({ ...i, clips: i.clips.filter((c) => c !== parsed.data.id) })) };
}

/** A pasted TikTok / Instagram link: read like any pasted clip (cached 24 h, otherwise 1 credit), then added. */
export async function addClipLinkAction(canvasId: string, text: string) {
  const parsed = z.object({ canvasId: uuid, text: z.string().trim().min(8).max(400) }).safeParse({ canvasId, text });
  if (!parsed.success) return { ok: false as const, error: "badLink" as const };
  const link = parseClipLink(parsed.data.text);
  if (!link) return { ok: false as const, error: "badLink" as const };
  const res = await importClip(link);
  if (!res.ok) return { ok: false as const, error: res.error };
  return { ok: await updateInputs(parsed.data.canvasId, (i) => ({ ...i, clips: [...new Set([...i.clips, res.videoId])] })) };
}

/** The founder's note (the offer, what to avoid…) and an optional page to read. */
export async function setNoteAction(canvasId: string, note: string, link: string) {
  const parsed = z
    .object({ canvasId: uuid, note: z.string().max(NOTE_MAX), link: z.union([z.literal(""), z.string().trim().url().max(300)]) })
    .safeParse({ canvasId, note, link });
  if (!parsed.success) return { ok: false as const };
  return { ok: await updateInputs(parsed.data.canvasId, (i) => ({ ...i, note: parsed.data.note, link: parsed.data.link || null })) };
}

/** Switches "What works on my channel" on or off for this canvas's generations. */
export async function setUseMyChannelAction(canvasId: string, on: boolean) {
  const parsed = z.object({ canvasId: uuid, on: z.boolean() }).safeParse({ canvasId, on });
  if (!parsed.success) return { ok: false as const };
  return { ok: await updateInputs(parsed.data.canvasId, (i) => ({ ...i, useMyChannel: parsed.data.on })) };
}

export async function renameCanvasAction(canvasId: string, title: string) {
  const parsed = z.object({ canvasId: uuid, title: z.string().trim().max(80) }).safeParse({ canvasId, title });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const { error } = await supabase.from("canvases").update({ title: parsed.data.title }).eq("id", parsed.data.canvasId);
  refresh();
  return { ok: !error };
}

export async function deleteCanvasAction(canvasId: string) {
  if (!uuid.safeParse(canvasId).success) return { ok: false as const };
  const supabase = await createClient();
  const { error } = await supabase.from("canvases").delete().eq("id", canvasId);
  refresh();
  return { ok: !error };
}

/** True while the user has generations left today (rolling 24 h). */
async function underDailyCap(supabase: Awaited<ReturnType<typeof createClient>>) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase.from("canvas_outputs").select("id", { count: "exact", head: true }).gte("created_at", since);
  return (count ?? 0) < CANVAS_PER_DAY;
}

const generateInput = z.object({
  canvasId: uuid,
  format: z.enum(CANVAS_FORMATS),
  instructions: z.string().trim().max(INSTRUCTIONS_MAX),
  lang,
  refine: z.object({ outputId: uuid, kind: z.enum(CANVAS_REFINES) }).nullable(),
  nodeId: z.string().regex(NODE_ID).nullable(),
  video: z.object({ look: z.enum(VIDEO_LOOKS), fromOutputId: uuid.nullable() }).nullable(),
});

/**
 * One generation: the canvas's product, clips, note and page into one fixed format (one AI call, no credits), or a
 * one-tap rewrite of an earlier version. Every version is kept. On the board, `nodeId` runs one format node with its
 * own clips, and the new version hangs off that node (a rewrite stays on its original's node). `video` is for AI video
 * prompts: the look, and the script (or video version) they are made from.
 */
export async function generateAction(
  canvasId: string,
  format: string,
  instructions: string,
  locale: string,
  refine: { outputId: string; kind: string } | null = null,
  nodeId: string | null = null,
  video: { look: VideoLook; fromOutputId: string | null } | null = null,
) {
  const parsed = generateInput.safeParse({ canvasId, format, instructions, lang: locale, refine, nodeId, video });
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const supabase = await createClient();
  if (!(await underDailyCap(supabase))) return { ok: false as const, error: "limit" as const };
  const canvas = await loadCanvas(supabase, parsed.data.canvasId);
  if (!canvas) return { ok: false as const, error: "invalid" as const };
  const previous = parsed.data.refine ? canvas.outputs.find((o) => o.id === parsed.data.refine!.outputId) : null;
  if (parsed.data.refine && !previous) return { ok: false as const, error: "invalid" as const };
  const fromId = parsed.data.format === "video" ? parsed.data.video?.fromOutputId : null;
  const from = fromId ? canvas.outputs.find((o) => o.id === fromId) : null;
  if (fromId && !(from && (isScript(from.content) || from.content.format === "video"))) return { ok: false as const, error: "invalid" as const };

  const board = parseBoard(canvas.inputs.board, parsed.data.format);
  const source = previous ?? from;
  const node = source ? outputNode(board, source.id) : (parsed.data.nodeId ?? MAIN_NODE);
  const nodeDef = board.formats.find((f) => f.id === node);
  const allowed = nodeDef ? nodeClips(nodeDef, canvas.clips.map((c) => c.id)) : canvas.clips.map((c) => c.id);
  const clips = canvas.clips.filter((c) => allowed.includes(c.id));
  const [template, refs, page] = await Promise.all([
    canvas.inputs.template ? templateBrief(canvas.inputs.template, parsed.data.lang) : Promise.resolve(null),
    canvasRefs(supabase, clips, parsed.data.lang),
    canvas.inputs.link ? readLink(canvas.inputs.link) : Promise.resolve(null),
  ]);
  const content = await writeCanvas({
    format: previous ? previous.format : parsed.data.format,
    refs,
    product: canvas.product,
    goal: canvas.product.goal,
    note: canvas.inputs.note,
    page,
    instructions: parsed.data.instructions,
    locale: parsed.data.lang,
    refine: previous ? { kind: parsed.data.refine!.kind, previous: previous.content } : null,
    myChannel: canvas.inputs.useMyChannel ? canvas.myChannel : null,
    video: { look: parsed.data.video?.look ?? (previous?.content.format === "video" ? previous.content.style : "auto"), from: from?.content ?? null },
    template,
  });
  if (!content) return { ok: false as const, error: "failed" as const };

  const { data: inserted, error } = await supabase
    .from("canvas_outputs")
    .insert({
      canvas_id: canvas.id,
      format: content.format,
      instructions: parsed.data.instructions,
      refine: parsed.data.refine?.kind ?? null,
      content,
    })
    .select("id")
    .single();
  // Board: the new version hangs off the node that made it (the main node needs no entry).
  if (inserted && node !== MAIN_NODE) {
    await updateInputs(canvas.id, (i) => {
      const b = parseBoard(i.board, parsed.data.format);
      return { ...i, board: { ...b, outputs: { ...b.outputs, [inserted.id as string]: node } } };
    });
  }
  // The first titled version names an untitled canvas.
  const title = "title" in content ? content.title : null;
  await supabase
    .from("canvases")
    .update({ updated_at: new Date().toISOString(), ...(!canvas.title && title ? { title: title.slice(0, 80) } : {}) })
    .eq("id", canvas.id);
  if (!error) {
    await recordEvent(supabase, {
      name: "canvas_generate",
      source: "canvas",
      props: { format: content.format, refine: parsed.data.refine?.kind ?? null, clips: clips.length, board: node !== MAIN_NODE, ...(content.format === "video" ? { look: content.style, fromScript: !!from } : {}), template: canvas.inputs.template?.id ?? null },
    });
  }
  refresh();
  return error ? { ok: false as const, error: "failed" as const } : { ok: true as const };
}

/** Saves the board view (positions, format nodes and their clips), checked and trimmed like any stored board. */
export async function saveBoardAction(canvasId: string, board: unknown) {
  if (!uuid.safeParse(canvasId).success || JSON.stringify(board ?? null).length > 20_000) return { ok: false as const };
  return {
    ok: await updateInputs(canvasId, (i) => {
      const next = parseBoard(board, "script");
      // Which node made each version is the server's to record; the client never rewrites it. Versions of a removed
      // node move to the main node.
      const outputs = Object.fromEntries(Object.entries(parseBoard(i.board, "script").outputs).filter(([, n]) => next.formats.some((f) => f.id === n)));
      return { ...i, board: { ...next, outputs } };
    }),
  };
}

export async function voteOutputAction(outputId: string, vote: number | null) {
  const parsed = z.object({ outputId: uuid, vote: z.union([z.literal(1), z.literal(-1), z.null()]) }).safeParse({ outputId, vote });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const { error } = await supabase.from("canvas_outputs").update({ vote: parsed.data.vote }).eq("id", parsed.data.outputId);
  if (!error) await recordEvent(supabase, { name: "canvas_vote", source: "canvas", props: { vote: parsed.data.vote } });
  refresh();
  return { ok: !error };
}

/** A script version saved to Scripts, linked to the canvas (and to its first clip, so it also shows on that clip's page). */
export async function saveScriptAction(outputId: string, locale: string) {
  const parsed = z.object({ outputId: uuid, lang }).safeParse({ outputId, lang: locale });
  if (!parsed.success) return { ok: false as const };
  const supabase = await createClient();
  const { data: output } = await supabase.from("canvas_outputs").select("canvas_id, content").eq("id", parsed.data.outputId).maybeSingle();
  const content = output?.content as CanvasContent | undefined;
  if (!output || !content || !SCRIPT_FORMATS.has(content.format)) return { ok: false as const };
  const { data: canvas } = await supabase.from("canvases").select("product_id, inputs").eq("id", output.canvas_id).maybeSingle();
  if (!canvas) return { ok: false as const };
  const script: Partial<typeof content> = { ...content };
  delete script.format;
  const { error } = await supabase.from("scripts").insert({
    product_id: canvas.product_id,
    video_id: parseInputs(canvas.inputs).clips[0] ?? null,
    canvas_id: output.canvas_id,
    locale: parsed.data.lang,
    content: { ...script, source: "ai" },
  });
  if (!error) await recordEvent(supabase, { name: "canvas_save_script", source: "canvas", props: { format: content.format } });
  return { ok: !error };
}

/**
 * "I posted this": the posts on the product's own channels (My channels) that this version could have become, most
 * alike first. Reads the cache, so a post appears once its channel page has been opened since it went up.
 */
export async function postCandidatesAction(outputId: string) {
  if (!uuid.safeParse(outputId).success) return { ok: false as const };
  const supabase = await createClient();
  const { data: output } = await supabase.from("canvas_outputs").select("canvas_id, content, created_at").eq("id", outputId).maybeSingle();
  if (!output) return { ok: false as const };
  const { data: canvas } = await supabase.from("canvases").select("product_id").eq("id", output.canvas_id).maybeSingle();
  const { data: channels } = canvas ? await supabase.from("own_accounts").select("platform, handle").eq("product_id", canvas.product_id) : { data: [] };
  if (!channels?.length) return { ok: true as const, channels: 0, posts: [] };
  const since = new Date(Date.parse(output.created_at as string) - 864e5).toISOString();
  const { data: rows } = await supabase
    .from("videos")
    .select("id, platform, creator_handle, caption, published_at, views, thumbnail_url")
    .in("creator_handle", channels.map((c) => c.handle as string))
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(60);
  const mine = (rows ?? []).filter((r) => channels.some((c) => c.platform === r.platform && c.handle === r.creator_handle));
  const posts = matchCandidates(
    { text: versionText(output.content as CanvasContent), createdAt: output.created_at as string },
    mine.map((r) => ({
      id: r.id as number,
      caption: r.caption as string,
      publishedAt: (r.published_at as string | null) ?? null,
      views: (r.views as number | null) ?? null,
      handle: r.creator_handle as string,
      thumbnailUrl: (r.thumbnail_url as string | null) ?? null,
    })),
  ).slice(0, 8);
  return { ok: true as const, channels: channels.length, posts };
}

/** Links a version to the post made from it: one of the candidates, or a pasted TikTok / Reel link (rule 19). */
export async function markPostedAction(outputId: string, target: { videoId: number } | { link: string }, from: "canvas" | "other" = "canvas") {
  const parsed = z
    .object({ outputId: uuid, target: z.union([z.object({ videoId: z.number().int().positive() }), z.object({ link: z.string().trim().min(8).max(400) })]) })
    .safeParse({ outputId, target });
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  let videoId: number;
  if ("link" in parsed.data.target) {
    const link = parseClipLink(parsed.data.target.link);
    if (!link) return { ok: false as const, error: "badLink" as const };
    const res = await importClip(link);
    if (!res.ok) return { ok: false as const, error: res.error };
    videoId = res.videoId;
  } else videoId = parsed.data.target.videoId;
  const supabase = await createClient();
  const { error } = await supabase.from("canvas_outputs").update({ posted_video_id: videoId, posted_at: new Date().toISOString() }).eq("id", parsed.data.outputId);
  if (!error) {
    await recordEvent(supabase, { name: "post_linked", source: from === "other" ? "other" : "canvas", props: { pasted: "link" in parsed.data.target } });
  }
  revalidatePath("/[locale]/app", "layout");
  return error ? { ok: false as const, error: "invalid" as const } : { ok: true as const };
}

export async function unmarkPostedAction(outputId: string) {
  if (!uuid.safeParse(outputId).success) return { ok: false as const };
  const supabase = await createClient();
  const { error } = await supabase.from("canvas_outputs").update({ posted_video_id: null, posted_at: null }).eq("id", outputId);
  revalidatePath("/[locale]/app", "layout");
  return { ok: !error };
}
