export {};

const searchBar = 'form[role="search"] input';
const searchButton = 'form[role="search"] button';
const exportButton = 'button[title^="Export "]';
const status = '[role="search"] ~ [role="status"]';
const notice = '[role="search"] ~ [popover][role="alert"]';
const tag = "zz_export";
const deckHeaders = {
  "Content-Type": "application/octet-stream",
  "Content-Disposition": 'attachment; filename="arabic-deck-2026-01-01.apkg"',
};
const dialog = "dialog[open]";
const ROOT = "Arabic MSA Core";
const exportNow = /^Export \d+ words?$/;
const tagged: string[] = [];
const title = (count: number) => `Export ${count} approved ${count === 1 ? "word" : "words"}`;

function approvedWord(rank: number, tags: string[] = []) {
  cy.visit(`/open?rank=${rank}`);
  cy.location("pathname").then((path) => {
    const id = path.split("/").pop()!;
    tagged.push(id);
    cy.request("POST", `/api/words/${id}/approve`, {});
    cy.request("PUT", `/api/words/${id}/tags`, { tags });
  });
}

/** Opens the dialog and presses its Export button. */
function startExport() {
  cy.get(exportButton).click();
  cy.get(dialog).contains("button", exportNow).click();
}

function visit(path: string) {
  cy.visit(path);
  cy.hydrated(exportButton);
}

