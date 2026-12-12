import { Flame, Package, Search, Sparkles } from "lucide-react";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { ALL_TOPICS, FEED_TABS, type FeedTab, type FeedTopic, isFeedTab, isFeedTopic, type TrendKind } from "@/lib/feed";
import { getTrendFeed, loadProductFeed } from "@/lib/feed-data";
import { createClient } from "@/lib/supabase/server";
import { bangkokDay } from "@/lib/today";
import { FeedBuilder } from "./feed-builder";
import { FeedCard } from "./feed-card";
import { TodayIdeas } from "./today-ideas";

/** Today's ideas are built by a server action on this page and can take 30-60 s (Vercel's default limit is lower). */
export const maxDuration = 120;

const TAB_ICON = { trending: Flame, ai: Sparkles, products: Package } as const;
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 2xl:grid-cols-5";

/** /app/today?tab=…&topic=…&product=… without the defaults. */
function feedHref(tab: FeedTab, extra: { topic?: FeedTopic; product?: string } = {}) {
  const q = new URLSearchParams();
  if (tab !== "trending") q.set("tab", tab);
  if (extra.topic) q.set("topic", extra.topic);
  if (extra.product) q.set("product", extra.product);
  return `/app/today${q.size ? `?${q}` : ""}`;
}

async function savedAmong(ids: number[]) {
  if (!ids.length) return new Set<number>();
  const { data } = await (await createClient()).from("saved_videos").select("video_id").in("video_id", ids);
  return new Set((data ?? []).map((r) => r.video_id as number));
}

/** A shared tab: what is trending this week, with how to borrow each clip's idea. */
async function TrendTab({ kind, topic, locale }: { kind: TrendKind; topic: FeedTopic | null; locale: string }) {
  const t = await getTranslations("feed");
  const format = await getFormatter();
  const feed = await getTrendFeed(kind);
  const topics = ALL_TOPICS.filter((x) => feed.items.some((i) => i.topic === x));
  // A topic with no clips today (an old link, or the feed just changed) shows everything.
  const active = topic && topics.includes(topic) ? topic : null;
  const items = active ? feed.items.filter((i) => i.topic === active) : feed.items;
  const saved = await savedAmong(items.map((i) => i.videoId));

  return (
    <div className="space-y-5">
      {feed.step !== "done" && <FeedBuilder key={kind} kind={kind} hasOlder={feed.items.length > 0} />}
      {topics.length > 1 && (
        <nav aria-label={t("topicsLabel")} className="flex flex-wrap gap-2">
          <Link href={feedHref(kind)} scroll={false} aria-current={active ? undefined : "true"} className={`chip ${active ? "" : "chip-on"}`}>
            {t("all")}
          </Link>
          {topics.map((x) => (
            <Link key={x} href={feedHref(kind, { topic: x })} scroll={false} aria-current={active === x ? "true" : undefined} className={`chip ${active === x ? "chip-on" : ""}`}>
              {t(`topic.${x}`)}
            </Link>
          ))}
        </nav>
      )}
      {items.length > 0 ? (
        <>
          <div className={GRID}>
            {items.map((i) => (
              <FeedCard
                key={i.videoId}
                video={i.video}
                saved={saved.has(i.videoId)}
                tag={t(`topic.${i.topic}`)}
                title={i.title && (locale === "en" ? i.title.en : i.title.th)}
                use={locale === "en" ? i.use.en : i.use.th}
              />
            ))}
          </div>
          <p className="text-center text-xs text-muted-foreground">
            {feed.day === bangkokDay() ? t("footer") : t("footerOlder", { day: format.dateTime(new Date(`${feed.day}T12:00:00+07:00`), { day: "numeric", month: "long" }) })}
          </p>
        </>
      ) : feed.step === "done" ? (
        <p className="rounded-2xl bg-muted/60 px-4 py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <GridSkeleton />
      )}
    </div>
  );
}

