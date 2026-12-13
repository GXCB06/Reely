"use client";

import { Camera, Check, Copy, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Blanks } from "@/components/blanks";
import { shotPrompt, VIDEO_LOOKS, type VideoContent, type VideoLabels, type VideoLook, videoSeconds } from "@/lib/video-prompts";

/** The names of a video version's parts in the user's language, for the copied text. */
export function useVideoLabels(): VideoLabels {
  const t = useTranslations("canvas.video");
  return { shot: (n, seconds) => t("shot", { n, seconds }), real: t("real"), voice: t("voice"), onScreen: t("onScreen"), prompt: t("prompt") };
}

/** Copies a text and shows a tick for a moment. */
export function CopyChip({ text, label, className = "chip" }: { text: string; label: string; className?: string }) {
  const t = useTranslations("canvas");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
      className={className}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? t("copied") : label}
    </button>
  );
}

/** The looks a video can have, as chips: before making one, and to redo a version in another look. */
export function LookChips({ value, onPick, disabled = false, label }: { value: VideoLook | null; onPick: (look: VideoLook) => void; disabled?: boolean; label: string }) {
  const t = useTranslations("canvas.video");
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {VIDEO_LOOKS.map((l) => (
        <button
          key={l}
          type="button"
          disabled={disabled}
          aria-pressed={value === l}
          onClick={() => onPick(l)}
          className={`rounded-full border px-2.5 py-1 text-xs disabled:opacity-50 ${value === l ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted"}`}
        >
          {t(`looks.${l}`)}
        </button>
      ))}
    </div>
  );
}

/** A video version: each shot with what happens, the line to say and a prompt to paste into an AI video tool. */
export function VideoShots({ c }: { c: VideoContent }) {
  const t = useTranslations("canvas.video");
  const tc = useTranslations("canvas");
  return (
    <div className="space-y-3">
      <div>
        <p className="font-heading text-lg font-bold">
          {c.title} <span className="text-xs font-normal text-muted-foreground">· {tc("seconds", { n: videoSeconds(c) })}</span>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t("look")}: {t(`looks.${c.style}`)}
        </p>
      </div>
      <p className="rounded-2xl bg-muted/60 p-3 text-xs text-muted-foreground">{t("how")}</p>
      <ol className="space-y-3">
        {c.shots.map((s, i) => (
          <li key={i} className="space-y-1.5 rounded-2xl border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{t("shot", { n: i + 1, seconds: s.seconds })}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${s.source === "real" ? "bg-amber-50 text-amber-800" : "bg-primary/10 text-primary"}`}
              >
                {s.source === "real" ? <Camera className="size-3" /> : <Sparkles className="size-3" />} {s.source === "real" ? t("real") : t("ai")}
              </span>
            </p>
            <p>{s.scene}</p>
            {s.voiceover && (
              <p>
                <span className="text-xs text-muted-foreground">{t("voice")}:</span> <span className="font-medium">
                  <Blanks text={s.voiceover} />
                </span>
              </p>
            )}
            {s.onScreen && (
              <p>
                <span className="text-xs text-muted-foreground">{t("onScreen")}:</span> <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs">{s.onScreen}</span>
              </p>
            )}
            {s.source === "ai" && (
              <div className="space-y-2 rounded-xl bg-muted/60 p-2.5">
                <p lang="en" className="text-xs leading-relaxed break-words">
                  {shotPrompt(c, s)}
                </p>
                <CopyChip text={shotPrompt(c, s)} label={t("copyPrompt")} />
              </div>
            )}
          </li>
        ))}
      </ol>
      {c.caption && <p className="rounded-2xl bg-muted/60 p-3 text-sm">{c.caption}</p>}
      <p className="text-xs text-muted-foreground">{t("disclose")}</p>
    </div>
  );
}
