import { describe, expect, it } from "vitest";
import { deckPath, parseSubdeck, subdeckSlug, subdecksOf } from "./deck";

const ROOT = "Arabic MSA Core";
const parse = (raw: string, root = ROOT) => parseSubdeck(raw, root);

describe("the subdeck an export puts new Anki cards in", () => {
  it("is the root itself when left blank", () => {
    expect(parse("")).toEqual({ sub: null });
    expect(parse("   \t ")).toEqual({ sub: null });
  });

  it("is a name inside the root, trimmed in every part and written the way Anki writes it", () => {
    expect(parse("Lec 3")).toEqual({ sub: "Lec 3" });
    expect(parse("  Lec 3  ")).toEqual({ sub: "Lec 3" });
    expect(parse("Lec 3 :: Verbs ::  Form 2")).toEqual({ sub: "Lec 3::Verbs::Form 2" });
    expect(parse("Lec 3:Verbs")).toEqual({ sub: "Lec 3:Verbs" });
  });

  it("is Unicode-normalised, so one name is always one deck", () => {
    expect(parse("Café")).toEqual({ sub: "Café" });
    expect(parse("درس ١")).toEqual({ sub: "درس ١" });
  });

  it("refuses an empty part between the separators", () => {
    for (const raw of ["::Lec 3", "Lec 3::", "Lec 3::::Verbs", "Lec 3:: ::Verbs", "::"]) {
      expect(parse(raw), raw).toEqual({ error: "A subdeck name cannot have an empty part between ::." });
    }
  });

  it("refuses control characters, which include the separator Anki keeps inside its files and every kind of line break", () => {
    for (const raw of ["Lec\u001f3", "Lec\n3", "Lec\r3", "Lec\t3", "Lec\u00853", "Lec\u00003"]) {
      expect(parse(raw), JSON.stringify(raw)).toEqual({ error: "A subdeck name cannot hold control characters." });
    }
  });

  it("refuses more than 200 characters and takes exactly 200", () => {
    expect(parse("a".repeat(200))).toEqual({ sub: "a".repeat(200) });
    expect(parse("a".repeat(201))).toEqual({ error: "A subdeck name is at most 200 characters." });
  });

  it("refuses a name that starts with the root, since the root is put in front for you, but not one that only looks like it", () => {
    const refusal = { error: `Leave the Anki deck “${ROOT}” out of the subdeck name: it is added for you.` };
    expect(parse(ROOT)).toEqual(refusal);
    expect(parse(`${ROOT}::Lec 3`)).toEqual(refusal);
    expect(parse(`  ${ROOT.toLowerCase()} :: Lec 3`)).toEqual(refusal);
    expect(parse(`${ROOT} Extra`)).toEqual({ sub: `${ROOT} Extra` });
    expect(parse(`Lec 3::${ROOT}`)).toEqual({ sub: `Lec 3::${ROOT}` });
  });

  it("knows a root of its own that is itself nested", () => {
    expect(parse("Languages::Lec 3", "Languages::Arabic")).toEqual({ sub: "Languages::Lec 3" });
    expect(parse("Languages::Arabic::Lec 3", "Languages::Arabic")).toEqual({ error: "Leave the Anki deck “Languages::Arabic” out of the subdeck name: it is added for you." });
  });
});

describe("the part of a file name that says which subdeck", () => {
  it("is ASCII letters and digits, in lower case, joined by dashes, and empty for the root", () => {
    expect(subdeckSlug(null)).toBe("");
    expect(subdeckSlug("Lec 3")).toBe("lec-3");
    expect(subdeckSlug("Lec 3::Verbs")).toBe("lec-3-verbs");
    expect(subdeckSlug("درس")).toBe("");
    expect(subdeckSlug("a".repeat(100))).toBe("a".repeat(30));
  });
});

describe("the subdecks of the root among the decks Anki has", () => {
  it("are the decks inside the root, written without it, sorted, each once, and neither the root nor a deck outside it", () => {
    const decks = [ROOT, `${ROOT}::Lec 3`, `${ROOT}::Lec 2::Verbs`, `${ROOT}::Lec 3`, "Default", `${ROOT} Extra::Lec 1`, `Other::${ROOT}::Lec 9`];
    expect(subdecksOf(ROOT, decks)).toEqual(["Lec 2::Verbs", "Lec 3"]);
    expect(subdecksOf(ROOT, [])).toEqual([]);
  });

  it("are found whatever the case or Unicode form of the root, and for a root that is itself nested", () => {
    expect(subdecksOf(ROOT.toUpperCase(), [`${ROOT}::Lec 3`])).toEqual(["Lec 3"]);
    expect(subdecksOf("Café", ["Cafe\u0301::Lec 3"])).toEqual(["Lec 3"]);
    expect(subdecksOf("Languages::Arabic", ["Languages::Arabic::Lec 3", "Languages::Arabic", "Languages::French::Lec 1"])).toEqual(["Lec 3"]);
  });
});

describe("a deck name as Anki makes it", () => {
  it("is normalised, with each part between :: trimmed, and none when a part is empty", () => {
    expect(deckPath("Languages :: Arabic")).toBe("Languages::Arabic");
    expect(deckPath("Café")).toBe("Café");
    expect(deckPath("Arabic::")).toBeNull();
    expect(deckPath("::Arabic")).toBeNull();
    expect(deckPath("A::  ::B")).toBeNull();
  });
});
