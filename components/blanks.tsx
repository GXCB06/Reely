/** A written line with its [blanks] marked: what the founder still has to fill in. */
export function Blanks({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((p, i) =>
        /^\[.+\]$/.test(p) ? (
          <mark key={i} className="rounded-md bg-amber-100 px-1 text-amber-900">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}
