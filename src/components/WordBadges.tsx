import { badgesOf, badgeText, type Badge } from "@/lib/anki/state";
import type { Flag } from "@/lib/anki/flags";
import type { AnkiRow } from "@/lib/types";

/** A flag in its colour. The colour is never alone: every use carries the flag's name as text. */
function FlagGlyph({ flag }: { flag: Flag }) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false" style={{ color: `rgb(var(--flag-${flag.colour}))` }}>
      <path d="M3 1v10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.6 1.6h6l-1.9 2.3 1.9 2.3h-6z" fill="currentColor" />
    </svg>
  );
}

const SHAPES: Record<Exclude<Badge["kind"], "flag">, React.ReactNode> = {
  suspended: <path d="M4 2.5v7M8 2.5v7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />,
  "partly-suspended": <path d="M4 2.5v7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />,
  leech: <path d="M6 1.2S2.6 5 2.6 7.3a3.4 3.4 0 0 0 6.8 0C9.4 5 6 1.2 6 1.2z" fill="currentColor" />,
  marked: <path d="M6 1l1.5 3.2 3.5.4-2.6 2.4.7 3.5L6 8.7 2.9 10.5l.7-3.5L1 4.6l3.5-.4z" fill="currentColor" />,
  waiting: <circle cx="6" cy="6" r="2.4" fill="currentColor" />,
};

/** The small symbols on a word, beside its English in the list and in the In Anki button of the card: each with its name as a title and as text. */
export default function WordBadges({ anki, suspended, waiting }: { anki: AnkiRow | null; suspended?: boolean; waiting?: boolean }) {
  const badges = badgesOf(anki, { suspended, waiting });
  if (badges.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-quiet" data-badges>
      {badges.map((badge) => (
        <span key={badge.kind === "flag" ? badge.flag.number : badge.kind} className="inline-flex" title={badgeText(badge)} data-badge={badge.kind === "flag" ? badge.flag.colour : badge.kind}>
          {badge.kind === "flag" ? (
            <FlagGlyph flag={badge.flag} />
          ) : (
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false" className={badge.kind === "waiting" ? "text-warn" : undefined}>{SHAPES[badge.kind]}</svg>
          )}
          <span className="sr-only">{badgeText(badge)}</span>
        </span>
      ))}
    </span>
  );
}
