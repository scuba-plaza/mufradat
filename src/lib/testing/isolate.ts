import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { SETTINGS } from "../config";

/**
 * No test reaches the folders of the person who runs it: for the whole run the home, the data and the config folder are a
 * throwaway folder, so that a test that asks for a default finds an empty one, never the real workspace or the real Anki collection;
 * and no environment variable that decides a setting is set unless the test sets it.
 */
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-home-"));
process.env.HOME = sandbox;
process.env.XDG_CONFIG_HOME = path.join(sandbox, "config");
process.env.XDG_DATA_HOME = path.join(sandbox, "data");
for (const setting of SETTINGS) if (setting.env) delete process.env[setting.env];

afterAll(() => fs.rmSync(sandbox, { recursive: true, force: true }));
