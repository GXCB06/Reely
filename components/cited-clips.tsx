import { Thumb } from "@/components/thumb";
import { Link } from "@/i18n/navigation";
import type { CanvasClip } from "@/lib/canvas-data";
import { cut } from "@/lib/utils";

/** The posts or clips a point comes from, as small covers linking to each clip's page. */
export function CitedClips({ clips }: { clips: CanvasClip[] }) {
  if (!clips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {clips.map((c) => (
        <Link key={c.id} href={`/app/video/${c.id}`} title={`@${c.handle}: ${cut(c.caption, 80)}`} className="block w-9 overflow-hidden rounded-md ring-1 ring-border">
          <span className="block aspect-[9/16]">
            <Thumb src={c.thumbnailUrl} videoId={c.id} className="h-full w-full object-cover" />
          </span>
        </Link>
      ))}
    </div>
  );
}
