"use client";

import { LayoutTemplate, Loader2, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { makeRecipeAction, recipeIdeaToCanvasAction } from "../../actions";

/**
 * The section streams in after the page, so the browser looks for "#recipe" (the link on an account row) too early and
 * stays where it was: go there once the section is in.
 */
export function ScrollToRecipe() {
  useEffect(() => {
    if (window.location.hash === "#recipe") document.getElementById("recipe")?.scrollIntoView();
  }, []);
  return null;
}

type Target = { platform: string; handle: string; productId: string };

/** "Make clips like this channel" (or "Make again" once newer posts are in). One AI call, no credits. */
export function RecipeButton({ platform, handle, productId, again }: Target & { again: boolean }) {
  const t = useTranslations("recipe");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await makeRecipeAction(platform, handle, productId, locale).catch(() => ({ ok: false as const, error: "failed" as const }));
          if (!res.ok) return void toast.error(t(res.error === "noPosts" ? "noPosts" : "failed"));
          router.refresh();
        })
      }
      className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
      {pending ? t("making") : again ? t("makeAgain") : t("make")}
    </button>
  );
}

/** One idea → a new canvas with the channel's clips it builds on and the idea as its note. */
export function RecipeIdeaToCanvas({ platform, handle, productId, index }: Target & { index: number }) {
  const t = useTranslations("recipe");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await recipeIdeaToCanvasAction(platform, handle, productId, index).catch(() => ({ ok: false as const }));
          if (!res.ok) return void toast.error(t("failed"));
          router.push(`/app/canvas/${res.id}`);
        })
      }
      className="chip"
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <LayoutTemplate className="size-3.5" />} {t("openInCanvas")}
    </button>
  );
}
