import path from "node:path";
import { readConfigValues, SETTINGS, type SettingDef, type SettingGroup, type SettingKind } from "./config";
import { deckPath } from "./anki/deck";
import type { Choice } from "./voices";

export interface SettingView {
  key: string;
  group: SettingGroup;
  label: string;
  kind: SettingKind;
  /** What the file says, as text; what the environment says when it decides; never a secret. */
  value: string;
  /** What applies when nothing says otherwise, as text. */
  fallback: string;
  help: string;
  /** For a choice: what it may be, else none. */
  options: readonly Choice[];
  /** For a secret: whether one is set, in the file or in the environment. */
  set: boolean;
  /** The environment variable that decides the setting, when it is set. */
  env: string | null;
}

const capital = (noun: string) => `${noun[0].toUpperCase()}${noun.slice(1)}`;

/** Every setting of the config file as the web page shows it. */
export function readSettings(environment: NodeJS.ProcessEnv = process.env): SettingView[] {
  const file = readConfigValues();
  return SETTINGS.map((s) => {
    const env = s.env && environment[s.env] ? s.env : null;
    const inFile = file[s.key];
    const secret = s.kind === "secret";
    return {
      key: s.key,
      group: s.group,
      label: capital(s.noun),
      kind: s.kind,
      value: secret ? "" : env ? (environment[s.env!] as string) : inFile === undefined ? "" : String(inFile),
      fallback: String(s.fallback() ?? ""),
      help: s.help ?? "",
      options: s.options ?? [],
      set: secret && (env !== null || (typeof inFile === "string" && inFile !== "")),
      env,
    };
  });
}

type Update = string | number | null;
type Checked = { updates: Record<string, Update> } | { error: string };

const CONTROL = /\p{Cc}/u;

function check(s: SettingDef, raw: unknown): Update | { error: string } {
  const The = `The ${s.noun}`;
  if (raw === null) return null;
  if (s.kind === "integer" || s.kind === "number") {
    if (typeof raw !== "string" && typeof raw !== "number") return { error: `${The} must be a number.` };
    const text = String(raw).trim();
    if (text === "") return null;
    if (s.kind === "number" ? !/^-?\d+(\.\d+)?$/.test(text) : !/^-?\d+$/.test(text)) {
      return { error: `${The} must be a ${s.kind === "number" ? "number" : "whole number"}.` };
    }
    const value = Number(text);
    if (s.kind === "integer" && (value < 0 || !Number.isSafeInteger(value))) return { error: `${The} must be a whole number.` };
    if (s.top !== undefined && (value < s.min! || value > s.top)) return { error: `${The} is from ${s.min} to ${s.top}.` };
    if (s.top === undefined && s.min !== undefined && value < s.min) return { error: `${The} must be at least ${s.min}.` };
    return value;
  }
  if (typeof raw !== "string") return { error: `${The} must be text.` };
  const text = raw.trim();
  if (text === "") return null;
  if (CONTROL.test(text)) return { error: `${The} cannot hold control characters or line breaks.` };
  if (s.kind === "secret") return text;
  if (s.kind === "choice") return s.options!.some((o) => o.value === text) ? text : { error: `The ${s.noun} is not one of the choices.` };
  if (s.max !== undefined && [...text].length > s.max) return { error: `${The} is at most ${s.max} characters.` };
  if (s.kind === "path") {
    return text.startsWith("~/") || path.isAbsolute(text) ? text : { error: `${The} must be a full path, or start with ~/.` };
  }
  if (s.key === "deck_name") {
    return deckPath(text) ?? { error: `${The} cannot have an empty part between ::.` };
  }
  return text;
}

/** Reads the body of a change of settings: what each key should be in the file, null for taking it out so that its default applies. */
export function checkSettings(body: unknown, environment: NodeJS.ProcessEnv = process.env): Checked {
  const values = typeof body === "object" && body !== null ? (body as { values?: unknown }).values : undefined;
  if (typeof values !== "object" || values === null || Array.isArray(values)) return { error: "Send the settings as values." };
  const updates: Record<string, Update> = {};
  for (const [key, raw] of Object.entries(values)) {
    const setting = SETTINGS.find((s) => s.key === key);
    if (!setting) return { error: `There is no setting ${key}.` };
    if (setting.env && environment[setting.env]) {
      return { error: `The ${setting.noun} is set by the environment variable ${setting.env}, so change it there.` };
    }
    const value = check(setting, raw);
    if (typeof value === "object" && value !== null) return value;
    updates[key] = value;
  }
  return { updates };
}
