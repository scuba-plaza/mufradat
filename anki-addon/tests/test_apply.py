"""Tests of what the add-on does to a collection, run with Anki's own library on throwaway collections.

    cd anki-addon && python -m unittest discover -s tests

The library is `pip install anki`, or the Python that ships with Anki.
"""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "mufradat"))

import apply as mufradat  # noqa: E402  (the add-on's module, found by the path above)
from anki.collection import Collection  # noqa: E402

REVIEW_DATA = '{"s":31.5,"d":4.2,"dr":0.9,"decay":0.265}'
# What learning is: everything an Anki card remembers, apart from the three things the add-on may change (flag, queue, and the usual mod and usn).
LEARNING = "type, ivl, due, factor, reps, lapses, left, odue, odid, data"


def change(id, guid, field, value, ord=0):
    return mufradat.Change(id=id, guid=guid, ord=-1 if field == "leech" else ord, field=field, value=value)


class CollectionTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.col = Collection(os.path.join(self.dir.name, "collection.anki2"))
        self.addCleanup(self.col.close)
        self.deck = self.col.decks.id("Arabic MSA Core")

    def add_note(self, guid, tags="", cards=2):
        model = self.col.models.by_name("Basic (and reversed card)" if cards == 2 else "Basic")
        note = self.col.new_note(model)
        note["Front"], note["Back"] = guid, "x"
        for tag in tags.split():
            note.add_tag(tag)
        self.col.add_note(note, self.deck)
        self.col.db.execute("update notes set guid = ? where id = ?", guid, note.id)
        return note.id

    def card(self, guid, ord=0):
        return self.col.db.scalar("select c.id from cards c join notes n on n.id = c.nid where n.guid = ? and c.ord = ?", guid, ord)

    def flag(self, guid, ord=0):
        return self.col.db.scalar("select flags & 7 from cards where id = ?", self.card(guid, ord))

    def queue(self, guid, ord=0):
        return self.col.db.scalar("select queue from cards where id = ?", self.card(guid, ord))

    def tags(self, guid):
        return self.col.db.scalar("select tags from notes where guid = ?", guid).split()

    def apply(self, changes, applied=()):
        return mufradat.apply_changes(self.col, changes, set(applied))

    def learn(self, guid):
        """Gives the note's cards a real history: one card in review, one in learning, each with memory state and three reviews."""
        # A review Anki card is due on a day number; an Anki card in learning is due at a moment, in seconds.
        for ord, (type_, queue, ivl, due, left) in enumerate([(2, 2, 30, self.col.sched.today + 30, 0), (1, 1, 0, int(time.time()) + 600, 1001)]):
            cid = self.card(guid, ord)
            self.col.db.execute(
                "update cards set type=?, queue=?, ivl=?, due=?, left=?, reps=5, lapses=1, factor=2500, data=?, mod=1790000000, usn=-1 where id=?",
                type_, queue, ivl, due, left, REVIEW_DATA, cid,
            )
            for k in range(3):
                self.col.db.execute("insert into revlog values (?,?,?,?,?,?,?,?,?)", 1790000000000 + k * 1000 + cid % 997, cid, -1, 3, 10 * (k + 1), 5, 2500, 4000, 1)

    def memory(self, guid):
        cards = self.col.db.all(f"select ord, {LEARNING} from cards where nid = (select id from notes where guid = ?) order by ord", guid)
        log = self.col.db.all("select * from revlog where cid in (select id from cards where nid = (select id from notes where guid = ?)) order by id", guid)
        return cards, log


