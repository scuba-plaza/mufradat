export {};

const ROOT = "Arabic MSA Core";
const rows = '[aria-label="Word list"] > li';
const tabs = 'nav[aria-label="Status"]';
const bar = '[role="toolbar"]';
const tagsButton = '[title="Tags and details"]';
const pill = '[title^="Suspended"]';
const dialog = "dialog[open]";

/** The Suspended switch in the details of the open dialog. */
const suspension = () => cy.contains(`${dialog} label`, "Suspended").find("input");

/** Opens the card of a word, once the page is ready to take input. */
function openWord(rank: number) {
  cy.visit(`/open?rank=${rank}`);
  cy.hydrated(tagsButton);
}

/** Turns the Suspended switch in the details of the card on screen on or off, and closes the dialog. */
function setSuspended(on: boolean) {
  cy.get(tagsButton).click();
  if (on) suspension().check();
  else suspension().uncheck();
  suspension().should(on ? "be.checked" : "not.be.checked");
  cy.get(dialog).contains("button", "Done").click();
  cy.get(dialog).should("not.exist");
}

type Changes = { changes: { id: string; guid: string; ord: number; field: string; value: number }[] };

describe("suspending a word", () => {
  afterEach(() => {
    cy.task("ankiChanges").then((file) => cy.task("ankiApplied", (file as Changes).changes.map((c) => c.id)));
    cy.task("ankiCollection", { decks: [ROOT], notes: [] });
    cy.request("POST", "/api/anki/sync");
    cy.task("ankiApplied", null);
  });

  it("suspends a word from its details and keeps it in the list, marked, where a search finds it", () => {
    openWord(30);
    cy.get('[aria-label="Arabic headword"]').invoke("val").then((value) => {
      const headword = String(value);
      setSuspended(true);
      cy.get(pill).should("be.visible");
      cy.visit("/?q=rank%3A30");
      cy.get(rows).should("have.length", 1).first().should("contain", headword).and("contain", "suspended");
      cy.visit("/?q=status%3Asuspended");
      cy.get(rows).contains(headword).should("exist");
    });
  });

  it("says plainly on the card that the word is suspended, without opening the details, and the bar below says nothing long", () => {
    openWord(35);
    cy.get(pill).should("not.exist");
    setSuspended(true);
    cy.get(pill).should("be.visible").and("contain", "Suspended");
    cy.get(bar).should("not.contain", "skip");
    cy.get(bar).contains("a", "Next").should("be.visible");
    cy.get(bar).contains("button", "Unsuspend").should("not.exist");
    cy.get(bar).contains("button", "Approve").should("not.exist");
    cy.axe();
    cy.colorScheme("dark");
    cy.axe();
    cy.colorScheme("light");
    cy.get(pill).click();
    cy.get(dialog).should("be.visible");
    cy.focused().should("have.attr", "type", "checkbox").and("be.checked");
    suspension().uncheck();
    cy.get(dialog).contains("button", "Done").click();
    cy.get(pill).should("not.exist");
    cy.get(bar).contains("button", "Approve").should("be.visible");
  });

  it("keeps the approval, asks nothing, and tells Anki to suspend both of its cards", () => {
    cy.finishWord(32);
    cy.location("pathname").then((card) => {
      const id = card.split("/").pop()!;
      cy.request("POST", `/api/words/${id}/approve`, {});
      cy.visit(card);
      cy.hydrated(tagsButton);
      cy.get(tagsButton).click();
      suspension().check();
      cy.get(dialog).contains("h2", "Tags and details of").should("be.visible");
      cy.get(dialog).should("not.contain", "Suspend this word?");
      suspension().should("be.checked");
      cy.get(dialog).contains("button", "Done").click();
      cy.get(pill).should("be.visible");
      cy.get(bar).contains("a", "Next").should("be.visible");
      cy.get(bar).contains("button", "Approve").should("not.exist");
      cy.task("ankiChanges").then((file) => {
        expect((file as Changes).changes.filter((c) => c.guid === id).map((c) => [c.ord, c.field, c.value])).to.deep.equal([[0, "suspended", 1], [1, "suspended", 1]]);
      });
      setSuspended(false);
      cy.get(pill).should("not.exist");
      cy.get(bar).contains("a", "Next").should("be.visible");
      cy.get(bar).contains("button", "Approve").should("not.exist");
      cy.task("ankiChanges").then((file) => {
        expect((file as Changes).changes.filter((c) => c.guid === id).map((c) => [c.ord, c.field, c.value])).to.deep.equal([[0, "suspended", 0], [1, "suspended", 0]]);
      });
    });
  });

  it("comes back to the state it had once it is unsuspended", () => {
    openWord(31);
    setSuspended(true);
    setSuspended(false);
    cy.get(pill).should("not.exist");
    cy.visit("/?q=rank%3A31");
    cy.wordRow(31).should("exist").and("not.contain", "suspended");
    cy.visit("/?q=status%3Asuspended%20rank%3A31");
    cy.contains("Nothing matches");
  });

  it("has a tab of its own, with the count of suspended words", () => {
    openWord(34);
    setSuspended(true);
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
    setSuspended(true);
    cy.get("body").type("{ctrl}{rightarrow}");
    cy.contains("Word 134 of 5000");
    cy.hydrated('[aria-label="Arabic headword"]');
    cy.get("body").type("{ctrl}{leftarrow}");
    cy.contains("Word 132 of 5000");
  });
});
