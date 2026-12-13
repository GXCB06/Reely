import { BadgeCheck, BookOpen, Frown, Gift, Hand, Lightbulb, type LucideIcon, MessageCircle, PartyPopper, Sparkles, Trophy, Wrench, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMultiplier } from "@/lib/scoring";
import { clock, type Evidence, type FillKey, pieces, type Template, timed, worksFor } from "@/lib/templates";

const BEAT_ICON: Record<Template["beats"][number]["label"], LucideIcon> = {
  hook: Zap,
  setup: BookOpen,
  demo: Hand,
  payoff: PartyPopper,
  cta: MessageCircle,
  pain: Frown,
  feature: Wrench,
  result: Trophy,
  proof: BadgeCheck,
  story: BookOpen,
  offer: Gift,
  takeaway: Lightbulb,
};

/** A template as a little storyboard: one upright frame per shot, wider when the shot is longer. */
export function Storyboard({ template, times = true }: { template: Pick<Template, "beats">; times?: boolean }) {
  const t = useTranslations("canvas.beat");
  const list = timed(template);
  return (
    <ol className="flex gap-1.5">
      {list.map((b, i) => {
        const Icon = BEAT_ICON[b.label];
        const tone = i === 0 ? "bg-primary text-primary-foreground" : i === list.length - 1 ? "bg-foreground text-background" : "bg-primary/12 text-primary";
        return (
          <li key={i} className="min-w-0" style={{ flex: `${b.seconds} 1 0%` }}>
            <span className={`flex h-20 items-center justify-center rounded-xl ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="mt-1 block truncate text-center text-[11px] text-muted-foreground">{t(b.label)}</span>
            {times && <span className="block text-center text-[10px] text-muted-foreground/80 tabular-nums">{clock(b.from)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** A template line with its blanks shown as blanks, or as what the founder typed. */
export function Line({ text, product, fills }: { text: string; product: string | null; fills: Partial<Record<FillKey, string>> }) {
  const t = useTranslations("templates");
  return (
    <>
      {pieces(text).map((p, i) => {
        if ("text" in p) return <span key={i}>{p.text}</span>;
        const value = p.fill === "product" ? product : fills[p.fill]?.trim();
        const name = p.fill === "product" ? t("forProduct") : t(`fills.${p.fill}.label`);
        return value ? (
          <span key={i} className="font-semibold text-primary">
            {value}
          </span>
        ) : (
          <span key={i} className="rounded-md border border-dashed border-primary/50 bg-primary/5 px-1.5 py-0.5 text-[0.85em] text-primary">
            {name}
          </span>
        );
      })}
    </>
  );
}

/** "2.1× on your channel" on a template card. Nothing when the founder has no such posts. */
export function EvidenceBadge({ evidence }: { evidence: Evidence | null }) {
  const t = useTranslations("templates.badge");
  const verdict = worksFor(evidence);
  if (!evidence || !verdict) return null;
  const tone = { works: "bg-emerald-100 text-emerald-800", usual: "bg-muted text-muted-foreground", below: "bg-amber-100 text-amber-800" }[verdict];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {verdict === "works" && <Sparkles className="size-3" />} {t(verdict, { x: formatMultiplier(evidence.medianX) })}
    </span>
  );
}
