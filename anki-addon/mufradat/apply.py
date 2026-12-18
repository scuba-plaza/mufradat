"""What the add-on does to the collection, and what it reads and writes to do it.

Everything that changes a card goes through Anki's own operations (set a flag, suspend, unsuspend, add or remove a tag),
never through SQL, so that what a card has learned is left exactly as it was. SQL is only ever used to look things up.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from typing import Iterable

MAX_CHANGES = 10_000
MAX_FILE_BYTES = 16 * 1024 * 1024
MAX_ID_LENGTH = 100
LEECH = -1  # the leech tag belongs to the Anki note, not to one of its Anki cards


@dataclass(frozen=True)
class Change:
    id: str
    guid: str
    ord: int
    field: str
    value: int


@dataclass
class Report:
    applied: list[str] = field(default_factory=list)
    blocked: list[str] = field(default_factory=list)
    problems: list[str] = field(default_factory=list)


def _integer(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value: object) -> bool:
    return isinstance(value, str) and 0 < len(value) <= MAX_ID_LENGTH


def _change(item: object) -> Change | None:
    if not isinstance(item, dict):
        return None
    id, guid, ord, kind, value = (item.get(key) for key in ("id", "guid", "ord", "field", "value"))
    if not (_text(id) and _text(guid) and _integer(ord) and _integer(value)):
        return None
    if kind == "flag" and 0 <= ord < 10 and 0 <= value <= 7:
        return Change(id, guid, ord, kind, value)
    if kind == "suspended" and 0 <= ord < 10 and value in (0, 1):
        return Change(id, guid, ord, kind, value)
    if kind == "leech" and ord == LEECH and value in (0, 1):
        return Change(id, guid, ord, kind, value)
    return None


def parse_changes(text: str) -> tuple[list[Change], list[str]]:
    """The changes in the file's text, and a sentence for everything that was ignored. An entry that is not exactly what Mufradat writes is ignored."""
    try:
        data = json.loads(text)
    except ValueError:
        return [], ["The changes file is not valid JSON, so nothing was applied."]
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("changes"), list):
        return [], ["The changes file is not in a format this add-on knows, so nothing was applied."]
    entries = data["changes"]
    if len(entries) > MAX_CHANGES:
        return [], [f"The changes file lists more than {MAX_CHANGES} changes, so nothing was applied."]
    changes: list[Change] = []
    problems: list[str] = []
    seen: set[str] = set()
    for position, item in enumerate(entries, start=1):
        change = _change(item)
        if change is None or change.id in seen:
            problems.append(f"Change {position} was ignored.")
            continue
        seen.add(change.id)
        changes.append(change)
    return changes, problems


def _target(col, change: Change) -> tuple[int, int | None] | None:
    """The note, and for a flag or suspension the card, that a change is about; None while Anki does not have them yet."""
    note = col.db.scalar("select id from notes where guid = ?", change.guid)
    if note is None:
        return None
    if change.field == "leech":
        return note, None
    card = col.db.scalar("select id from cards where nid = ? and ord = ?", note, change.ord)
    return None if card is None else (note, card)


def has_work(col, changes: Iterable[Change], already_applied: set[str]) -> bool:
    """Whether some change that has not been applied can be applied now. Looks only."""
    return any(c.id not in already_applied and _target(col, c) is not None for c in changes)


def apply_changes(col, changes: Iterable[Change], already_applied: set[str]) -> Report:
    """Applies each change that has not been applied before. One whose Anki note or Anki card is not in the collection yet is blocked until the next time."""
    report = Report()
    for change in changes:
        if change.id in already_applied:
            continue
        target = _target(col, change)
        if target is None:
            report.blocked.append(change.id)
            continue
        note, card = target
        if card is None:
            (col.tags.bulk_add if change.value else col.tags.bulk_remove)([note], "leech")
        elif change.field == "flag":
            col.set_user_flag_for_cards(change.value, [card])
        else:
            suspended = col.db.scalar("select queue from cards where id = ?", card) == -1
            # Only a suspended Anki card is brought back, so a buried Anki card stays buried.
            if change.value and not suspended:
                col.sched.suspend_cards([card])
            elif not change.value and suspended:
                col.sched.unsuspend_cards([card])
        report.applied.append(change.id)
    return report


def _applied_ids(path: str) -> set[str]:
    try:
        if os.path.getsize(path) > MAX_FILE_BYTES:
            return set()
        with open(path, encoding="utf8") as file:
            data = json.load(file)
        listed = data.get("applied") if isinstance(data, dict) else None
        return {i for i in listed if isinstance(i, str)} if isinstance(listed, list) else set()
    except (OSError, ValueError):
        return set()


def _write(path: str, body: object) -> None:
    temporary = f"{path}.{os.getpid()}.tmp"
    with open(temporary, "w", encoding="utf8") as file:
        json.dump(body, file)
    os.replace(temporary, path)


def _read_changes(changes_file: str) -> tuple[list[Change], list[str]]:
    """The changes in the file, and what was wrong with it or its entries. A file that is not there has none and nothing wrong."""
    try:
        if os.path.getsize(changes_file) > MAX_FILE_BYTES:
            return [], ["The changes file is too large, so nothing was applied."]
        with open(changes_file, encoding="utf8") as file:
            text = file.read()
    except FileNotFoundError:
        return [], []
    except OSError as error:
        return [], [f"The changes file could not be read: {error.strerror or error}."]
    return parse_changes(text)


def has_pending(col, changes_file: str, applied_file: str) -> bool:
    """Whether running now would apply something. Looks only."""
    changes, _ = _read_changes(changes_file)
    return has_work(col, changes, _applied_ids(applied_file))


def run(col, changes_file: str, applied_file: str) -> Report:
    """Reads Mufradat's list, applies what is new, and says which ids it has applied: every one Mufradat still lists that has been applied, now or before."""
    if not os.path.exists(changes_file):
        return Report()
    changes, problems = _read_changes(changes_file)
    if not changes and problems:
        return Report(problems=problems)
    before = _applied_ids(applied_file)
    report = apply_changes(col, changes, before)
    report.problems = problems
    listed = {change.id for change in changes}
    now = sorted((before | set(report.applied)) & listed)
    if now != sorted(before) or not os.path.exists(applied_file):
        _write(applied_file, {"applied": now})
    return report
