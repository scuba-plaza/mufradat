import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ANKI_NAME, BARE_NAME, HISTORY, TEXT_RULES, WORD_NAME } from "./glossary";

const root = path.resolve(__dirname, "..");
const BASELINE = path.join(__dirname, "glossary-baseline.json");

function filesUnder(dir: string, keep: (file: string) => boolean): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "cypress", "screenshots", "downloads"].includes(entry.name) && dir === root) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(file, keep));
    else if (keep(file)) found.push(file);
  }
  return found;
}

const SQL = /\b(?:SELECT|INSERT INTO|CREATE TABLE|CREATE INDEX|DELETE FROM|UPDATE \w+ SET|ALTER TABLE|PRAGMA)\b/;

const inside = (node: ts.Node, test: (n: ts.Node) => boolean): boolean => {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) if (test(n)) return true;
  return false;
};

/** What the page shows only when asked: the text of a HelpTip, a `tip` property or attribute, and a constant or function named for a tip. */
const isTip = (n: ts.Node): boolean =>
  (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "HelpTip") ||
  (ts.isJsxAttribute(n) && n.name.getText() === "tip") ||
  (ts.isPropertyAssignment(n) && n.name.getText() === "tip") ||
  (ts.isVariableDeclaration(n) && /tip/i.test(n.name.getText()));

/**
 * The strings a person can read in the app: those of more than one word, and a bare "card" or "note", outside imports, class names
 * and SQL. A template is read whole, with `...` for what it fills in, except the name of an Anki card.
 */
function sentences(file: string, tips = true): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const add = (value: string) => {
    const text = value.replace(/\s+/g, " ").trim();
    if ((/\s/.test(value) && /[A-Za-z]{3}/.test(value) && !SQL.test(value)) || /^(?:cards?|notes?)$/i.test(text)) found.push(text);
  };
  (function visit(node: ts.Node) {
    const parent = node.parent;
    const skip =
      (parent && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent))) ||
      (parent && ts.isLiteralTypeNode(parent)) ||
      (parent && ts.isCallExpression(parent) && parent.expression.getText() === "stableId") ||
      inside(node, (n) => ts.isJsxAttribute(n) && ["className", "viewBox", "d", "style"].includes(n.name.getText())) ||
      (!tips && inside(node, isTip));
    if (!skip) {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node.text);
      else if (ts.isTemplateExpression(node)) {
        add(node.head.text + node.templateSpans.map((s) => (/cardName/.test(s.expression.getText()) ? "${cardName}" : "…") + s.literal.text).join(""));
      } else if (ts.isJsxText(node)) add(node.text);
    }
    ts.forEachChild(node, visit);
  })(source);
  return found;
}

/** The identifiers of a file, each once, and those among them that the file declares or names as a property. */
function identifiers(file: string): { all: string[]; named: string[] } {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const all = new Set<string>();
  const named = new Set<string>();
  (function visit(node: ts.Node) {
    if (ts.isIdentifier(node)) {
      all.add(node.text);
      const parent = node.parent;
      const declares =
        ((ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isBindingElement(parent) || ts.isFunctionDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent)) && parent.name === node) ||
        ts.isShorthandPropertyAssignment(parent);
      if (declares) named.add(node.text);
    }
    ts.forEachChild(node, visit);
  })(source);
  return { all: [...all], named: [...named] };
}

/** The comments of a file, each once, as the text a person reads. */
function comments(file: string): string[] {
  const text = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = new Map<number, string>();
  (function visit(node: ts.Node) {
    for (const range of [...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []), ...(ts.getTrailingCommentRanges(text, node.getEnd()) ?? [])]) {
      found.set(range.pos, text.slice(range.pos, range.end).replace(/^\/\*+|\*+\/$|^\/\/|^\s*\*/gm, " ").replace(/\s+/g, " ").trim());
    }
    ts.forEachChild(node, visit);
  })(source);
  return [...found.values()];
}