class FlagsAndSuspension(CollectionTest):
    def test_a_flag_goes_to_the_card_it_names_and_to_no_other(self):
        self.add_note("a")
        self.add_note("b")
        report = self.apply([change("1", "a", "flag", 3, ord=1)])
        self.assertEqual([self.flag("a", 0), self.flag("a", 1), self.flag("b", 0), self.flag("b", 1)], [0, 3, 0, 0])
        self.assertEqual((report.applied, report.blocked), (["1"], []))

    def test_a_flag_clears_with_zero(self):
        self.add_note("a")
        self.col.set_user_flag_for_cards(7, [self.card("a", 0)])
        self.apply([change("1", "a", "flag", 0)])
        self.assertEqual(self.flag("a", 0), 0)

    def test_a_card_is_suspended_and_brought_back_by_itself(self):
        self.add_note("a")
        self.apply([change("1", "a", "suspended", 1, ord=1)])
        self.assertEqual([self.queue("a", 0), self.queue("a", 1)], [0, -1])
        self.apply([change("2", "a", "suspended", 0, ord=1)])
        self.assertEqual([self.queue("a", 0), self.queue("a", 1)], [0, 0])

    def test_unsuspending_never_brings_back_a_buried_card_and_suspending_twice_changes_nothing(self):
        self.add_note("a")
        self.col.sched.bury_cards([self.card("a", 0)])
        self.assertEqual(self.queue("a", 0), -3)
        self.apply([change("1", "a", "suspended", 0)])
        self.assertEqual(self.queue("a", 0), -3)
        self.apply([change("2", "a", "suspended", 1, ord=1), change("3", "a", "suspended", 1, ord=1)])
        self.assertEqual(self.queue("a", 1), -1)


class Leech(CollectionTest):
    def test_the_tag_is_added_and_removed_and_the_other_tags_stay(self):
        self.add_note("a", tags="lec_2 pos::noun")
        self.apply([change("1", "a", "leech", 1)])
        self.assertEqual(sorted(self.tags("a")), ["lec_2", "leech", "pos::noun"])
        self.apply([change("2", "a", "leech", 1)])
        self.assertEqual(sorted(self.tags("a")), ["lec_2", "leech", "pos::noun"])
        self.apply([change("3", "a", "leech", 0)])
        self.assertEqual(sorted(self.tags("a")), ["lec_2", "pos::noun"])
        self.apply([change("4", "a", "leech", 0)])
        self.assertEqual(sorted(self.tags("a")), ["lec_2", "pos::noun"])


class LearningIsNeverLost(CollectionTest):
    """The reason for doing this inside Anki: whatever is changed, what the card has learned stays exactly as it was."""

    def test_review_and_learning_cards_keep_every_memory_column_and_review_through_every_change(self):
        self.add_note("a", tags="lec_2")
        self.learn("a")
        before = self.memory("a")
        steps = [
            [change("1", "a", "flag", 3, ord=0), change("2", "a", "flag", 7, ord=1)],
            [change("3", "a", "suspended", 1, ord=0), change("4", "a", "suspended", 1, ord=1)],
            [change("5", "a", "leech", 1)],
            [change("6", "a", "suspended", 0, ord=0), change("7", "a", "suspended", 0, ord=1)],
            [change("8", "a", "flag", 0, ord=0), change("9", "a", "flag", 0, ord=1), change("10", "a", "leech", 0)],
        ]
        for i, step in enumerate(steps):
            report = self.apply(step)
            self.assertEqual(len(report.applied), len(step))
            cards, log = self.memory("a")
            self.assertEqual(cards, before[0], f"a card's memory changed in step {i + 1}")
            self.assertEqual(log, before[1], f"the review history changed in step {i + 1}")
        self.assertEqual([self.queue("a", 0), self.queue("a", 1)], [2, 1])
        self.assertEqual(sorted(self.tags("a")), ["lec_2"])

    def test_a_suspended_card_keeps_its_place_in_learning_and_comes_back_to_it(self):
        self.add_note("a")
        self.learn("a")
        self.apply([change("1", "a", "suspended", 1, ord=1)])
        self.assertEqual(self.queue("a", 1), -1)
        self.assertEqual(self.col.db.first("select type, left, ivl from cards where id = ?", self.card("a", 1)), [1, 1001, 0])
        self.apply([change("2", "a", "suspended", 0, ord=1)])
        self.assertEqual(self.queue("a", 1), 1)


class Waiting(CollectionTest):
    def test_a_change_for_a_note_or_card_not_in_anki_yet_waits_and_applies_once_it_is(self):
        self.add_note("one-card", cards=1)
        blocked = [change("1", "later", "flag", 3), change("2", "one-card", "flag", 3, ord=1), change("3", "later", "leech", 1)]
        report = self.apply(blocked)
        self.assertEqual((report.applied, sorted(report.blocked)), ([], ["1", "2", "3"]))
        self.add_note("later")
        report = self.apply(blocked)
        self.assertEqual((sorted(report.applied), report.blocked), (["1", "3"], ["2"]))
        self.assertEqual(self.flag("later"), 3)
        self.assertIn("leech", self.tags("later"))


