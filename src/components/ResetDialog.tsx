"use client";
import type { Word } from "@/lib/types";
import HelpTip from "./HelpTip";
import Modal from "./Modal";

export default function ResetDialog(props: { word: Word; open: boolean; busy: boolean; onClose: () => void; onReset: () => void }) {
  const { word } = props;
  return (
    <Modal open={props.open} onClose={props.onClose} labelledBy="reset-title" className="max-w-lg p-0">
      <div className="p-6">
        <h2 id="reset-title" className="text-xl font-semibold tracking-title">Reset this word?</h2>
        <p className="mt-2 text-sm text-quiet">
          Its example, forms, tags and clips are deleted.{" "}
          {word.rank > 0 ? "It goes back to Not started." : "It leaves your list; search for it to add it again."}
          {word.approved && " It leaves the Anki export."}{" "}
          <HelpTip label="About its id">It keeps its id, so when you make the word again an export updates the Anki note it has.</HelpTip>
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button className="action" onClick={props.onClose}>Cancel</button>
          <button className="action-danger" disabled={props.busy} onClick={props.onReset}>Reset</button>
        </div>
      </div>
    </Modal>
  );
}
