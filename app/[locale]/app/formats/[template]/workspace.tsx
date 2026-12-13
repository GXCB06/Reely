"use client";

import { Camera, Loader2, MessageSquareQuote, Package, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { canvasFromTemplateAction, generateAction } from "@/app/[locale]/app/canvas/actions";
import { Line, Storyboard } from "@/components/templates/template-bits";
import { Link, useRouter } from "@/i18n/navigation";
import { clock, FILL_MAX, type FillKey, templateById, timed } from "@/lib/templates";
import type { TemplateText } from "@/lib/templates-data";

/**
 * The template with its shots on the left and the blanks on the right: what is typed shows up in the lines right away.
 * The button opens a new canvas that follows the template and writes the first version (one AI call, no credits).
 */
export function TemplateWorkspace({
  id,
  text,
  products,
  perDay,
  children,
}: {
  id: string;
  text: TemplateText;
  products: { id: string; name: string }[];
  perDay: number;
  /** "Does it work on your channel?", rendered on the server. */
  children: React.ReactNode;
}) {
  const t = useTranslations("templates");
  const tb = useTranslations("canvas.beat");
  const locale = useLocale();
  const router = useRouter();
  const [product, setProduct] = useState(products[0] ?? null);
  const [fills, setFills] = useState<Partial<Record<FillKey, string>>>({});
  const [pending, start] = useTransition();
  const template = templateById(id)!;

  function use() {
    if (!product) return;
    start(async () => {
      const made = await canvasFromTemplateAction(product.id, { id, fills: fills as Record<string, string> }, `${text.name} · ${product.name}`.slice(0, 80)).catch(() => ({ ok: false as const }));
      if (!made.ok) return void toast.error(t("useFailed"));
      const written = await generateAction(made.id, made.format, "", locale, null, null, template.look ? { look: template.look, fromOutputId: null } : null).catch(
        () => ({ ok: false as const, error: "failed" as const }),
      );
      if (!written.ok) toast.error(written.error === "limit" ? t("writeLimit", { n: perDay }) : t("writeFailed"));
      // Straight to the script: on a phone it sits below the product, the template and the clips.
      router.push(`/app/canvas/${made.id}${written.ok ? "#versions" : ""}`);
    });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-3xl border bg-card p-5">
          <Storyboard template={template} />
        </section>
        <section className="space-y-3">
          <div>
            <h2 className="font-heading text-lg font-bold">{t("shotList")}</h2>
            <p className="text-xs text-muted-foreground">{t("sayHint")}</p>
          </div>
          <ol className="space-y-3">
            {timed(template).map((b, i) => (
              <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 rounded-2xl border bg-card p-4 text-sm">
                <span className="text-xs text-muted-foreground tabular-nums">
                  <span className="block font-semibold text-foreground">{tb(b.label)}</span>
                  {clock(b.from)}–{clock(b.to)}
                </span>
                <span className="space-y-2">
                  <span className="flex gap-2">
                    <Camera className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={t("film")} />
                    <span>
                      <Line text={text.beats[i].film} product={product?.name ?? null} fills={fills} />
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-primary" aria-label={t("say")} />
                    <span className="leading-relaxed font-medium">
                      <Line text={text.beats[i].say} product={product?.name ?? null} fills={fills} />
                    </span>
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
        <section className="space-y-3 rounded-3xl border bg-card p-5" data-template="use">
          <h2 className="font-heading text-lg font-bold">{t("useTitle")}</h2>
          {!product ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">{t("noProduct")}</p>
              <Link href="/app/product" className="chip">
                <Package className="size-3.5" /> {t("addProduct")}
              </Link>
            </div>
          ) : (
            <>
              <label className="block text-xs text-muted-foreground">
                {t("forProduct")}
                <select
                  value={product.id}
                  onChange={(e) => setProduct(products.find((p) => p.id === e.target.value) ?? product)}
                  className="mt-1 w-full rounded-full border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {template.fills.map((k) => (
                <label key={k} className="block text-xs text-muted-foreground">
                  {t(`fills.${k}.label`)}
                  <input
                    value={fills[k] ?? ""}
                    maxLength={FILL_MAX}
                    onChange={(e) => setFills({ ...fills, [k]: e.target.value })}
                    placeholder={t(`fills.${k}.example`)}
                    className="mt-1 w-full rounded-full border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>
              ))}
              <p className="text-xs text-muted-foreground">{t("fillHint")}</p>
              <button
                type="button"
                onClick={use}
                disabled={pending}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {pending ? t("using") : t("use")}
              </button>
              <p className="text-center text-xs text-muted-foreground">{t("useNote")}</p>
            </>
          )}
        </section>
        {children}
      </aside>
    </div>
  );
}
