export {};

const dialog = "dialog[open]";
const field = (key: string) => `${dialog} #settings-${key}`;

function openSettings() {
  cy.visit("/");
  cy.menuItem("Settings");
  cy.get(dialog).should("contain", "Settings").and("be.visible");
  cy.get(field("deck_name")).should("be.visible");
}

/** Saves, and waits for the page to come back with the new settings. */
function save() {
  cy.get(dialog).contains("button", "Save").click();
  cy.get(dialog).should("not.exist");
  cy.hydrated('button[aria-label="Menu"]');
}

describe("the settings", () => {
  afterEach(() => cy.task("removeConfigFile"));

  it("shows every key of the config file, the defaults in grey, and the values an environment variable decides, which cannot be changed", () => {
    openSettings();
    for (const title of ["Anki", "Workspace", "Audio, from Google Cloud Text-to-Speech", "Example sentences, from Mistral"]) {
      cy.get(dialog).contains("h3", title);
    }
    cy.get(field("deck_name")).should("have.value", "").and("have.attr", "placeholder", "Arabic MSA Core");
    cy.get(field("deck_description")).should("have.attr", "placeholder").and("contain", "frequency order");
    cy.get(field("audio_rate")).should("have.attr", "placeholder", "0.9");
    cy.get(field("workspace")).should("be.disabled").invoke("val").should("contain", "workspace");
    cy.get(dialog).find("#settings-help-workspace").should("have.text", "Set by MUFRADAT_WORKSPACE, which wins over the file.");
    cy.get(field("anki_collection")).should("be.disabled");
    cy.get(dialog).find("#settings-help-anki_collection").should("have.text", "Set by MUFRADAT_ANKI_COLLECTION, which wins over the file.");
    cy.get(field("tts_voice")).should("have.value", "ar-XA-Chirp3-HD-Achernar").find("option:selected").should("have.text", "Achernar, female (default)");
    cy.get(field("tts_voice")).find("optgroup").then(($groups) => expect([...$groups].map((g) => g.label)).to.deep.equal(["Chirp 3: HD", "WaveNet", "Standard"]));
    cy.get(field("mistral_api_key")).should("have.attr", "type", "password").and("have.attr", "placeholder", "Not set");
    cy.get(dialog).contains("button", "Save").should("be.disabled");
    cy.axeBoth(dialog);
  });

  it("keeps its explanations out of the way: no sentence under a field, a tooltip behind an icon that opens on hover, on focus and on a tap, and goes on Escape without closing the dialog", () => {
    openSettings();
    cy.get(dialog).find("label").each(($label) => {
      expect($label.parent().find("> p, > small").length, $label.text()).to.equal(0);
    });
    const icon = 'button[aria-label="About Anki deck name"]';
    const tip = "#settings-help-deck_name";
    cy.get(dialog).find(tip).should("have.attr", "role", "tooltip").and("not.be.visible");
    cy.get(field("deck_name")).should("have.attr", "aria-describedby", "settings-help-deck_name");
    cy.get(dialog).find(icon).should("have.attr", "aria-describedby", "settings-help-deck_name");
    cy.get(dialog).find(icon).trigger("mouseover");
    cy.get(dialog).find(tip).should("be.visible").and("contain", "Sync with Anki reads both");
    cy.axeBoth(dialog);
    cy.get(dialog).find(icon).trigger("mouseout");
    cy.get(dialog).find(tip).should("not.be.visible");
    cy.get(dialog).contains("h3", "Anki").click();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should("have.attr", "aria-label", "About Anki deck name");
    cy.get(dialog).find(tip).should("be.visible");
    cy.pressEscape();
    cy.get(dialog).find(tip).should("not.be.visible");
    cy.get(dialog).should("be.visible");
    cy.get(dialog).find(icon).click();
    cy.get(dialog).find(tip).should("be.visible");
    cy.get(dialog).find("h2").click();
    cy.get(dialog).find(tip).should("not.be.visible");
    cy.get(dialog).find(`button[aria-label="About Mistral agent id"], button[aria-label="About Mistral API key"]`).should("not.exist");
  });

  it("chooses the voice from the list, writes it, shows it again, and offers no save while the choice is the one in the file", () => {
    openSettings();
    cy.get(field("tts_voice")).select("ar-XA-Wavenet-B");
    save();
    cy.task("configFile").should("eq", 'tts_voice = "ar-XA-Wavenet-B"\n');
    openSettings();
    cy.get(field("tts_voice")).should("have.value", "ar-XA-Wavenet-B").find("option:selected").should("have.text", "B, male");
    cy.get(field("tts_voice")).select("ar-XA-Chirp3-HD-Achernar");
    cy.get(dialog).contains("button", "Save").should("not.be.disabled");
    cy.get(field("tts_voice")).select("ar-XA-Wavenet-B");
    cy.get(dialog).contains("button", "Save").should("be.disabled");
    cy.task("configFile").should("eq", 'tts_voice = "ar-XA-Wavenet-B"\n');
  });

  it("writes what is changed into the config file, shows it again, and the app uses it", () => {
    openSettings();
    cy.get(field("deck_name")).type("Languages::Arabic");
    cy.get(field("deck_description")).type("Words for the course");
    cy.get(field("audio_rate")).type("1.1");
    save();
    cy.task("configFile").should("eq", 'deck_name = "Languages::Arabic"\ndeck_description = "Words for the course"\naudio_rate = 1.1\n');
    openSettings();
    cy.get(field("deck_name")).should("have.value", "Languages::Arabic");
    cy.get(field("deck_description")).should("have.value", "Words for the course");
    cy.get(field("audio_rate")).should("have.value", "1.1");
    cy.get(dialog).contains("button", "Cancel").click();
    cy.menuItem("Sync with Anki");
    cy.get(dialog).should("contain", "Reads the Anki deck “Languages::Arabic” and its subdecks");
    cy.get(dialog).contains("button", "Close").click();

    openSettings();
    cy.get(field("deck_name")).clear();
    cy.get(field("deck_description")).clear();
    cy.get(field("audio_rate")).clear();
    save();
    cy.task("configFile").should("eq", "");
  });

  it("says why a value is refused, keeps what was typed, and writes nothing", () => {
    openSettings();
    cy.get(field("deck_name")).type("Arabic");
    cy.get(field("audio_rate")).type("9");
    cy.get(dialog).contains("button", "Save").click();
    cy.get(`${dialog} [role="alert"]`).should("contain", "The speaking rate is from 0.25 to 4.");
    cy.get(field("deck_name")).should("have.value", "Arabic");
    cy.get(field("audio_rate")).should("have.value", "9");
    cy.task("configFile").should("eq", null);
    cy.axe(dialog);
    cy.get(field("audio_rate")).clear().type("1");
    save();
    cy.task("configFile").should("eq", 'deck_name = "Arabic"\naudio_rate = 1\n');
  });

  it("sets a secret without ever showing it again, and takes it out on request", () => {
    openSettings();
    cy.get(field("mistral_api_key")).type("s3cret-key");
    save();
    cy.task("configFile").should("contain", 'mistral_api_key = "s3cret-key"');
    openSettings();
    cy.get(field("mistral_api_key")).should("have.value", "").and("have.attr", "placeholder", "Set. Type to replace it.");
    cy.get(dialog).should("not.contain", "s3cret-key");
    cy.get(dialog).contains("label", "Remove the key").find("input").check();
    cy.get(field("mistral_api_key")).should("be.disabled");
    save();
    cy.task("configFile").should("eq", "");
    openSettings();
    cy.get(field("mistral_api_key")).should("have.attr", "placeholder", "Not set");
  });
});
