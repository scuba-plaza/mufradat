import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";

describe("the folders a test can reach", () => {
  it("are a throwaway folder: the default workspace and the default Anki collection are under it, not under the real home", () => {
    const cfg = loadConfig();
    const sandbox = path.join(os.tmpdir(), "mufradat-home-");
    expect(os.homedir().startsWith(sandbox)).toBe(true);
    expect(cfg.workspace.startsWith(os.homedir())).toBe(true);
    expect(cfg.ankiCollection.startsWith(os.homedir())).toBe(true);
  });
});
