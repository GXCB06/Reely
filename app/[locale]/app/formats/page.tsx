import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PerDayChart, StageBadge } from "@/components/formats/format-bits";
import { EvidenceBadge, Storyboard } from "@/components/templates/template-bits";
import { Thumb } from "@/components/thumb";
import { Link } from "@/i18n/navigation";
import { listFormats } from "@/lib/formats";
import { createClient } from "@/lib/supabase/server";
import { COLLECTIONS, inCollection, isCollection, rankTemplates, templateSeconds, worksFor } from "@/lib/templates";
import { templateEvidence, templateTexts } from "@/lib/templates-data";

/**
 * Clip formulas: ready-made templates by collection (what works on the founder's own channel first), then the formats
 * people explored from real clips, most creators posting them this week first.
 */
export default async function FormatsPage({ params, searchParams }: PageProps<"/[locale]/app/formats">) {
  const [{ locale }, { c }] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const t = await getTranslations("templates");
  const tf = await getTranslations("format");
  const format = await getFormatter();
  const compact = (n: number) => format.number(n, { notation: "compact", maximumFractionDigits: 1 });
  const supabase = await createClient();
  const [texts, { analysed, byId }, formats] = await Promise.all([templateTexts(locale), templateEvidence(supabase), listFormats()]);
  const collection = isCollection(c) ? c : null;
  const list = rankTemplates(inCollection(collection), byId);
  const anyWorks = [...byId.values()].some((e) => worksFor(e) === "works");

  const thumbIds = formats.flatMap((f) => f.videoIds.slice(0, 4));
  const { data: thumbs } = thumbIds.length
    ? await supabase.from("videos").select("id, thumbnail_url").in("id", thumbIds)
    : { data: [] };
  const thumbOf = new Map((thumbs ?? []).map((r) => [r.id as number, r.thumbnail_url as string | null]));

  return (
    <div>
      <header className="page-wash px-4 md:px-10 pt-10 pb-8">
        <h1 className="font-heading text-3xl font-bold">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">{t("subtitle")}</p>
        <nav aria-label={t("collectionsLabel")} className="mt-5 flex flex-wrap gap-2">
          {[null, ...COLLECTIONS].map((k) => (
            <Link
              key={k ?? "all"}
              href={k ? `/app/formats?c=${k}` : "/app/formats"}
              scroll={false}
              aria-current={k === collection ? "true" : undefined}
              className={`chip ${k === collection ? "chip-on" : ""}`}
            >
              {k ? t(`collections.${k}`) : t("all")}
              <span className="text-xs opacity-60">{inCollection(k).length}</span>
            </Link>
          ))}
        </nav>
      </header>
      <div className="space-y-12 px-4 pb-16 md:px-10">
        <section className="space-y-4">
          {anyWorks ? (
            <p className="text-sm text-muted-foreground">{t("worksFirst")}</p>
          ) : (
            !analysed && (
              <p className="text-sm text-muted-foreground">
                {t("evidenceSetup")}{" "}
                <Link href="/app/me" className="text-primary hover:underline">
                  {t("evidenceSetupLink")}
                </Link>
              </p>
            )
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-templates="list">
            {list.map((x) => (
              <Link
                key={x.id}
                href={`/app/formats/${x.id}`}
                className="flex flex-col gap-4 rounded-3xl border bg-card p-5 transition hover:border-primary/40 hover:shadow-md"
              >
                <Storyboard template={x} times={false} />
                <span className="block">
                  <span className="block font-heading text-lg font-bold">{texts[x.id].name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{texts[x.id].why}</span>
                </span>
                <span className="mt-auto flex flex-wrap items-center gap-1.5 text-xs">
                  <EvidenceBadge evidence={byId.get(x.id) ?? null} />
                  <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">{t("seconds", { n: templateSeconds(x) })}</span>
                  {(["ai", "noFace"] as const)
                    .filter((k) => x.collections.includes(k))
                    .map((k) => (
                      <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                        {t(`collections.${k}`)}
                      </span>
                    ))}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="font-heading text-xl font-bold">{t("trendingTitle")}</h2>
            <p className="text-sm text-muted-foreground">{formats.length ? t("trendingHint") : tf("boardEmptyHint")}</p>
          </div>
          {formats.map((f, n) => (
            <Link
              key={f.id}
              href={`/app/format/${f.seedVideoId}`}
              className="grid gap-4 rounded-3xl border bg-card p-5 shadow-sm transition hover:shadow-md md:grid-cols-[auto_1fr_220px]"
            >
              <span className="grid size-8 place-items-center rounded-lg border text-sm font-bold text-primary">{n + 1}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-lg font-bold">{f.data.name}</h3>
                  <StageBadge stage={f.data.stage} />
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{f.data.howTo}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {tf("boardStats", { week: f.data.thisWeek, videos: f.data.totals.videos, views: compact(f.data.totals.views) })}
                </p>
                <div className="mt-3 flex gap-1.5">
                  {f.videoIds.slice(0, 4).map((id) => (
                    <span key={id} className="relative block aspect-[9/14] w-14 overflow-hidden rounded-lg bg-muted">
                      <Thumb src={thumbOf.get(id) ?? null} videoId={id} />
                    </span>
                  ))}
                </div>
              </div>
              <div className="hidden md:block">
                <PerDayChart perDay={f.data.perDay} />
              </div>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
