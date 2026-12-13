// "AI video prompts" (Content Canvas, v0.4 round 3): a script as 3-8 shots, each with a prompt to paste into any AI video
// tool. Only text: Reely makes no video here. The look and the recurring character are written once and added to every
// prompt in code, because video tools forget them between shots. Pure (client and server).
import type { CanvasVideo } from "@/lib/ai/schemas";

/** How the video looks: real-looking, or one of the made-without-a-camera styles of the feed's AI tab. */
export const VIDEO_LOOKS = ["auto", "real", "blocks3d", "drawn", "map", "simulation", "graphic"] as const;
export type VideoLook = (typeof VIDEO_LOOKS)[number];

export type VideoContent = { format: "video"; style: VideoLook } & CanvasVideo;
export type VideoShot = CanvasVideo["shots"][number];

/** A real shot has nothing to paste: it is filmed or screen-recorded, whatever the AI wrote. */
export function cleanVideo(c: VideoContent): VideoContent {
  return { ...c, shots: c.shots.map((s) => ({ ...s, prompt: s.source === "real" ? "" : s.prompt.trim() })).filter((s) => s.source === "real" || s.prompt) };
}

export const videoSeconds = (c: Pick<VideoContent, "shots">) => c.shots.reduce((n, s) => n + s.seconds, 0);

const sentence = (s: string) => {
  const t = s.trim();
  return !t || /[.!?]$/.test(t) ? t : `${t}.`;
};

/** The whole prompt for one shot, ready to paste. Empty for a real shot. */
export function shotPrompt(c: Pick<VideoContent, "look" | "cast">, s: VideoShot): string {
  if (s.source === "real") return "";
  return [
    sentence(s.prompt),
    c.cast.trim() && `Recurring subject, identical in every shot: ${sentence(c.cast)}`,
    `Visual style: ${sentence(c.look)}`,
    `Vertical 9:16, about ${s.seconds} seconds. No on-screen text, captions, logos or watermarks. No spoken dialogue.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export type VideoLabels = {
  shot: (n: number, seconds: number) => string;
  real: string;
  voice: string;
  onScreen: string;
  prompt: string;
};

/** Every shot as plain text: what happens, the line, the on-screen text and the prompt. */
export function videoText(c: VideoContent, l: VideoLabels): string {
  return [
    c.title,
    ...c.shots.map((s, i) =>
      [
        `${l.shot(i + 1, s.seconds)}${s.source === "real" ? ` [${l.real}]` : ""}`,
        s.scene,
        s.voiceover && `${l.voice}: ${s.voiceover}`,
        s.onScreen && `${l.onScreen}: ${s.onScreen}`,
        s.source === "ai" && `${l.prompt}: ${shotPrompt(c, s)}`,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    c.caption,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * The same plan as a brief to paste into Claude (or another assistant), which can turn it into an animation in code, a
 * storyboard or subtitles. `intro` says what to do with it, in the user's language.
 */
export function assistantPack(
  c: VideoContent,
  product: { name: string; description: string | null; audience: string | null },
  l: VideoLabels & { intro: string; product: string; plan: string },
): string {
  return [l.intro, `## ${l.product}\n${[product.name, product.description, product.audience].filter(Boolean).join("\n")}`, `## ${l.plan}\n${videoText(c, l)}`].join("\n\n");
}