function violations(): string[] {
  const found: string[] = [];
  for (const file of [...filesUnder(path.join(root, "src"), (f) => /\.tsx?$/.test(f) && !f.includes("glossary")), ...filesUnder(path.join(root, "cypress"), (f) => f.endsWith(".ts"))]) {
    const { all, named } = identifiers(file);
    for (const name of all) {
      if (WORD_NAME.test(name) && !ANKI_NAME.test(name)) found.push(`a word called a note or a card | ${path.relative(root, file)} | ${name}`);
    }
    const aboutAnki = all.some((name) => ANKI_NAME.test(name)) || fs.readFileSync(file, "utf8").includes('"ankiCollection"');
    for (const name of named) {
      if (BARE_NAME.test(name) && !aboutAnki) found.push(`a word called a note or a card | ${path.relative(root, file)} | ${name}`);
    }
  }
  const app = filesUnder(path.join(root, "src"), (f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes(`${path.sep}testing${path.sep}`) && !f.endsWith("glossary.ts"));
  for (const file of app) {
    for (const text of sentences(file)) {
      for (const rule of TEXT_RULES) if (rule.test(text)) found.push(`${rule.name} | ${path.relative(root, file)} | ${text}`);
    }
    for (const text of comments(file)) {
      for (const rule of TEXT_RULES.filter((r) => /^(?:card|note) that/.test(r.name))) if (rule.test(text)) found.push(`${rule.name}, in a comment | ${path.relative(root, file)} | ${text.slice(0, 120)}`);
    }
  }
  const prose = [
    path.join(root, "README.md"),
    ...filesUnder(path.join(root, "src"), (f) => /\.tsx?$/.test(f) && !f.endsWith("glossary.ts") && !f.endsWith("glossary.test.ts")),
    ...filesUnder(path.join(root, "cypress", "e2e"), (f) => f.endsWith(".ts")),
    ...filesUnder(path.join(root, "anki-addon"), (f) => f.endsWith(".py")),
    ...filesUnder(path.join(root, "packages"), (f) => f.endsWith(".md") && !f.includes("node_modules")),
  ];
  for (const file of prose) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const hit = line.match(HISTORY);
      if (hit) found.push(`history | ${path.relative(root, file)} | ${hit[0]}`);
    }
  }
  return found.sort();
}

/** What is in `found` and not in `known`, counting repeats. */
function without(found: string[], known: string[]): string[] {
  const left = [...known];
  const extra: string[] = [];
  for (const item of found) {
    const at = left.indexOf(item);
    if (at < 0) extra.push(item);
    else left.splice(at, 1);
  }
  return extra;
}

describe("the words of the project", () => {
  it("keeps to the glossary: nothing new says card, note, entry, the deck, here or parked for what the glossary names, or tells how things used to be, and what the baseline holds only shrinks", () => {
    const found = violations();
    if (process.env.UPDATE_GLOSSARY_BASELINE) fs.writeFileSync(BASELINE, `${JSON.stringify(found, null, 1)}\n`);
    const known: string[] = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
    expect(without(found, known), "new violations: say it with the words of the glossary in README.md").toEqual([]);
    expect(without(known, found), "gone from the code: take it out of the baseline with UPDATE_GLOSSARY_BASELINE=1 pnpm test glossary").toEqual([]);
  });
});

/** The longest a sentence of a screen may be, in characters, with each thing it fills in counted as one. Anything longer is behind an info icon, or is not said. */
const LINE = 90;

/** The one sentence of a screen that is longer: it asks before a backup replaces the workspace, and has to say what both hold. */
const LONG_ENOUGH = /^Restore the backup from/;

describe("the length of what the screens say", () => {
  it("keeps every sentence that a person reads without asking to a line: the rest is in a HelpTip or not said", () => {
    const screens = [
      ...filesUnder(path.join(root, "src", "components"), (f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f)),
      ...filesUnder(path.join(root, "src", "app"), (f) => f.endsWith(".tsx")),
    ];
    const long: string[] = [];
    for (const file of screens) {
      for (const text of sentences(file, false)) {
        if (text.length > LINE && !LONG_ENOUGH.test(text)) long.push(`${path.relative(root, file)} | ${text.length} | ${text}`);
      }
    }
    expect(long, "put what a label cannot say in a HelpTip, or cut it").toEqual([]);
  });

  it("keeps the text of every tooltip of the settings to a line too", () => {
    const text = fs.readFileSync(path.join(root, "src", "lib", "config.ts"), "utf8");
    const helps = [...text.matchAll(/help: "([^"]+)"/g)].map((m) => m[1]);
    expect(helps.length).toBeGreaterThan(0);
    expect(helps.filter((h) => h.length > LINE)).toEqual([]);
  });
});
