import { Clapperboard, Lightbulb, Package } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { CitedClips } from "@/components/cited-clips";
import { Link } from "@/i18n/navigation";
import type { Platform } from "@/lib/adapters/types";
import { type CanvasClip, clipCards } from "@/lib/canvas-data";
import { RECIPE_MIN_POSTS } from "@/lib/channel-recipe";
import { getRecipe } from "@/lib/channel-recipe-data";
import { createClient } from "@/lib/supabase/server";
import { RecipeButton, RecipeIdeaToCanvas, ScrollToRecipe } from "./recipe-buttons";

type Props = { platform: Platform; handle: string; productId: string | null; fetchedAt: string | null; posts: number };

/** "Make clips like this channel" on an account page, for the product in the address bar (or the first one). */
export async function ChannelRecipe({ platform, handle, productId, fetchedAt, posts }: Props) {
  const supabase = await createClient();
  const { data } = await supabase.from("products").select("id, name").order("created_at");
  const products = (data ?? []) as { id: string; name: string }[];
  const product = products.find((p) => p.id === productId) ?? products[0] ?? null;
  const stored = product && (await getRecipe(supabase, platform, handle, product.id));
  const recipe = stored?.recipe;
  const ids = recipe ? [...new Set([...recipe.points, ...recipe.ideas].flatMap((p) => p.videoIds))] : [];
  const clips = await clipCards(supabase, ids);
  return <RecipeView platform={platform} handle={handle} products={products} product={product} stored={stored} clips={clips} fetchedAt={fetchedAt} posts={posts} />;
}

type ViewProps = Omit<Props, "productId"> & {
  products: { id: string; name: string }[];
  product: { id: string; name: string } | null;
  stored: Awaited<ReturnType<typeof getRecipe>>;
  clips: CanvasClip[];
};

/** What works on this account (each point opens the posts that show it) and 5 ideas, ready to open in the canvas. */
export async function RecipeView({ platform, handle, products, product, stored, clips, fetchedAt, posts }: ViewProps) {
  const t = await getTranslations("recipe");
  const format = await getFormatter();
  const recipe = stored?.recipe ?? null;
  const stale = !!stored && !!fetchedAt && Date.parse(fetchedAt) > Date.parse(stored.madeAt);
  const cards = new Map(clips.map((c) => [c.id, c]));
  const cited = (videoIds: number[]) => videoIds.map((id) => cards.get(id)).filter((c): c is CanvasClip => !!c);

  return (
    <section id="recipe" className="scroll-mt-6 space-y-5 rounded-3xl border-2 border-primary/30 bg-primary/5 p-5">
      <ScrollToRecipe />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="inline-flex items-center gap-1.5 font-heading text-lg font-bold">
            <Clapperboard className="size-5 text-primary" /> {t("title")}
          </h2>
          <p className={`mt-1 ${recipe ? "" : "text-sm text-muted-foreground"}`}>{recipe ? recipe.summary : t("hint")}</p>
          {stored && recipe && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t("madeAt", { when: format.relativeTime(new Date(stored.madeAt)), posts: recipe.postsRead, hits: recipe.hits })}
            </p>
          )}
        </div>
        {product && stale && <RecipeButton platform={platform} handle={handle} productId={product.id} again />}
      </div>

      {products.length > 1 && (
        <nav aria-label={t("productLabel")} className="flex flex-wrap gap-2">
          {products.map((p) => (
            <Link
              key={p.id}
              href={`/app/tracking/${platform}/${encodeURIComponent(handle)}?product=${p.id}`}
              scroll={false}
              aria-current={p.id === product?.id ? "true" : undefined}
              className={`chip ${p.id === product?.id ? "chip-on" : ""}`}
            >
              <span className="max-w-48 truncate">{p.name}</span>
            </Link>
          ))}
        </nav>
      )}

      {!product ? (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          {t("noProduct")}
          <Link href="/app/product" className="chip">
            <Package className="size-3.5" /> {t("addProduct")}
          </Link>
        </p>
      ) : !recipe ? (
        posts < RECIPE_MIN_POSTS ? (
          <p className="text-sm text-muted-foreground">{t("noPosts")}</p>
        ) : (
          <RecipeButton platform={platform} handle={handle} productId={product.id} again={false} />
        )
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {recipe.points.map((p, i) => (
              <li key={i} className="space-y-1.5 rounded-2xl border bg-card p-4 text-sm">
                <p className="text-xs font-semibold text-primary">{t(`kind.${p.kind}`)}</p>
                <p>{p.point}</p>
                <CitedClips clips={cited(p.videoIds)} />
              </li>
            ))}
            {recipe.length.hits !== null && (
              <li className="space-y-1.5 rounded-2xl border bg-card p-4 text-sm">
                <p className="text-xs font-semibold text-primary">{t("kind.length")}</p>
                <p>
                  {recipe.length.others !== null
                    ? t("lengthBoth", { hits: recipe.length.hits, others: recipe.length.others })
                    : t("lengthHits", { hits: recipe.length.hits })}
                </p>
              </li>
            )}
          </ul>
          <div className="space-y-3">
            <h3 className="inline-flex items-center gap-1.5 font-heading font-bold">
              <Lightbulb className="size-4 text-primary" /> {t("ideasTitle", { n: recipe.ideas.length, product: product.name })}
            </h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {recipe.ideas.map((idea, i) => (
                <article key={i} className="flex flex-col gap-2 rounded-2xl border bg-card p-4 text-sm">
                  <p className="font-heading font-bold">{idea.title}</p>
                  <p className="font-medium">“{idea.hook}”</p>
                  <p className="text-muted-foreground">{idea.angle}</p>
                  <p className="text-xs text-muted-foreground">{idea.why}</p>
                  <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-1">
                    <CitedClips clips={cited(idea.videoIds)} />
                    <RecipeIdeaToCanvas platform={platform} handle={handle} productId={product.id} index={i} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
