export {};

const dialog = "dialog[open]";
/** Every dialog the menu opens, with what it says once it has loaded what it shows. */
const DIALOGS = [
  ["Sync with Anki", "Reads the Anki deck"],
  ["Backups", "These backups are on this computer"],
  ["Prune audio", "unused audio"],
  ["Settings", "What config.toml holds"],
  ["Keyboard shortcuts", "On a word, while no field has focus"],
] as const;

describe("the dialogs of the menu", () => {
  for (const [item, loaded] of DIALOGS) {
    describe(item, () => {
      it("opens inside the window, passes the accessibility check in both colour schemes, and gives the focus back to the menu button on Escape and on a click on the backdrop", () => {
        cy.viewport(1920, 1100);
        cy.visit("/");
        cy.menuItem(item);
        cy.get(dialog).should("be.visible").and("contain", loaded);
        cy.wait(300);
        cy.get(dialog).should(($dialog) => {
          const box = $dialog[0].getBoundingClientRect();
          expect(box.left).to.be.at.least(0);
          expect(box.right).to.be.at.most($dialog[0].ownerDocument.defaultView!.innerWidth);
        });
        cy.axeBoth(dialog);
        cy.pressEscape();
        cy.get(dialog).should("not.exist");
        cy.focused().should("have.attr", "aria-label", "Menu");
        cy.menuItem(item);
        cy.get(dialog).should("be.visible");
        cy.clickBackdrop();
        cy.get(dialog).should("not.exist");
        cy.focused().should("have.attr", "aria-label", "Menu");
      });
    });
  }
});
