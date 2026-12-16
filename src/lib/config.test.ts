import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";
import { tempWorkspace } from "./testing/workspace";

const env = (over: Record<string, string> = {}): NodeJS.ProcessEnv => ({ NODE_ENV: "test", ...over });

describe("where the Anki collection is", () => {
  const home = tempWorkspace();
  const configure = (text: string) => {
    const file = path.join(home(), "config", "mufradat", "config.toml");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { mode: 0o600 });
  };

  it("is the first Anki profile, unless the config or the environment says otherwise", () => {
    expect(loadConfig(env()).ankiCollection).toBe(path.join(os.homedir(), ".local", "share", "Anki2", "User 1", "collection.anki2"));
    configure('anki_collection = "~/Anki/other/collection.anki2"\n');
    expect(loadConfig(env()).ankiCollection).toBe(path.join(os.homedir(), "Anki", "other", "collection.anki2"));
    expect(loadConfig(env({ MUFRADAT_ANKI_COLLECTION: "/tmp/x/collection.anki2" })).ankiCollection).toBe("/tmp/x/collection.anki2");
  });
});
