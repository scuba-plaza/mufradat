export {};

const ROOT = "Arabic MSA Core";
const rows = '[aria-label="Word list"] > li';
const tabs = 'nav[aria-label="Status"]';
const bar = '[role="toolbar"]';
const suspendButton = '[title="Suspend word"]';
const unsuspendButton = '[title="Unsuspend word"]';

/** Opens the card of a word, once the page is ready to take input. */
function openWord(rank: number) {
  cy.visit(`/open?rank=${rank}`);
  cy.hydrated(suspendButton);
}

type Changes = { changes: { id: string; guid: string; ord: number; field: string; value: number }[] };

describe("suspending a word", () => {
  afterEach(() => {
    cy.task("ankiChanges").then((file) => cy.task("ankiApplied", (file as Changes).changes.map((c) => c.id)));
    cy.task("ankiCollection", { decks: [ROOT], notes: [] });
    cy.request("POST", "/api/anki/sync");
    cy.task("ankiApplied", null);
  });

  it("suspends a word with one click and keeps it in the list, marked, where a search finds it", () => {
    openWord(30);
    cy.get('[aria-label="Arabic headword"]').invoke("val").then((value) => {
      const lemma = String(value);
      cy.get(suspendButton).click();
      cy.get(unsuspendButton).should("be.visible");
      cy.get(bar).should("contain", "Suspended");
      cy.visit("/?q=rank%3A30");
      cy.get(rows).should("have.length", 1).first().should("contain", lemma).and("contain", "suspended");
      cy.visit("/?q=status%3Asuspended");
      cy.get(rows).contains(lemma).should("exist");
    });
  });

  it("keeps the approval, asks nothing, and tells Anki to suspend both of its cards", () => {
    cy.finishCard(32);
    cy.location("pathname").then((card) => {
      const id = card.split("/").pop()!;
      cy.request("POST", `/api/notes/${id}/approve`, {});
      cy.visit(card);
      cy.hydrated(suspendButton);
      cy.get(suspendButton).click();
      cy.get("dialog[open]").should("not.exist");
      cy.get(unsuspendButton).should("be.visible");
      cy.get(bar).should("contain", "Suspended");
      cy.get(bar).contains("button", "Unsuspend").should("be.visible");
      cy.get(bar).contains("button", "Approve").should("not.exist");
      cy.task("ankiChanges").then((file) => {
        expect((file as Changes).changes.filter((c) => c.guid === id).map((c) => [c.ord, c.field, c.value])).to.deep.equal([[0, "suspended", 1], [1, "suspended", 1]]);
      });
      cy.get(bar).contains("button", "Unsuspend").click();
      cy.get(suspendButton).should("be.visible");
      cy.get(bar).contains("a", "Next").should("be.visible");
      cy.get(bar).contains("button", "Approve").should("not.exist");
      cy.task("ankiChanges").then((file) => {
        expect((file as Changes).changes.filter((c) => c.guid === id).map((c) => [c.ord, c.field, c.value])).to.deep.equal([[0, "suspended", 0], [1, "suspended", 0]]);
      });
    });
  });

  it("comes back to the state it had once it is unsuspended", () => {
    openWord(31);
    cy.get(suspendButton).click();
    cy.get(unsuspendButton).click();
    cy.get(suspendButton).should("be.visible");
    cy.visit("/?q=rank%3A31");
    cy.wordRow(31).should("exist").and("not.contain", "suspended");
    cy.visit("/?q=status%3Asuspended%20rank%3A31");
    cy.contains("Nothing matches");
  });

  it("has a tab of its own, with the count of suspended words", () => {
    openWord(34);
    cy.get(suspendButton).click();
    cy.get(unsuspendButton).should("be.visible");
    cy.visit("/");
    cy.get(tabs).contains("a", "Suspended").invoke("text").then((label) => {
      expect(Number(label.match(/\d+/)![0])).to.be.at.least(1);
    });
    cy.get(tabs).contains("a", "Suspended").click();
    cy.location("search").should("eq", "?q=status%3Asuspended");
    cy.get(tabs).contains("a", "Suspended").should("have.attr", "aria-current", "page");
    cy.get(rows).first().should("contain", "suspended");
  });

  it("is skipped by the keyboard arrows over the whole list, which still lead away from a suspended card", () => {
    openWord(133);
    cy.get(suspendButton).click();
    cy.get(unsuspendButton).should("be.visible");
    cy.get("body").type("{ctrl}{rightarrow}");
    cy.contains("Word 134 of 5000");
    cy.hydrated('[aria-label="Arabic headword"]');
    cy.get("body").type("{ctrl}{leftarrow}");
    cy.contains("Word 132 of 5000");
  });
});
