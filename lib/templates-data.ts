import "server-only";
import { getTranslations } from "next-intl/server";
import { multipliers, type PostTag } from "@/lib/account-analysis";
import { parseInputs } from "@/lib/canvas";
import { postedResults } from "@/lib/canvas-data";
import type { createClient } from "@/lib/supabase/server";
import { type Evidence, evidenceFor, type MadePost, type TaggedPost, templateById, type TemplateBrief, type TemplateInput, TEMPLATES, timed } from "@/lib/templates";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** A template's words: what to film and say in each beat, with blanks like {pain}. */
export type TemplateText = { name: string; why: string; beats: { film: string; say: string }[] };

/** The words of every template in one language (kept out of the browser bundle: only these pages need them). */
export async function templateTexts(locale: string): Promise<Record<string, TemplateText>> {
  const t = await getTranslations({ locale, namespace: "templates" });
  return t.raw("items") as Record<string, TemplateText>;
}

/** A canvas's template as its prompt reads it. */
export async function templateBrief(input: TemplateInput, locale: string): Promise<TemplateBrief | null> {
  const template = templateById(input.id);
  if (!template) return null;
  const [texts, t] = await Promise.all([templateTexts(locale), getTranslations({ locale, namespace: "templates.fills" })]);
  const text = texts[template.id];
  return {
    name: text.name,
    beats: timed(template).map((b, i) => ({ label: b.label, from: b.from, to: b.to, ...text.beats[i] })),
    fills: template.fills.map((k) => ({ key: k, label: t(`${k}.label`), value: input.fills[k] ?? null })),
  };
}

/**
 * How every template does on the founder's own channels: the posts they made with it ("I posted this" in the canvas),
 * else their posts of the same kind (tags from "Analyse my channel"). Stored data only: no credits, no AI.
 */
export async function templateEvidence(supabase: Supabase): Promise<{ analysed: boolean; byId: Map<string, Evidence> }> {
  const [{ data: own }, { data: outputs }] = await Promise.all([
    supabase.from("own_accounts").select("platform, handle, post_tags"),
    supabase.from("canvas_outputs").select("posted_video_id, canvases(inputs)").not("posted_video_id", "is", null).limit(200),
  ]);

  // The same channel can be added to several products: read it once.
  const channels = [...new Map((own ?? []).filter((o) => o.post_tags).map((o) => [`${o.platform}:${o.handle}`, o])).values()];
  const posts = (
    await Promise.all(
      channels.map(async (c): Promise<TaggedPost[]> => {
        const { data } = await supabase
          .from("videos")
          .select("id, views, published_at")
          .eq("platform", c.platform)
          .eq("creator_handle", c.handle)
          .order("published_at", { ascending: false })
          .limit(60);
        const x = multipliers((data ?? []).map((v) => ({ id: String(v.id), views: v.views as number | null, publishedAt: v.published_at as string | null })));
        const tags = c.post_tags as Record<string, PostTag>;
        return [...x].flatMap(([id, m]) => (tags[id] ? [{ videoId: Number(id), x: m, ...tags[id] }] : []));
      }),
    )
  ).flat();

  const withTemplate = (outputs ?? []).flatMap((o) => {
    const canvas = o.canvases as unknown as { inputs: unknown } | null;
    const template = parseInputs(canvas?.inputs).template?.id;
    return template ? [{ videoId: o.posted_video_id as number, template }] : [];
  });
  const results = await postedResults(supabase, [...new Set(withTemplate.map((w) => w.videoId))]);
  const made = [...new Map(withTemplate.map((w) => [`${w.template}:${w.videoId}`, w])).values()].flatMap((w): MadePost[] => {
    const r = results.get(w.videoId)?.result;
    // A post still in its first days would look like a failure.
    return r && r.x !== null && !r.growing ? [{ ...w, x: r.x }] : [];
  });

  return {
    analysed: channels.length > 0,
    byId: new Map(TEMPLATES.flatMap((t) => {
      const e = evidenceFor(t, posts, made);
      return e ? [[t.id, e] as const] : [];
    })),
  };
}
