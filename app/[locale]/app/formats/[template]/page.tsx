import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EvidenceBadge } from "@/components/templates/template-bits";
import { Thumb } from "@/components/thumb";
import { Link } from "@/i18n/navigation";
import { CANVAS_PER_DAY } from "@/lib/canvas";
import { clipCards } from "@/lib/canvas-data";
import { formatMultiplier } from "@/lib/scoring";
import { createClient } from "@/lib/supabase/server";
import { templateById, templateSeconds } from "@/lib/templates";
import { templateEvidence, templateTexts } from "@/lib/templates-data";
import { TemplateWorkspace } from "./workspace";

/** The first version is written by a server action called from this page. */
export const maxDuration = 120;

/** One clip template: its shots and lines, the blanks to fill in, and how posts like it do on the founder's channels. */
export default async function TemplatePage({ params }: PageProps<"/[locale]/app/formats/[template]">) {
  const { locale, template: id } = await params;
  setRequestLocale(locale);
  const template = templateById(id);
  if (!template) notFound();
  const t = await getTranslations("templates");
  const supabase = await createClient();
  const [texts, { analysed, byId }, { data: products }] = await Promise.all([
    templateTexts(locale),
    templateEvidence(supabase),
    supabase.from("products").select("id, name").order("created_at", { ascending: false }),
  ]);
  const text = texts[template.id];
  const evidence = byId.get(template.id) ?? null;
  const posts = evidence ? await clipCards(supabase, evidence.videoIds) : [];
  const tf = await getTranslations("me.formats");
  const th = await getTranslations("me.hooks");

  return (
    <div>
      <header className="page-wash px-4 pt-8 pb-8 md:px-10">
        <Link href="/app/formats" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {t("back")}
        </Link>
        <h1 className="mt-3 font-heading text-3xl font-bold">{text.name}</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">{text.why}</p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-card px-2.5 py-1 font-medium">{t("seconds", { n: templateSeconds(template) })}</span>
          <span className="rounded-full bg-card px-2.5 py-1 font-medium">{t("shots", { n: template.beats.length })}</span>
          <span className="rounded-full bg-card px-2.5 py-1 font-medium">{t(`writes.${template.format === "video" ? "video" : "script"}`)}</span>
          {template.collections.map((c) => (
            <Link key={c} href={`/app/formats?c=${c}`} className="rounded-full bg-card px-2.5 py-1 text-muted-foreground hover:text-foreground">
              {t(`collections.${c}`)}
            </Link>
          ))}
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-16 md:px-10">
        <TemplateWorkspace id={template.id} text={text} products={(products ?? []).map((p) => ({ id: p.id as string, name: p.name as string }))} perDay={CANVAS_PER_DAY}>
          <section className="space-y-3 rounded-3xl border bg-card p-5 text-sm" data-template="evidence">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading font-bold">{t("onYourChannel")}</h2>
              <EvidenceBadge evidence={evidence} />
            </div>
            {evidence ? (
              <>
                <p className="text-muted-foreground">
                  {t(`evidence.${evidence.basis}`, {
                    x: formatMultiplier(evidence.medianX),
                    n: evidence.posts,
                    format: template.tag ? tf(template.tag.format) : "",
                    hook: template.tag ? th(template.tag.hook) : "",
                  })}
                </p>
                <div className="flex gap-2">
                  {posts.map((p) => (
                    <Link key={p.id} href={`/app/video/${p.id}`} className="relative block aspect-[9/14] w-16 overflow-hidden rounded-xl bg-muted" title={p.caption.slice(0, 80)}>
                      <Thumb src={p.thumbnailUrl} videoId={p.id} />
                    </Link>
                  ))}
                </div>
              </>
            ) : !template.tag ? (
              <p className="text-muted-foreground">{t("evidenceAi")}</p>
            ) : analysed ? (
              <p className="text-muted-foreground">{t("evidenceNone")}</p>
            ) : (
              <p className="text-muted-foreground">
                {t("evidenceSetup")}{" "}
                <Link href="/app/me" className="text-primary hover:underline">
                  {t("evidenceSetupLink")}
                </Link>
              </p>
            )}
          </section>
        </TemplateWorkspace>
      </div>
    </div>
  );
}
