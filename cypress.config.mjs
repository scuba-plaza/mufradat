import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "cypress";
import { ankiCollection as buildAnkiCollection } from "./src/lib/testing/anki-collection.ts";

export default defineConfig({
  video: false,
  viewportWidth: 1280,
  viewportHeight: 800,
  e2e: {
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: "cypress/support/e2e.ts",
    setupNodeEvents(on, config) {
      const apkgs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".apkg")) : []);
      on("task", {
        async downloads(atLeast = 0) {
          for (let i = 0; i < 40; i++) {
            const names = apkgs(config.downloadsFolder);
            if (names.length >= atLeast) return names;
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          return apkgs(config.downloadsFolder);
        },
        workspaceExports() {
          const dir = path.join(config.env.WORKSPACE, "exports");
          return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
        },
        // The collection the app syncs from, written with the guids of cards the spec has just opened.
        ankiCollection(spec) {
          const file = config.env.ANKI_COLLECTION;
          fs.rmSync(path.dirname(file), { recursive: true, force: true });
          fs.mkdirSync(path.dirname(file), { recursive: true });
          buildAnkiCollection(file, spec).close();
          return null;
        },
        removeAnkiCollection() {
          fs.rmSync(path.dirname(config.env.ANKI_COLLECTION), { recursive: true, force: true });
          return null;
        },
        // What the add-on in Anki would read, and what it would write once it has applied the changes.
        ankiChanges() {
          return JSON.parse(fs.readFileSync(path.join(config.env.WORKSPACE, "anki-changes.json"), "utf8"));
        },
        ankiApplied(ids) {
          const file = path.join(config.env.WORKSPACE, "anki-applied.json");
          if (ids === null) fs.rmSync(file, { force: true });
          else fs.writeFileSync(file, JSON.stringify({ applied: ids }));
          return null;
        },
        // What the app has written into its config file, or null when it has written none.
        configFile() {
          return fs.existsSync(config.env.APP_CONFIG) ? fs.readFileSync(config.env.APP_CONFIG, "utf8") : null;
        },
        removeConfigFile() {
          fs.rmSync(config.env.APP_CONFIG, { force: true });
          return null;
        },
        removeAudio(key) {
          fs.rmSync(path.join(config.env.WORKSPACE, "audio", key.slice(0, 2), `${key}.mp3`), { force: true });
          return null;
        },
      });
      return config;
    },
  },
});
