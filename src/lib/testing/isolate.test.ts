import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";

describe("the folders a test can reach", () => {
  it("are a throwaway folder: the default workspace and the default Anki collection are under it, not under the real home", () => {
    const cfg = loadConfig();
    expect(path.basename(os.homedir())).toMatch(/^mufradat-home-/);
    expect(cfg.workspace.startsWith(os.homedir())).toBe(true);
    expect(cfg.ankiCollection.startsWith(os.homedir())).toBe(true);
  });

  it("hold the temporary folders too, so that the folders a test makes go with it", () => {
    const made = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-"));
    expect(made.startsWith(os.homedir())).toBe(true);
  });
});
