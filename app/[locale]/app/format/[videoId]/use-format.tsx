"use client";

import { LayoutTemplate, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { canvasFromFormatAction } from "@/app/[locale]/app/canvas/actions";
import { useRouter } from "@/i18n/navigation";

/** "Use this formula for my product" on an explored format: a new canvas with its example clips and how-to. */
export function UseFormat({ videoId, products }: { videoId: number; products: { id: string; name: string }[] }) {
  const t = useTranslations("templates");
  const router = useRouter();
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [pending, start] = useTransition();
  if (!products.length) return null;
  return (
    <div className="mt-4 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {products.length > 1 && (
          <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label={t("forProduct")} className="max-w-48 rounded-full border bg-background px-3 py-2 text-sm">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await canvasFromFormatAction(productId, videoId).catch(() => ({ ok: false as const }));
              if (!res.ok) return void toast.error(t("useFailed"));
              router.push(`/app/canvas/${res.id}`);
            })
          }
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <LayoutTemplate className="size-4" />} {t("useFormat")}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">{t("useFormatHint")}</p>
    </div>
  );
}
