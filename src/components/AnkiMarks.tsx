import { FLAGS, flagTitle, type AnkiRow, type Flag } from "@/lib/types";

/** A flag in its colour. The colour is never alone: every use carries the flag's name as text. */
export function FlagGlyph({ flag }: { flag: Flag }) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false" style={{ color: `rgb(var(--flag-${flag.colour}))` }}>
      <path d="M3 1v10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.6 1.6h6l-1.9 2.3 1.9 2.3h-6z" fill="currentColor" />
    </svg>
  );
}

function Mark({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex" title={text}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">{children}</svg>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** What Anki shows of a word's cards, small, beside its English: its flags, and whether a card is suspended there, a leech or marked. */
export default function AnkiMarks({ anki }: { anki: AnkiRow | null }) {
  if (!anki?.inDeck) return null;
  const flags = FLAGS.filter((f) => anki.cards.some((c) => c.flag === f.number));
  const suspended = anki.cards.some((c) => c.suspended);
  if (flags.length === 0 && !suspended && !anki.leech && !anki.marked) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-quiet" data-anki-marks>
      {flags.map((f) => (
        <span key={f.number} className="inline-flex" title={flagTitle(f)} data-flag={f.colour}>
          <FlagGlyph flag={f} />
          <span className="sr-only">{flagTitle(f)}</span>
        </span>
      ))}
      {suspended && (
        <Mark text="Suspended in Anki">
          <rect x="1.5" y="1.5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4.6 4v4M7.4 4v4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </Mark>
      )}
      {anki.leech && (
        <Mark text="Leech in Anki">
          <path d="M6 1.2S2.6 5 2.6 7.3a3.4 3.4 0 0 0 6.8 0C9.4 5 6 1.2 6 1.2z" fill="currentColor" />
        </Mark>
      )}
      {anki.marked && (
        <Mark text="Marked in Anki">
          <path d="M6 1l1.5 3.2 3.5.4-2.6 2.4.7 3.5L6 8.7 2.9 10.5l.7-3.5L1 4.6l3.5-.4z" fill="currentColor" />
        </Mark>
      )}
    </span>
  );
}
