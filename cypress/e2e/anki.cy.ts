export {};

const ROOT = "Arabic MSA Core";
const dialog = "dialog[open]";
const ranks = { flagged: 4411, quiet: 4412, absent: 4413 };
const ids: Record<number, string> = {};
const FAR_FUTURE = 4_102_444_800;

function sync() {
  cy.visit("/");
  cy.menuItem("Sync with Anki");
  cy.get(dialog).should("contain", "Sync with Anki");
  cy.get(dialog).contains("button", "Sync").click();
}

describe("syncing with Anki", () => {
  before(() => {
    for (const rank of Object.values(ranks)) {
      cy.visit(`/open?rank=${rank}`);
      cy.location("pathname").then((path) => {
        ids[rank] = path.split("/").pop()!;
      });
    }
  });

  afterEach(() => {
    cy.task("ankiCollection", { decks: [ROOT], notes: [] });
    cy.request("POST", "/api/anki/sync");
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
    cy.get(`${dialog} [role="status"]`).should("contain", "2 cards here are in Anki, 4 Anki cards.");
    cy.get(`${dialog} [role="status"]`).should("contain", "Flagged: 1 Hint missing, 1 Audio wrong.");
    cy.get(`${dialog} [role="status"]`).should("contain", "1 suspended, 1 leech, 1 marked.");
    cy.get(`${dialog} [role="status"]`).should("contain", "1 changed here since Anki had it: export again to update.");
    cy.axe(dialog);
    cy.colorScheme("dark");
    cy.axe(dialog);
    cy.colorScheme("light");
    cy.get(dialog).contains("button", "Close").click();

    cy.visit(`/?q=rank:${ranks.flagged}-${ranks.absent}`);
    cy.hydrated('button[aria-label="Menu"]');
    cy.wordRow(ranks.flagged).within(() => {
      for (const text of ["Purple flag: Hint missing", "Red flag: Audio wrong", "Suspended in Anki", "Leech in Anki", "Marked in Anki"]) {
        cy.get(`[title="${text}"]`).should("exist");
        cy.contains(".sr-only", text).should("exist");
      }
    });
    cy.wordRow(ranks.quiet).find("[data-anki-marks]").should("not.exist");
    cy.wordRow(ranks.absent).find("[data-anki-marks]").should("not.exist");
    cy.axe();
    cy.colorScheme("dark");
    cy.axe();
    cy.colorScheme("light");

    for (const [query, rank] of [["fix:hint", ranks.flagged], ["flag:red", ranks.flagged], ["anki:leech", ranks.flagged], ["anki:suspended", ranks.flagged], ["anki:changed", ranks.flagged], ["anki:missing rank:4413", ranks.absent]] as const) {
      cy.visit(`/?q=${encodeURIComponent(query)}`);
      cy.get('[aria-label="Word list"] > li').should("have.length", 1);
      cy.wordRow(rank).should("exist");
    }
    cy.visit(`/?q=${encodeURIComponent("fix:audio -anki:suspended")}`);
    cy.get('[aria-label="Word list"] > li').should("have.length", 0);

    cy.visit(`/cards/${ids[ranks.flagged]}`);
    cy.get('section[aria-label="In Anki"]').within(() => {
      cy.contains("li", "Recognition").should("contain", "Purple flag: Hint missing").and("contain", ROOT);
      cy.contains("li", "Production").should("contain", "Red flag: Audio wrong").and("contain", "Suspended").and("contain", `${ROOT}::Lec 2`);
      cy.contains("Leech and Marked");
      cy.contains("Changed here since Anki last had it");
    });
    cy.axe();
    cy.colorScheme("dark");
    cy.axe();
    cy.visit(`/cards/${ids[ranks.absent]}`);
    cy.get('section[aria-label="In Anki"]').should("contain", "Not in Anki.");
  });

  it("says in words what is wrong when the collection cannot be read, and changes nothing", () => {
    cy.task("removeAnkiCollection");
    sync();
    cy.get(`${dialog} [role="alert"]`).should("contain", "There is no Anki collection at").and("contain", "Set anki_collection in config.toml.");
    cy.axe(dialog);
    cy.get(dialog).contains("button", "Close").click();
    cy.visit(`/cards/${ids[ranks.flagged]}`);
    cy.get('section[aria-label="In Anki"]').should("not.contain", "Purple flag");
  });
});
