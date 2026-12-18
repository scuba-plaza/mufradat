"""Applies the flag, suspension and leech changes made in Mufradat, using only Anki's own operations so that nothing a card has learned is touched."""
from __future__ import annotations

import os

from aqt import gui_hooks, mw
from aqt.operations import CollectionOp
from aqt.qt import QAction
from aqt.utils import showInfo, tooltip

from .apply import has_pending, run

_ours = object()  # marks the operations this add-on starts, so that finishing one does not start another


def _files() -> tuple[str, str]:
    config = mw.addonManager.getConfig(__name__) or {}
    return (
        os.path.expanduser(config.get("changes_file", "~/.local/share/mufradat/anki-changes.json")),
        os.path.expanduser(config.get("applied_file", "~/.local/share/mufradat/anki-applied.json")),
    )


def _apply(quiet: bool) -> None:
    changes_file, applied_file = _files()

    def op(col):
        position = col.add_custom_undo_entry("Apply Mufradat changes")
        report = run(col, changes_file, applied_file)
        op.report = report
        return col.merge_undo_entries(position)

    def done(_changes) -> None:
        report = op.report
        if report.problems:
            showInfo("Mufradat changes: " + " ".join(report.problems))
        elif report.applied or not quiet:
            message = f"Mufradat: applied {len(report.applied)} of your changes."
            if report.blocked:
                message += f" Changes that need an Anki card that is not there yet: {len(report.blocked)}."
            tooltip(message)

    CollectionOp(mw, op).success(done).run_in_background(initiator=_ours)


def _apply_if_anything_to_do() -> None:
    changes_file, applied_file = _files()
    if mw.col is not None and has_pending(mw.col, changes_file, applied_file):
        _apply(quiet=True)


def _after_operation(changes, initiator) -> None:
    # An import, or any edit of a note, is when the Anki cards a change needs may have appeared.
    if initiator is not _ours and changes.note:
        _apply_if_anything_to_do()


_action = QAction("Apply Mufradat changes", mw)
_action.triggered.connect(lambda: _apply(quiet=False))
mw.form.menuTools.addAction(_action)
gui_hooks.profile_did_open.append(_apply_if_anything_to_do)
gui_hooks.operation_did_execute.append(_after_operation)
