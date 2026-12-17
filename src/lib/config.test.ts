import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, writeConfig } from "./config";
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

describe("the deck description", () => {
  const home = tempWorkspace();

  it("is the description of the deck as it has been, unless the config says otherwise", () => {
    expect(loadConfig(env()).deckDescription).toBe("The most common Modern Standard Arabic words in frequency order, with fully vowelled examples.");
    const file = path.join(home(), "config", "mufradat", "config.toml");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'deck_description = "Words for the course"\n', { mode: 0o600 });
    expect(loadConfig(env()).deckDescription).toBe("Words for the course");
  });
});

describe("writing the config file", () => {
  const home = tempWorkspace();
  const file = () => path.join(home(), "config", "mufradat", "config.toml");
  const put = (text: string) => {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), text, { mode: 0o600 });
  };

  it("makes the file, readable only by you, with the folders it lives in, when there is none", () => {
    writeConfig({ deck_name: "Arabic", audio_rate: 1.2 });
    expect(fs.readFileSync(file(), "utf8")).toBe('deck_name = "Arabic"\naudio_rate = 1.2\n');
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
    expect(loadConfig(env())).toMatchObject({ deckName: "Arabic", audioRate: 1.2 });
  });

  it("changes, adds and removes a key, and leaves comments, blank lines, other keys and a comment after a value as they are", () => {
    put('# my settings\nmistral_api_key = "secret"\n\naudio_rate = 0.9  # slower\n# tts_voice = "x"\ndeck_name = "Arabic"');
    writeConfig({ audio_rate: 1, deck_name: null, tts_voice: "ar-XA-Standard-A" });
    expect(fs.readFileSync(file(), "utf8")).toBe(
      '# my settings\nmistral_api_key = "secret"\n\naudio_rate = 1  # slower\n# tts_voice = "x"\ntts_voice = "ar-XA-Standard-A"\n',
    );
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
    expect(loadConfig(env())).toMatchObject({ mistralApiKey: "secret", audioRate: 1, deckName: "Arabic MSA Core", ttsVoice: "ar-XA-Standard-A" });
  });

  it("writes a text with quotes and backslashes so that reading it gives the same text back", () => {
    const text = 'Say "hello" \\ and \\"again\\"';
    writeConfig({ deck_description: text });
    expect(loadConfig(env()).deckDescription).toBe(text);
  });

  it("changes nothing when it is given nothing, and does not make a file for it", () => {
    writeConfig({});
    expect(fs.existsSync(file())).toBe(false);
  });
});