class HasWork(CollectionTest):
    def test_is_true_only_while_a_change_that_can_be_applied_now_is_unapplied(self):
        self.add_note("a", cards=1)
        edits = [change("1", "a", "flag", 3), change("2", "later", "flag", 3), change("3", "a", "flag", 3, ord=1)]
        self.assertTrue(mufradat.has_work(self.col, edits, set()))
        self.assertFalse(mufradat.has_work(self.col, edits, {"1"}))
        self.assertFalse(mufradat.has_work(self.col, [], set()))
        self.add_note("later")
        self.assertTrue(mufradat.has_work(self.col, edits, {"1"}))
        self.assertFalse(mufradat.has_work(self.col, edits, {"1", "2"}))

    def test_changes_nothing(self):
        self.add_note("a")
        mufradat.has_work(self.col, [change("1", "a", "flag", 3), change("2", "a", "leech", 1)], set())
        self.assertEqual((self.flag("a"), self.tags("a")), (0, []))


class AsOneUndoStep(CollectionTest):
    def test_all_the_changes_of_a_run_undo_together_and_leave_what_was_learned_alone(self):
        self.add_note("a")
        self.learn("a")
        before = self.memory("a")
        position = self.col.add_custom_undo_entry("Apply Mufradat changes")
        report = self.apply([change("1", "a", "flag", 3), change("2", "a", "suspended", 1), change("3", "a", "leech", 1)])
        changes = self.col.merge_undo_entries(position)
        self.assertEqual(len(report.applied), 3)
        self.assertTrue(changes.note or changes.card)
        self.assertEqual(self.col.undo_status().undo, "Apply Mufradat changes")
        self.col.undo()
        self.assertEqual([self.flag("a"), self.queue("a"), self.tags("a")], [0, 2, []])
        self.assertEqual(self.memory("a"), before)


class OnceOnly(CollectionTest):
    def test_an_edit_applied_before_is_not_applied_again_so_a_flag_changed_in_anki_stays(self):
        self.add_note("a")
        edits = [change("1", "a", "flag", 3), change("2", "a", "suspended", 1)]
        self.apply(edits)
        self.col.set_user_flag_for_cards(5, [self.card("a", 0)])
        self.col.sched.unsuspend_cards([self.card("a", 0)])
        report = self.apply(edits, applied={"1", "2"})
        self.assertEqual(report.applied, [])
        self.assertEqual([self.flag("a"), self.queue("a")], [5, 0])


class Reading(unittest.TestCase):
    def parse(self, body):
        return mufradat.parse_changes(body if isinstance(body, str) else json.dumps(body))

    def test_reads_what_mufradat_writes(self):
        changes, problems = self.parse({"version": 1, "changes": [
            {"id": "x", "guid": "g", "ord": 1, "field": "flag", "value": 7},
            {"id": "y", "guid": "g", "ord": -1, "field": "leech", "value": 1},
            {"id": "z", "guid": "g", "ord": 0, "field": "suspended", "value": 0},
        ]})
        self.assertEqual(problems, [])
        self.assertEqual(changes, [change("x", "g", "flag", 7, ord=1), change("y", "g", "leech", 1), change("z", "g", "suspended", 0)])

    def test_ignores_each_entry_it_cannot_trust_and_says_so(self):
        good = {"id": "ok", "guid": "g", "ord": 0, "field": "flag", "value": 1}
        bad = [
            {**good, "id": "a", "value": 8}, {**good, "id": "b", "value": "3"}, {**good, "id": "c", "value": True},
            {**good, "id": "d", "value": 2.0}, {**good, "id": "e", "field": "suspended", "value": 2}, {**good, "id": "f", "field": "colour"},
            {**good, "id": "g", "field": "leech", "ord": 0, "value": 1}, {**good, "id": "h", "ord": -1}, {**good, "id": "i", "ord": True},
            {**good, "id": ""}, {**good, "guid": 5}, {k: v for k, v in good.items() if k != "id"}, "text", None, [], {**good, "id": "x" * 101},
            {**good, "id": "ok"},
        ]
        changes, problems = self.parse({"version": 1, "changes": [good, *bad]})
        self.assertEqual([c.id for c in changes], ["ok"])
        self.assertEqual(len(problems), len(bad))

    def test_ignores_a_file_that_is_not_what_mufradat_writes(self):
        for body in ["not json", "[]", "null", '{"version": 2, "changes": []}', '{"version": 1}', '{"version": 1, "changes": {}}']:
            changes, problems = self.parse(body)
            self.assertEqual((changes, len(problems)), ([], 1), body)

    def test_ignores_a_file_with_more_changes_than_anyone_makes_by_hand(self):
        entries = [{"id": str(i), "guid": "g", "ord": 0, "field": "flag", "value": 1} for i in range(mufradat.MAX_CHANGES + 1)]
        self.assertEqual(self.parse({"version": 1, "changes": entries})[0], [])


