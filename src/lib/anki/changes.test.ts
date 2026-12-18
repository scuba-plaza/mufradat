import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APPLIED_FILE, CHANGES_FILE, ingestAcks, readApplied, writeChanges } from "./changes";
import { openStore } from "../store";

let dir = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-changes-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const kitab = { headword: "كِتَاب", english: "book", pos: "noun" as const, rank: 120 };
const changes = () => JSON.parse(fs.readFileSync(path.join(dir, CHANGES_FILE), "utf8"));
const applied = (body: unknown) => fs.writeFileSync(path.join(dir, APPLIED_FILE), typeof body === "string" ? body : JSON.stringify(body));

describe("telling the add-on what to change in Anki", () => {
  it("writes the edits Anki has yet to take, each with its id, the Anki note's guid, and a plain number for the value", () => {
    const s = openStore(dir);
    const a = s.createWord(kitab);
    const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
    s.requestAnkiChange(a.id, 1, "flag", 7);
    s.requestAnkiChange(b.id, -1, "leech", 1);
    s.requestAnkiChange(b.id, 0, "suspended", 0);
    writeChanges(s);
    const file = changes();
    expect(file.version).toBe(1);
    expect(file.changes).toHaveLength(3);
    expect(file.changes).toEqual(s.pendingAnkiChanges());
    expect(file.changes.find((c: { guid: string; field: string }) => c.guid === a.id)).toMatchObject({ ord: 1, field: "flag", value: 7 });
    expect(fs.readdirSync(dir).filter((f) => f.includes("tmp"))).toEqual([]);
  });

  it("lists nothing once every edit has been taken or taken back", () => {
    const s = openStore(dir);
    const a = s.createWord(kitab);
    s.requestAnkiChange(a.id, 0, "flag", 7);
    s.requestAnkiChange(a.id, 1, "flag", 7);
    s.markAnkiApplied(s.pendingAnkiChanges().filter((p) => p.ord === 0).map((p) => p.id));
    s.requestAnkiChange(a.id, 1, "flag", null);
    writeChanges(s);
    expect(changes()).toEqual({ version: 1, changes: [] });
  });
});

describe("hearing back from the add-on", () => {
  it("reads the ids it has applied, and nothing from a file that is missing, damaged or not what it should be", () => {
    expect(readApplied(dir)).toEqual([]);
    applied({ applied: ["a", "b"] });
    expect(readApplied(dir)).toEqual(["a", "b"]);
    for (const bad of ["not json", "[]", "null", '{"applied": "a"}', '{"applied": {"a": 1}}', "{}"]) {
      applied(bad);
      expect(readApplied(dir)).toEqual([]);
    }
    applied({ applied: ["a", 3, null, { x: 1 }, "", "b"] });
    expect(readApplied(dir)).toEqual(["a", "b"]);
  });

  it("takes only the ids of the files it is told about, a hundred thousand at most", () => {
    applied({ applied: Array.from({ length: 150_000 }, (_, i) => `id${i}`) });
    expect(readApplied(dir)).toHaveLength(100_000);
  });

  it("marks the edits it has applied as taken and stops asking for them, and no other", () => {
    const s = openStore(dir);
    const a = s.createWord(kitab);
    s.requestAnkiChange(a.id, 0, "flag", 7);
    s.requestAnkiChange(a.id, 1, "flag", 1);
    writeChanges(s);
    const [first, second] = s.pendingAnkiChanges();
    applied({ applied: [first.id, "an-id-nobody-knows"] });
    expect(ingestAcks(s)).toBe(1);
    expect(changes().changes).toEqual([second]);
    expect(s.getWord(a.id)!.anki.waiting.map((e) => [e.ord, e.waiting])).toEqual([[1, true]]);
    expect(s.getWord(a.id)!.anki.cards.map((c) => c.flag)).toEqual([7, 1]);
    expect(ingestAcks(s)).toBe(0);
  });

  it("does not let an old id take a newer edit of the same thing", () => {
    const s = openStore(dir);
    const a = s.createWord(kitab);
    s.requestAnkiChange(a.id, 0, "flag", 7);
    const [old] = s.pendingAnkiChanges();
    s.requestAnkiChange(a.id, 0, "flag", 2);
    applied({ applied: [old.id] });
    expect(ingestAcks(s)).toBe(0);
    expect(s.getWord(a.id)!.anki.waiting).toEqual([{ ord: 0, field: "flag", value: 2, waiting: true }]);
  });
});
