export {};

const ROOT = "Arabic MSA Core";
const dialog = "dialog[open]";
const ranks = { flagged: 991, quiet: 992, absent: 993 };
const ids: Record<number, string> = {};
const FAR_FUTURE = 4_102_444_800;

function sync() {
  cy.visit("/");
  cy.menuItem("Sync with Anki");
  cy.get(dialog).should("contain", "Sync with Anki");
  cy.get(dialog).contains("button", "Sync").click();
}

const detailsButton = '[title="Details"]';
const ankiButton = '[title="In Anki"]';
const badges = `${ankiButton} [data-badge]`;
const panel = dialog;

/** The kinds of badge on the In Anki button of the card on screen, in order. */
const badgeKinds = () => cy.get(badges).then(($badges) => [...$badges].map((b) => b.getAttribute("data-badge")));

/** Opens the In Anki dialog of the card on screen, once the page takes input. */
function openAnki() {
  cy.hydrated(ankiButton);
  cy.get(ankiButton).click();
  cy.get(panel).should("be.visible").and("contain", " in Anki");
}

describe("Anki", () => {
  before(() => {
    for (const rank of Object.values(ranks)) {
      cy.visit(`/open?rank=${rank}`);
      cy.location("pathname").then((path) => {
        ids[rank] = path.split("/").pop()!;
      });
    }
  });

  afterEach(() => {
    cy.task("ankiChanges").then((file) => cy.task("ankiApplied", (file as { changes: { id: string }[] }).changes.map((c) => c.id)));
    cy.task("ankiCollection", { decks: [ROOT], notes: [] });
    cy.request("POST", "/api/anki/sync");
    cy.task("ankiApplied", null);
  });

  function fixture() {
    cy.task("ankiCollection", {
      decks: [ROOT, `${ROOT}::Lec 2`],
      notes: [
        {
          guid: ids[ranks.flagged],
          mod: 0,
          tags: " leech marked ",
          cards: [{ ord: 0, flags: 7, deck: ROOT }, { ord: 1, flags: 1, queue: -1, deck: `${ROOT}::Lec 2` }],
        },
        { guid: ids[ranks.quiet], mod: FAR_FUTURE, cards: [{ ord: 0, deck: ROOT }, { ord: 1, deck: ROOT }] },
      ],
    });
  }

  it("says in the menu dialog what Anki shows, and marks the cards it flags in the list, in search and on the card page", () => {
    fixture();
    sync();
    cy.get(dialog).should("contain", `Reads the Anki deck “${ROOT}” and its subdecks`);
    cy.get(`${dialog} [role="status"]`).should("contain", "2 words are in Anki, as 4 Anki cards: each word has a Recognition card, and the commonest also a Production card.");
    cy.get(`${dialog} [role="status"]`).should("contain", "Flagged Anki cards: 1 Hint missing, 1 Audio wrong.");
    cy.get(`${dialog} [role="status"]`).should("contain", "1 word with the leech tag, 1 word with the marked tag.");
    cy.get(`${dialog} [role="status"]`).should("contain", "1 word has only some of its Anki cards suspended.");
    cy.get(`${dialog} [role="status"]`).should("contain", "1 word changed in Mufradat since Anki had it: export again to update.");
    cy.axe(dialog);
    cy.colorScheme("dark");
    cy.axe(dialog);
    cy.colorScheme("light");
    cy.get(dialog).contains("button", "Close").click();

    cy.visit(`/?q=rank:${ranks.flagged}-${ranks.absent}`);
    cy.hydrated('button[aria-label="Menu"]');
    cy.wordRow(ranks.flagged).within(() => {
      for (const text of ["Purple flag: Hint missing", "Red flag: Audio wrong", "Leech in Anki", "Marked in Anki"]) {
        cy.get(`[title="${text}"]`).should("exist");
        cy.contains(".sr-only", text).should("exist");
      }
    });
    cy.wordRow(ranks.quiet).find("[data-badges]").should("not.exist");
    cy.wordRow(ranks.absent).find("[data-badges]").should("not.exist");
    cy.axe();
    cy.colorScheme("dark");
    cy.axe();
    cy.colorScheme("light");

    for (const [query, rank] of [["flag:hint", ranks.flagged], ["flag:red", ranks.flagged], ["anki:leech", ranks.flagged], ["anki:edited", ranks.flagged], [`anki:missing rank:${ranks.absent}`, ranks.absent]] as const) {
      cy.visit(`/?q=${encodeURIComponent(query)}`);
      cy.get('[aria-label="Word list"] > li').should("have.length", 1);
      cy.wordRow(rank).should("exist");
    }
    cy.visit(`/?q=${encodeURIComponent("flag:audio -anki:leech")}`);
    cy.get('[aria-label="Word list"] > li').should("have.length", 0);

    cy.visit(`/words/${ids[ranks.flagged]}`);
    cy.hydrated(ankiButton);
    badgeKinds().should("deep.equal", ["purple", "red", "partly-suspended", "leech", "marked"]);
    cy.get(`${badges}[data-badge="purple"]`).should("have.attr", "title", "Purple flag: Hint missing");
    cy.get(`${badges}[data-badge="partly-suspended"]`).should("have.attr", "title", "Only some Anki cards are suspended");
    cy.get(detailsButton).then(($details) => {
      cy.get(ankiButton).then(($anki) => {
        const details = $details[0].getBoundingClientRect();
        const seen = $anki[0].getBoundingClientRect();
        expect(seen.left).to.be.at.least(details.right);
        expect(Math.abs((seen.top + seen.bottom) / 2 - (details.top + details.bottom) / 2)).to.be.at.most(2);
      });
    });
    openAnki();
    cy.get(panel).within(() => {
      cy.get('select[aria-label="Recognition flag"]').should("have.value", "7");
      cy.contains("li", "Recognition").should("contain", ROOT);
      cy.get('select[aria-label="Production flag"]').should("have.value", "1");
      cy.contains("li", "Production").should("contain", `${ROOT}::Lec 2`).and("contain", "Suspended");
      cy.get('[aria-label="The word in Anki"]').should("contain", "Marked in Anki");
      cy.contains("label", "Leech in Anki").find("input").should("be.checked");
      cy.contains("Edited in Mufradat since Anki last had it");
    });
    cy.axe(dialog);
    cy.colorScheme("dark");
    cy.axe(dialog);
    cy.visit(`/words/${ids[ranks.absent]}`);
    cy.hydrated(ankiButton);
    cy.get(badges).should("not.exist");
    openAnki();
    cy.get(panel).should("contain", "Not in Anki.");
  });

  it("says in words what is wrong when the collection cannot be read, and changes nothing", () => {
    cy.task("removeAnkiCollection");
    sync();
    cy.get(`${dialog} [role="alert"]`).should("contain", "There is no Anki collection at").and("contain", "Set anki_collection in config.toml.");
    cy.axe(dialog);
    cy.get(dialog).contains("button", "Close").click();
    cy.visit(`/words/${ids[ranks.flagged]}`);
    cy.hydrated(ankiButton);
    cy.get(badges).should("not.exist");
    openAnki();
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "0");
  });

  it("changes the flags and the leech tag of a word from its page, says what is waiting for Anki, and takes a change back", () => {
    fixture();
    sync();
    cy.get(dialog).contains("button", "Close").click();
    cy.visit(`/words/${ids[ranks.flagged]}`);
    openAnki();
    cy.get(panel).should("not.contain", "waiting for Anki");

    cy.get('select[aria-label="Recognition flag"]').select("Green flag: Example poor");
    cy.get(panel).should("contain", "1 change is waiting for Anki.");
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "3");
    cy.get(panel).contains("li", "Production").contains("button", "Clear flag").click();
    cy.get('select[aria-label="Production flag"]').should("have.value", "0");
    cy.get(panel).contains("label", "Leech in Anki").find("input").uncheck();
    cy.get(panel).should("contain", "3 changes are waiting for Anki.");
    cy.get(panel).contains("li", "Production").should("not.contain", "Clear flag");
    badgeKinds().should("deep.equal", ["green", "partly-suspended", "marked", "waiting"]);

    cy.task("ankiChanges").then((file) => {
      const { changes } = file as { changes: { guid: string; ord: number; field: string; value: number }[] };
      expect(changes.map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).to.have.deep.members([
        { guid: ids[ranks.flagged], ord: 0, field: "flag", value: 3 },
        { guid: ids[ranks.flagged], ord: 1, field: "flag", value: 0 },
        { guid: ids[ranks.flagged], ord: -1, field: "leech", value: 0 },
      ]);
    });
    cy.axe(dialog);
    cy.colorScheme("dark");
    cy.axe(dialog);
    cy.colorScheme("light");

    cy.reload();
    openAnki();
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "3");
    cy.get('select[aria-label="Production flag"]').should("have.value", "0");
    cy.get(panel).should("contain", "3 changes are waiting for Anki.");
    for (const [query, count] of [["flag:green", 1], ["flag:purple", 0], ["flag:red", 0], ["anki:waiting", 1], ["anki:leech", 0]] as const) {
      cy.visit(`/?q=${encodeURIComponent(query)}`);
      cy.get('[aria-label="Word list"] > li').should("have.length", count);
    }

    cy.visit(`/words/${ids[ranks.flagged]}`);
    openAnki();
    cy.contains(`${panel} button`, "Discard").click();
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "7");
    cy.get('select[aria-label="Production flag"]').should("have.value", "1");
    cy.contains("label", "Leech in Anki").find("input").should("be.checked");
    cy.get(panel).should("not.contain", "waiting for Anki");
    cy.task("ankiChanges").then((file) => expect((file as { changes: unknown[] }).changes).to.have.length(0));
  });

  it("keeps a change that Anki has applied until the next sync shows what Anki has", () => {
    fixture();
    sync();
    cy.get(dialog).contains("button", "Close").click();
    cy.request("PUT", `/api/words/${ids[ranks.flagged]}/anki`, { field: "flag", ord: 0, value: 3 });
    cy.task("ankiChanges").then((file) => {
      const { changes } = file as { changes: { id: string }[] };
      expect(changes).to.have.length(1);
      cy.task("ankiApplied", changes.map((c) => c.id));
    });
    cy.visit(`/words/${ids[ranks.flagged]}`);
    openAnki();
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "3");
    cy.get(panel).should("not.contain", "waiting for Anki");
    cy.task("ankiChanges").then((file) => expect((file as { changes: unknown[] }).changes).to.have.length(0));
    cy.visit("/?q=anki%3Apending");
    cy.get('[aria-label="Word list"] > li').should("have.length", 0);

    cy.task("ankiCollection", {
      decks: [ROOT],
      notes: [{ guid: ids[ranks.flagged], mod: 0, cards: [{ ord: 0, flags: 3, deck: ROOT }, { ord: 1, flags: 1, deck: ROOT }] }],
    });
    cy.request("POST", "/api/anki/sync");
    cy.visit(`/words/${ids[ranks.flagged]}`);
    openAnki();
    cy.get('select[aria-label="Recognition flag"]').should("have.value", "3");
    cy.get(panel).should("not.contain", "waiting for Anki");
  });

  it("suspends a word from its page for both of its Anki cards, says the suspension waits for Anki, and lists it for the add-on", () => {
    fixture();
    sync();
    cy.get(dialog).contains("button", "Close").click();
    cy.visit(`/words/${ids[ranks.quiet]}`);
    openAnki();
    cy.contains(`${dialog} label`, "Suspended").find("input").check();
    cy.get(`${badges}[data-badge="suspended"]`).should("exist");
    cy.get(panel).should("contain", "1 change is waiting for Anki.");
    cy.task("ankiChanges").then((file) => {
      const { changes } = file as { changes: { guid: string; ord: number; field: string; value: number }[] };
      expect(changes.filter((c) => c.guid === ids[ranks.quiet]).map((c) => [c.ord, c.field, c.value])).to.deep.equal([[0, "suspended", 1], [1, "suspended", 1]]);
    });
    cy.visit(`/?q=${encodeURIComponent(`status:suspended rank:${ranks.quiet}`)}`);
    cy.get('[aria-label="Word list"] > li').should("have.length", 1);
  });

  it("counts a word as suspended when Anki suspends all of its cards, and not when it suspends only some", () => {
    cy.task("ankiCollection", {
      decks: [ROOT],
      notes: [
        { guid: ids[ranks.flagged], mod: FAR_FUTURE, cards: [{ ord: 0, queue: -1, deck: ROOT }, { ord: 1, deck: ROOT }] },
        { guid: ids[ranks.quiet], mod: FAR_FUTURE, cards: [{ ord: 0, queue: -1, deck: ROOT }, { ord: 1, queue: -1, deck: ROOT }] },
      ],
    });
    sync();
    cy.get(`${dialog} [role="status"]`).should("contain", "1 word suspended").and("contain", "1 word has only some of its Anki cards suspended.");
    cy.get(dialog).contains("button", "Close").click();
    cy.visit(`/?q=${encodeURIComponent(`status:suspended rank:${ranks.flagged}-${ranks.absent}`)}`);
    cy.get('[aria-label="Word list"] > li').should("have.length", 1);
    cy.wordRow(ranks.quiet).should("contain", "suspended");
    cy.visit(`/words/${ids[ranks.flagged]}`);
    cy.get(`${badges}[data-badge="partly-suspended"]`).should("exist");
    openAnki();
    cy.get(panel).contains("li", "Recognition").should("contain", "Suspended");
    cy.get(panel).contains("li", "Production").should("not.contain", "Suspended");
  });
});