class Files(CollectionTest):
    def setUp(self):
        super().setUp()
        self.changes_file = os.path.join(self.dir.name, "anki-changes.json")
        self.applied_file = os.path.join(self.dir.name, "anki-applied.json")

    def write(self, ids_and_values):
        entries = [{"id": i, "guid": "a", "ord": 0, "field": "flag", "value": v} for i, v in ids_and_values]
        Path(self.changes_file).write_text(json.dumps({"version": 1, "changes": entries}))

    def applied(self):
        return json.loads(Path(self.applied_file).read_text())["applied"]

    def test_applies_what_the_changes_file_lists_and_says_which_in_the_applied_file(self):
        self.add_note("a")
        self.write([("1", 3)])
        self.assertEqual(mufradat.run(self.col, self.changes_file, self.applied_file).applied, ["1"])
        self.assertEqual((self.flag("a"), self.applied()), (3, ["1"]))

    def test_forgets_an_id_once_mufradat_no_longer_lists_it_and_keeps_the_ones_it_still_does(self):
        self.add_note("a")
        self.write([("1", 3), ("2", 4)])
        mufradat.run(self.col, self.changes_file, self.applied_file)
        self.write([("2", 4)])
        mufradat.run(self.col, self.changes_file, self.applied_file)
        self.assertEqual(self.applied(), ["2"])

    def test_never_applies_a_listed_edit_twice_across_runs(self):
        self.add_note("a")
        self.write([("1", 3)])
        mufradat.run(self.col, self.changes_file, self.applied_file)
        self.col.set_user_flag_for_cards(5, [self.card("a")])
        report = mufradat.run(self.col, self.changes_file, self.applied_file)
        self.assertEqual((report.applied, self.flag("a")), ([], 5))

    def test_does_nothing_when_there_is_no_changes_file_or_it_cannot_be_read(self):
        self.add_note("a")
        report = mufradat.run(self.col, self.changes_file, self.applied_file)
        self.assertEqual((report.applied, report.problems, os.path.exists(self.applied_file)), ([], [], False))
        Path(self.changes_file).write_text("not json")
        report = mufradat.run(self.col, self.changes_file, self.applied_file)
        self.assertEqual((report.applied, len(report.problems)), ([], 1))
        self.assertEqual(self.flag("a"), 0)

    def test_knows_from_the_files_whether_there_is_anything_to_apply_without_applying_it(self):
        self.assertFalse(mufradat.has_pending(self.col, self.changes_file, self.applied_file))
        self.write([("1", 3)])
        self.assertFalse(mufradat.has_pending(self.col, self.changes_file, self.applied_file))
        self.add_note("a")
        self.assertTrue(mufradat.has_pending(self.col, self.changes_file, self.applied_file))
        self.assertEqual(self.flag("a"), 0)
        mufradat.run(self.col, self.changes_file, self.applied_file)
        self.assertFalse(mufradat.has_pending(self.col, self.changes_file, self.applied_file))
        Path(self.changes_file).write_text("not json")
        self.assertFalse(mufradat.has_pending(self.col, self.changes_file, self.applied_file))

    def test_leaves_no_half_written_file_behind(self):
        self.add_note("a")
        self.write([("1", 3)])
        mufradat.run(self.col, self.changes_file, self.applied_file)
        ours = sorted(f for f in os.listdir(self.dir.name) if not f.startswith("collection"))
        self.assertEqual(ours, ["anki-applied.json", "anki-changes.json"])


if __name__ == "__main__":
    unittest.main()
