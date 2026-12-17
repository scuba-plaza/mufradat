"use client";
import type { Word } from "@/lib/types";
import Clip from "./Clip";
import InlineText from "./InlineText";
import Modal from "./Modal";

export default function FormsDialog(props: {
  note: Word;
  open: boolean;
  onClose: () => void;
  save: (patch: Record<string, unknown>) => void;
  onWord: (n: Word) => void;
}) {
  const { note, save } = props;

  const setForm = (i: number, change: Partial<{ label: string; arabic: string }>) =>
    save({ forms: note.forms.map((f, j) => (j === i ? { ...f, ...change } : f)) });

  return (
    <Modal open={props.open} onClose={props.onClose} labelledBy="forms-title" className="max-h-[90vh] max-w-column overflow-y-auto p-0">
      <div className="p-6">
        <h2 id="forms-title" className="flex items-baseline gap-3 text-xl font-semibold tracking-title">
          Forms of <span className="ar text-ar-sm" lang="ar" dir="rtl">{note.headword}</span>
        </h2>
        <p className="mt-1 text-sm text-quiet">Each form appears on the word with its own clip. Changes save when you leave a field.</p>
        {note.forms.length === 0 ? (
          <p className="mt-6 text-sm text-quiet">This word has no forms yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-rule">
            {note.forms.map((f, i) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <div className="w-20 shrink-0">
                  <InlineText label={`Label of form ${i + 1}`} value={f.label} onSave={(label) => setForm(i, { label })} />
                </div>
                <div className="w-48 min-w-0 shrink">
                  <InlineText label={`Arabic of form ${i + 1}`} value={f.arabic} arabic className="text-ar-sm" onSave={(arabic) => setForm(i, { arabic })} />
                </div>
                <Clip inline note={note} slot={f.id} name={f.label} text={f.arabic} onWord={props.onWord} extra={{ label: `Remove form ${i + 1}`, icon: "removeForm", onSelect: () => save({ forms: note.forms.filter((_, j) => j !== i) }) }} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex items-center justify-between gap-3">
          <button className="action" onClick={() => save({ forms: [...note.forms, { label: "pl.", arabic: "" }] })}>Add a form</button>
          <button className="action-main" onClick={props.onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