/** The user's own products: clips already found for them, and tracked accounts' hits. Stored data only. */
async function ProductsTab({ productId }: { productId: string | null }) {
  const t = await getTranslations("feed");
  const format = await getFormatter();
  const { data } = await (await createClient()).from("products").select("id, name").order("created_at");
  const products = (data ?? []) as { id: string; name: string }[];
  const active = products.find((p) => p.id === productId) ?? null;
  const { items, lastSearched } = await loadProductFeed(products, active?.id ?? null);
  const saved = await savedAmong(items.map((i) => i.video.dbId!));

  return (
    <div className="space-y-5">
      {products.length > 1 && (
        <nav aria-label={t("productsLabel")} className="flex flex-wrap gap-2">
          <Link href={feedHref("products")} scroll={false} aria-current={active ? undefined : "true"} className={`chip ${active ? "" : "chip-on"}`}>
            {t("allProducts")}
          </Link>
          {products.map((p) => (
            <Link
              key={p.id}
              href={feedHref("products", { product: p.id })}
              scroll={false}
              aria-current={active?.id === p.id ? "true" : undefined}
              className={`chip ${active?.id === p.id ? "chip-on" : ""}`}
            >
              <span className="max-w-48 truncate">{p.name}</span>
            </Link>
          ))}
        </nav>
      )}
      {items.length > 0 ? (
        <div className={GRID}>
          {items.map(({ video, from }) => (
            <FeedCard
              key={video.dbId}
              video={video}
              saved={saved.has(video.dbId!)}
              from={"product" in from ? t("foundFor", { product: from.product }) : t("fromAccount", { handle: from.account })}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-muted/60 px-4 py-10 text-center text-sm text-muted-foreground">{t(products.length ? "productsEmpty" : "noProducts")}</p>
      )}
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
        {lastSearched && t("lastSearched", { when: format.relativeTime(new Date(lastSearched)) })}
        {products.length ? (
          <Link href="/app" className="chip">
            <Search className="size-3.5" /> {t("searchAgain")}
          </Link>
        ) : (
          <Link href="/app/product" className="chip">
            <Package className="size-3.5" /> {t("addProduct")}
          </Link>
        )}
      </p>
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className={GRID} aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="aspect-[9/16] rounded-2xl" />
      ))}
    </div>
  );
}

/** The feed: today's ideas on top, then clips worth borrowing from (trending, AI-made, or found for the user's products). */
export default async function FeedPage({ params, searchParams }: PageProps<"/[locale]/app/today">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const tab: FeedTab = isFeedTab(query.tab) ? query.tab : "trending";
  const topic = isFeedTopic(query.topic) ? query.topic : null;
  const productId = typeof query.product === "string" ? query.product : null;
  const t = await getTranslations("feed");

  return (
    <div>
      <header className="page-wash px-4 pt-10 pb-6 md:px-10">
        <h1 className="font-heading text-3xl font-bold">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="space-y-8 px-4 pb-16 md:px-10">
        <Suspense fallback={<Skeleton className="h-56 rounded-2xl" />}>
          <TodayIdeas />
        </Suspense>
        <section className="space-y-5">
          <nav aria-label={t("tabsLabel")} className="flex gap-6 overflow-x-auto overflow-y-hidden border-b">
            {FEED_TABS.map((x) => {
              const Icon = TAB_ICON[x];
              return (
                <Link
                  key={x}
                  href={feedHref(x)}
                  scroll={false}
                  aria-current={x === tab ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-2.5 font-semibold transition-colors ${
                    x === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4" /> {t(`tab.${x}`)}
                </Link>
              );
            })}
          </nav>
          <Suspense key={`${tab}:${topic}:${productId}`} fallback={<GridSkeleton />}>
            {tab === "products" ? <ProductsTab productId={productId} /> : <TrendTab kind={tab} topic={topic} locale={locale} />}
          </Suspense>
        </section>
      </div>
    </div>
  );
}
