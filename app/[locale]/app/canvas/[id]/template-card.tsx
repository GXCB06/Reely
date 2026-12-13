"use client";

import { Layers, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Storyboard } from "@/components/templates/template-bits";
import { Link, useRouter } from "@/i18n/navigation";
import { FILL_MAX, type FillKey, type TemplateInput, templateById } from "@/lib/templates";
import { setTemplateAction } from "../actions";

/** The clip template this canvas follows: its storyboard and blanks, which can be changed or dropped. */
export function TemplateCard({ canvasId, input, name }: { canvasId: string; input: TemplateInput; name: string }) {
  const t = useTranslations("templates");
  const router = useRouter();
  const [fills, setFills] = useState<Partial<Record<FillKey, string>>>(input.fills);
  const [pending, start] = useTransition();
  const template = templateById(input.id);
  if (!template) return null;
  const changed = template.fills.some((k) => (fills[k] ?? "").trim() !== (input.fills[k] ?? ""));

  function save(next: TemplateInput | null) {
    start(async () => {
      const res = await setTemplateAction(canvasId, next && { id: next.id, fills: next.fills as Record<string, string> }).catch(() => ({ ok: false }));
      if (!res.ok) return void toast.error(t("useFailed"));
      if (next) toast.success(t("saved"));
      router.refresh();
    });
  }

  return (
    <section className="space-y-3 rounded-3xl border bg-card p-4 text-sm" data-canvas="template">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-1.5 font-heading font-bold">
            <Layers className="size-4 text-primary" /> {t("inCanvas")}
          </h2>
          <Link href={`/app/formats/${template.id}`} className="block font-medium text-primary hover:underline">
            {name}
          </Link>
        </div>
        <button type="button" disabled={pending} onClick={() => save(null)} title={t("remove")} aria-label={t("remove")} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <Storyboard template={template} />
      <p className="text-xs text-muted-foreground">{t("inCanvasHint")}</p>
      {template.fills.map((k) => (
        <label key={k} className="block text-xs text-muted-foreground">
          {t(`fills.${k}.label`)}
          <input
            value={fills[k] ?? ""}
            maxLength={FILL_MAX}
            onChange={(e) => setFills({ ...fills, [k]: e.target.value })}
            placeholder={t(`fills.${k}.example`)}
            className="mt-1 w-full rounded-full border bg-background px-3 py-1.5 text-sm text-foreground"
          />
        </label>
      ))}
      <button type="button" disabled={pending || !changed} onClick={() => save({ id: template.id, fills })} className="chip disabled:opacity-50">
        {pending && <Loader2 className="size-3.5 animate-spin" />} {t("saveFills")}
      </button>
    </section>
  );
}
