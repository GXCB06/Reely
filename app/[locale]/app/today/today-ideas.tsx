import { PenLine, Quote, Radar } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Thumb } from "@/components/thumb";
import { Link } from "@/i18n/navigation";
import { type VideoRow } from "@/lib/db-mappers";
import { createClient } from "@/lib/supabase/server";
import { countTodaySources, getTodayDigest } from "@/lib/today";
import { TodayBuilder } from "./today-builder";

/** The top of the feed: 3-5 "post this today" ideas from tracked accounts and followed topics, side by side. */
export async function TodayIdeas() {
  const t = await getTranslations("today");
  const supabase = await createClient();
  const [digest, sources, { data: product }] = await Promise.all([
    getTodayDigest(),
    countTodaySources(),
    supabase.from("products").select("name").order("created_at").limit(1).maybeSingle(),
  ]);

  if (!digest && sources.tracked + sources.topics === 0) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-sm">
        <div className="min-w-0">
          <h2 className="font-semibold">{t("emptyTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("emptyHint")}</p>
        </div>
        <Link href="/app/tracking" className="chip">
          <Radar className="size-3.5" /> {t("emptyTrack")}
        </Link>
      </section>
    );
  }
  if (!digest) return <TodayBuilder tracked={sources.tracked} topics={sources.topics} />;

  const ids = digest.items.map((i) => i.videoId);
  const { data: rows } = ids.length ? await supabase.from("videos").select("*").in("id", ids) : { data: [] };
  const byId = new Map(((rows ?? []) as VideoRow[]).map((r) => [r.id, r]));
  const items = digest.items.filter((i) => byId.has(i.videoId));

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-heading text-xl font-bold">{t("title")}</h2>
        <Link href="/app/tracking" className="text-xs text-muted-foreground hover:text-foreground">
          {t("sources", { tracked: sources.tracked, topics: sources.topics })} <span className="text-primary">{t("manageTracking")}</span>
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 px-4 py-4 text-sm text-muted-foreground">{t("quietHint")}</p>
      ) : (
        <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 md:-mx-10 md:px-10">
          {items.map((item) => {
            const row = byId.get(item.videoId)!;
            return (
              <li key={item.videoId} className="w-[min(30rem,86vw)] shrink-0 snap-start scroll-ml-4 md:scroll-ml-10">
                <Link
                  href={`/app/video/${item.videoId}`}
                  className="group grid h-full grid-cols-[8.5rem_1fr] overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md"
                >
                  <span className="relative block min-h-56 overflow-hidden bg-muted">
                    <span className="absolute inset-0">
                      <Thumb src={row.thumbnail_url} videoId={item.videoId} />
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-2 p-4">
                    <span className="truncate text-xs text-muted-foreground">
                      {item.source === "tracked" ? t("fromTracked", { who: item.sourceLabel }) : t("fromTopic", { topic: item.sourceLabel })}
                    </span>
                    <span className="line-clamp-2 font-heading text-lg leading-tight font-bold">{item.title}</span>
                    {item.hook && (
                      <span className="line-clamp-2 text-sm">
                        <Quote className="mr-1 inline size-3.5 text-primary" />
                        {item.hook}
                      </span>
                    )}
                    <span className="line-clamp-3 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">{product?.name ? t("forProduct", { product: product.name }) : t("yourVersion")}</span>{" "}
                      {item.angle}
                    </span>
                    <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-primary group-hover:underline">
                      <PenLine className="size-4" /> {t("writeScript")}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
