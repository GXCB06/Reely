import { Eye, Flame, Lightbulb } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AddToCanvas } from "@/components/add-to-canvas";
import { HoverPreview } from "@/components/clip-player";
import { CountryFlag } from "@/components/country-flag";
import { PlatformIcon } from "@/components/platform-icon";
import { SaveButton } from "@/components/save-button";
import { Thumb } from "@/components/thumb";
import { Link } from "@/i18n/navigation";
import { formatMultiplier } from "@/lib/scoring";
import type { ScoredVideo } from "@/lib/search";

/** One clip in the feed: a tall cover with the caption on it, and one line on how to borrow the idea (or where it is from). */
export async function FeedCard({ video, saved, tag, title: name, use, from }: { video: ScoredVideo; saved: boolean; tag?: string; title?: string; use?: string; from?: string }) {
  const t = await getTranslations("feed");
  const ts = await getTranslations("search");
  const tl = await getTranslations("labels");
  const format = await getFormatter();
  const compact = (n: number) => format.number(n, { notation: "compact", maximumFractionDigits: 1 });
  const multiplier = video.usual ?? video.reach;
  const title = name || (video.caption.split(/\n|#/)[0] || video.caption).trim();

  return (
    <article className="flex flex-col rounded-2xl border bg-card shadow-sm transition hover:shadow-md">
      <Link href={`/app/video/${video.dbId}`} className="group relative block aspect-[9/14] overflow-hidden rounded-t-2xl bg-muted">
        <HoverPreview platform={video.platform} platformVideoId={video.platformVideoId}>
          <Thumb src={video.thumbnailUrl} videoId={video.dbId} className="transition group-hover:scale-[1.02]" />
        </HoverPreview>
        <span className="absolute top-2 right-2 flex items-center gap-1 text-xs font-semibold text-white">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5">
            <Eye className="size-3" /> {video.views !== null ? compact(video.views) : "–"}
          </span>
          {/* Only a real hit gets the flame: views ÷ followers on a big account says little. */}
          {multiplier !== null && video.label !== "normal" && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 ${video.label === "breakout" ? "bg-[var(--breakout)]" : "bg-[var(--strong)]"}`}
              title={
                video.usual !== null && video.usualViews !== null
                  ? ts("fireUsualTip", { views: compact(video.views ?? 0), usual: compact(video.usualViews), x: formatMultiplier(video.usual), label: tl(video.label) })
                  : ts("fireReachTip", { views: compact(video.views ?? 0), followers: compact(video.creatorFollowers ?? 0), x: formatMultiplier(multiplier), label: tl(video.label) })
              }
            >
              <Flame className="size-3" /> {formatMultiplier(multiplier)}×
            </span>
          )}
        </span>
        <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3 pt-14 text-white">
          {tag && <span className="mb-1.5 inline-block rounded-full border border-white/50 px-2 py-0.5 text-[11px] font-medium">{tag}</span>}
          <span className="line-clamp-2 text-sm leading-snug font-semibold">{title || `@${video.creatorHandle}`}</span>
          <span className="mt-1.5 flex items-center gap-1.5 text-xs text-white/75">
            <PlatformIcon platform={video.platform} className="size-3.5 shrink-0" />
            <CountryFlag country={video.country} caption={video.caption} />
            <span className="truncate">@{video.creatorHandle}</span>
          </span>
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-3">
        {use && (
          <p className="text-[13px] leading-snug">
            <span className="mr-1 inline-flex items-center gap-1 font-semibold text-primary">
              <Lightbulb className="size-3.5" /> {t("use")}
            </span>
            {use}
          </p>
        )}
        {from && <p className="line-clamp-2 text-xs text-muted-foreground">{from}</p>}
        {/* Their menus open toward the left, so both sit at the right edge. */}
        <div className="mt-auto flex items-center justify-end">
          <AddToCanvas videoId={video.dbId!} compact />
          <SaveButton videoId={video.dbId!} initialSaved={saved} />
        </div>
      </div>
    </article>
  );
}
