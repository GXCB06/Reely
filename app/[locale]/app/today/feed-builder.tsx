"use client";

import { Loader2, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import type { TrendKind } from "@/lib/feed";

const POLL_MS = 8_000;
/** A dead build can be taken over after 3 minutes (CLAIM_MS), so keep looking a little longer than that. */
const MAX_POLLS = 26;

/**
 * Brings today's shared tab up to date while the page stays usable: yesterday's clips (if any) show underneath. When
 * another visitor is already building it, this one only waits.
 */
export function FeedBuilder({ kind, hasOlder }: { kind: TrendKind; hasOlder: boolean }) {
  const t = useTranslations("feed");
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const running = useRef(-1);

  useEffect(() => {
    if (running.current === round) return;
    running.current = round;
    (async () => {
      for (let i = 0; i < MAX_POLLS; i++) {
        const status = await fetch("/api/feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) })
          .then((r) => r.json() as Promise<{ status?: string }>)
          .then((r) => r.status)
          .catch(() => "failed");
        if (status === "ready") return router.refresh();
        if (status !== "wait") break;
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
      setFailed(true);
    })();
  }, [kind, round, router]);

  if (failed) {
    return (
      <p className="flex flex-wrap items-center gap-3 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
        {t("failed")}
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setRound((n) => n + 1);
          }}
          className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
        >
          <RotateCw className="size-3.5" /> {t("retry")}
        </button>
      </p>
    );
  }
  return (
    <p role="status" className="flex items-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm text-accent-foreground">
      <Loader2 className="size-4 shrink-0 animate-spin text-primary" /> {t(hasOlder ? "updating" : "building")}
    </p>
  );
}