describe("the export icon", () => {
  afterEach(() => {
    tagged.splice(0).forEach((id) => {
      cy.request("PUT", `/api/words/${id}/tags`, { tags: [] });
      cy.request("PUT", `/api/words/${id}`, {});
    });
  });

  it("sits right of Search, is named by how many approved words the search holds, and exports exactly those", () => {
    approvedWord(4405);
    approvedWord(4401, [tag]);
    approvedWord(4402, [tag]);
    visit(`/?q=${encodeURIComponent(`tag:${tag}`)}`);
    cy.get(exportButton).should("have.attr", "title", title(2));
    cy.get(exportButton).should("not.have.attr", "aria-label");
    cy.get(exportButton).should("not.have.attr", "role");
    cy.get(`${exportButton} svg`).should("have.attr", "aria-hidden", "true");
    cy.get(`${exportButton} svg`).should("have.attr", "focusable", "false");
    cy.get(searchBar).should("exist");
    cy.get(searchButton).then(($search) => {
      cy.get(exportButton).then(($icon) => {
        const search = $search[0].getBoundingClientRect();
        const icon = $icon[0].getBoundingClientRect();
        expect(icon.left).to.be.at.least(search.right);
        expect(Math.abs((icon.top + icon.bottom) / 2 - (search.top + search.bottom) / 2)).to.be.at.most(2);
      });
    });
    cy.task<string[]>("downloads").then((before) => {
      cy.intercept("GET", "/api/export?q=*").as("export");
      startExport();
      cy.wait("@export").its("request.url").should("include", `q=${encodeURIComponent(`tag:${tag}`)}`);
      cy.get("@export.all").should("have.length", 1);
      cy.task<string[]>("downloads", before.length + 1).should((after) => expect(after).to.have.length(before.length + 1));
      cy.task<string[]>("workspaceExports").should("deep.equal", []);
      cy.get(status).should("have.text", "");
    });
  });

  it("counts every approved word for an empty search and asks for the whole deck", () => {
    approvedWord(4403);
    visit("/");
    cy.request("/api/backups").its("body.check.approved").then((approved: number) => {
      cy.get(exportButton).should("have.attr", "title", title(approved));
    });
    cy.intercept("GET", "/api/export*").as("export");
    startExport();
    cy.wait("@export").its("request.url").should("not.include", "q=");
  });

  it("is disabled, titled Export 0 approved words, when the search holds none", () => {
    visit(`/?q=${encodeURIComponent("tag:none_such")}`);
    cy.get(exportButton).should("be.disabled");
    cy.get(exportButton).should("have.attr", "title", "Export 0 approved words");
  });

  it("ignores text typed in the bar until it is searched", () => {
    approvedWord(4404, [tag]);
    visit(`/?q=${encodeURIComponent(`tag:${tag}`)}`);
    cy.get(exportButton).invoke("attr", "title").then((before) => {
      cy.get(searchBar).clear().type("tag:other");
      cy.get(exportButton).should("have.attr", "title", before);
      cy.intercept("GET", "/api/export*", { headers: deckHeaders, body: "x" }).as("export");
      startExport();
      cy.wait("@export").its("request.url").should("include", `q=${encodeURIComponent(`tag:${tag}`)}`);
    });
  });

  it("shows a spinner in the dialog's button while the deck is built, moves nothing behind it, and asks for the deck once however often it is pressed", () => {
    approvedWord(4403);
    visit("/");
    cy.intercept("GET", "/api/export*", { delay: 1500, headers: deckHeaders, body: "x" }).as("export");
    cy.get(exportButton).click();
    cy.get(dialog).contains("button", exportNow).then(($submit) => {
      cy.get(exportButton).then(($icon) => {
        cy.get(searchBar).then(($input) => {
          const page = $icon[0].ownerDocument;
          const place = (el: Element) => {
            const box = el.getBoundingClientRect();
            return [box.left, box.top + page.defaultView!.scrollY, box.width, box.height];
          };
          const before = [$icon[0], $input[0], page.querySelector("main")!].map(place);
          cy.wrap($submit).dblclick();
          cy.get(`${dialog} button[aria-busy="true"]`).should("exist");
          cy.get(`${dialog} button[aria-busy="true"] svg`).should("exist");
          cy.get(exportButton).should(($now) => {
            const after = [$now[0], page.querySelector(searchBar)!, page.querySelector("main")!].map(place);
            expect(after).to.deep.equal(before);
          });
          cy.get(status).then(($line) => expect($line[0].getBoundingClientRect().height).to.be.at.most(1));
          cy.get(status).should("have.text", "Preparing the package…");
          cy.get(dialog).should("not.exist");
          cy.get(status).should("have.text", "");
        });
      });
    });
    cy.get("@export.all").should("have.length", 1);
  });

  it("says why when the export is refused, saves nothing, keeps the tabs where they are, and closes the message with Escape", () => {
    approvedWord(4403);
    visit("/");
    const placed = ($tabs: JQuery<HTMLElement>) => $tabs[0].getBoundingClientRect().top + $tabs[0].ownerDocument.defaultView!.scrollY;
    cy.task<string[]>("downloads").then((before) => {
      cy.intercept("GET", "/api/export*", { statusCode: 400, body: { error: "The card of the word X has no audio file." } });
      cy.get('nav[aria-label="Status"]').then(($tabs) => {
        const top = placed($tabs);
        startExport();
        cy.get(notice).should("be.visible").and("have.text", "The card of the word X has no audio file.");
        cy.get('nav[aria-label="Status"]').should(($now) => expect(placed($now)).to.equal(top));
      });
      cy.task<string[]>("downloads").should("deep.equal", before);
    });
    cy.pressEscape();
    cy.get(notice).should("not.be.visible");
  });

  it("says Request failed (500). when the server answers with something that is not JSON", () => {
    approvedWord(4403);
    visit("/");
    cy.intercept("GET", "/api/export*", { statusCode: 500, headers: { "Content-Type": "text/html" }, body: "<!DOCTYPE html><p>oops</p>" });
    startExport();
    cy.get(notice).should("be.visible").and("have.text", "Request failed (500).");
  });

  it("says Request failed (400). when the refusal carries no message", () => {
    approvedWord(4403);
    visit("/");
    cy.intercept("GET", "/api/export*", { statusCode: 400, body: {} });
    startExport();
    cy.get(notice).should("be.visible").and("have.text", "Request failed (400).");
  });

  it("keeps the icon in the row and the message inside the window, and does not scroll sideways, at 390px", () => {
    cy.viewport(390, 844);
    approvedWord(4403);
    visit("/");
    cy.intercept("GET", "/api/export*", { statusCode: 400, body: { error: "The audio for كِتَابٌ (word) is missing from the workspace. ".repeat(4) } });
    startExport();
    cy.get(notice).should("be.visible").and("contain", "is missing from the workspace");
    cy.get(searchButton).then(($search) => {
      cy.get(exportButton).then(($icon) => {
        cy.get(notice).then(($message) => {
          const search = $search[0].getBoundingClientRect();
          const icon = $icon[0].getBoundingClientRect();
          const box = $message[0].getBoundingClientRect();
          expect(Math.abs((icon.top + icon.bottom) / 2 - (search.top + search.bottom) / 2)).to.be.at.most(2);
          expect(box.left).to.be.at.least(0);
          expect(box.right).to.be.at.most($message[0].ownerDocument.defaultView!.innerWidth);
        });
      });
    });
    cy.document().should((doc) => expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth));
  });

  describe("the dialog", () => {
    afterEach(() => {
      cy.task("ankiCollection", { decks: [ROOT], notes: [] });
      cy.request("POST", "/api/anki/sync");
    });

    it("says where the words go and which stay, exports into the named subdeck, rejects a name Anki would not keep, and offers the subdecks it knows", () => {
      approvedWord(4401, [tag]);
      approvedWord(4402, [tag]);
      cy.then(() => {
        cy.task("ankiCollection", {
          decks: [ROOT, `${ROOT}::Lec 1`],
          notes: [{ guid: tagged[tagged.length - 1], cards: [{ ord: 0, deck: `${ROOT}::Lec 1` }] }],
        });
      });
      cy.request("POST", "/api/anki/sync");
      visit(`/?q=${encodeURIComponent(`tag:${tag}`)}`);
      cy.get(exportButton).click();
      cy.get(dialog).within(() => {
        cy.contains("h2", "Export approved words");
        cy.contains(`1 word is new to Anki and goes to the Anki deck “${ROOT}”.`);
        cy.contains("1 word is already in Anki and stays where it is.");
        cy.get('datalist option[value="Lec 1"]').should("exist");
        cy.get("input").should("have.value", "");
        cy.get("input").type("Lec 3 :: Verbs");
        cy.contains(`goes to the Anki deck “${ROOT}::Lec 3::Verbs”.`);
        cy.get("input").clear().type("Lec 3::");
        cy.get('[role="alert"]').should("contain", "A subdeck name cannot have an empty part between ::.");
        cy.contains("button", exportNow).should("be.disabled");
        cy.get("input").clear().type(`${ROOT}::Lec 3`);
        cy.get('[role="alert"]').should("contain", `Leave the Anki deck “${ROOT}” out of the subdeck name: it is added for you.`);
        cy.get("input").clear().type("Lec 3");
      });
      cy.axe(dialog);
      cy.colorScheme("dark");
      cy.axe(dialog);
      cy.colorScheme("light");
      cy.task<string[]>("downloads").then((before) => {
        cy.intercept("GET", "/api/export*").as("export");
        cy.get(dialog).contains("button", exportNow).click();
        cy.wait("@export").its("request.url").should("include", "sub=Lec+3");
        cy.task<string[]>("downloads", before.length + 1).should((after) => {
          expect(after).to.have.length(before.length + 1);
          expect(after.filter((name) => !before.includes(name))[0]).to.match(/-lec-3\.apkg$/);
        });
      });
      cy.get(dialog).should("not.exist");
      cy.get(exportButton).click();
      cy.get('dialog[open] datalist option[value="Lec 3"]').should("exist");
      cy.get("dialog[open] input").should("have.value", "");
    });

    it("says that nothing is known of Anki before the first sync, and puts every word in the one deck named", () => {
      approvedWord(4403);
      cy.intercept("GET", "/api/anki", { body: { root: ROOT, syncedAt: null, subdecks: [] } });
      visit("/");
      cy.get(exportButton).click();
      cy.get(dialog).should("contain", "Mufradat has not synced with Anki yet, so every word goes to the Anki deck “" + ROOT + "”.");
      cy.get(dialog).find("input").type("Lec 3");
      cy.get(dialog).should("contain", `every word goes to the Anki deck “${ROOT}::Lec 3”.`);
    });

    it("closes with Escape or Cancel and asks for nothing", () => {
      approvedWord(4403);
      visit("/");
      cy.intercept("GET", "/api/export*").as("export");
      cy.get(exportButton).click();
      cy.get(dialog).should("exist");
      cy.pressEscape();
      cy.get(dialog).should("not.exist");
      cy.get(exportButton).click();
      cy.get(dialog).contains("button", "Cancel").click();
      cy.get(dialog).should("not.exist");
      cy.get("@export.all").should("have.length", 0);
    });
  });

  it("has no accessibility problems on the home page with the icon, in light and dark", () => {
    approvedWord(4403);
    visit("/");
    cy.axe();
    cy.colorScheme("dark");
    cy.axe();
  });
});
