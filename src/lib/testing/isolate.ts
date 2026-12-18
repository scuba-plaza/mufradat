import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { SETTINGS } from "../config";

/**
 * No test reaches the folders of the person who runs it, and none leaves anything in them: for the whole run the home, the data,
 * the config and the temporary folder are inside a throwaway folder that goes when the run of the file ends, so that a test that
 * asks for a default finds an empty one, never the real workspace or the real Anki collection, and the folders that tests make
 * are not left in /tmp; and no environment variable that decides a setting is set unless the test sets it.
 */
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-home-"));
process.env.HOME = sandbox;
process.env.XDG_CONFIG_HOME = path.join(sandbox, "config");
process.env.XDG_DATA_HOME = path.join(sandbox, "data");
process.env.TMPDIR = path.join(sandbox, "tmp");
fs.mkdirSync(process.env.TMPDIR);
for (const setting of SETTINGS) if (setting.env) delete process.env[setting.env];

afterAll(() => fs.rmSync(sandbox, { recursive: true, force: true }));
