import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { openStore } from "./store";
import { view } from "./words";

const BUDGET_MS = 10_000;
const TEXT_LENGTH = 1_000;
const TAG_LENGTH = 40;
const TOO_SLOW = Symbol("too slow");

const KILLERS = [
  "^(a+)+$",
  "(a*)*b",
  "(a|aa)+c",
  "^(a|a)*$",
  "^([a-z]+)*$",
  "^(\\w+\\s?)*$",
  "(.*a){12,12}b",
  "(a?){30,30}a{30,30}b",
];

const FIELDS = ["re:", "root:re:", "tag:re:"];

const nested = (depth: number) => "(".repeat(depth) + "a" + "){2,2}".repeat(depth);
const BOMBS = [nested(27), "((a{100,100}){100,100}){100,100}"];

const timedOut = (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "ERR_SCRIPT_EXECUTION_TIMEOUT";

function within<T>(ms: number, run: () => T): T | typeof TOO_SLOW {
  const box: { value?: T } = {};
  try {
    runInNewContext("run()", { run: () => { box.value = run(); } }, { timeout: ms });
  } catch (error) {
    if (timedOut(error)) return TOO_SLOW;
    throw error;
  }
  return box.value as T;
}

describe("the time a re: search takes, from the search bar to the matched rows", () => {
  it("stays polynomial in the text and in the pattern for everything the pattern language can say", () => {
    const store = openStore(":memory:");
    const now = new Date();
    const long = "a".repeat(TEXT_LENGTH) + "!";
    const word = store.createWord({ headword: "!", english: long, root: long, pos: "noun" });
    store.setTags(word.id, ["a".repeat(TAG_LENGTH - 1) + "!"]);

    const search = (query: string) => {
      const outcome = within(BUDGET_MS, () => view(store, query, now));
      if (outcome === TOO_SLOW) expect.fail(`"${query}" did not finish within ${BUDGET_MS} ms: a stage of the search is no longer polynomial`);
      return outcome;
    };
    const finds = (query: string) => search(query).rows.some((row) => row.id === word.id);

    for (const killer of KILLERS) {
      for (const field of FIELDS) {
        const found = search(field + killer);
        expect(found.error, field + killer).toBeNull();
        expect(found.rows.some((row) => row.id === word.id), field + killer).toBe(false);
      }
    }

    for (const field of FIELDS) expect(finds(`${field}^a+!$`), `${field}^a+!$`).toBe(true);

    for (const bomb of BOMBS) {
      const refused = search(`re:${bomb}`);
      expect(refused.error, bomb).toContain("too big");
      expect(refused.rows).toEqual([]);
    }

    expect(finds(Array(12).fill("root:re:(a|aa)+!$").join(" "))).toBe(true);
  }, 120_000);
});

const PLAIN_PATTERN = "re:\\u0001";
const SLOW_PATTERN = "re:(.{100,100}){0,100}\\u0001";
const MAX_RATIO = 10;
const ROUNDS = 5;

describe("the pattern that took 44 seconds before the engine was rewritten", () => {
  it("is answered over the whole lexicon, through the search chain, in the time of a plain pattern", () => {
    const store = openStore(":memory:");
    const now = new Date();
    const timed = (query: string) => {
      const start = performance.now();
      const outcome = within(BUDGET_MS, () => view(store, query, now));
      if (outcome === TOO_SLOW) expect.fail(`${query} did not finish within ${BUDGET_MS} ms: the engine is no longer linear in the text`);
      expect(outcome).toEqual({ rows: [], error: null, sort: null });
      return performance.now() - start;
    };
    const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
    timed(PLAIN_PATTERN);
    timed(SLOW_PATTERN);
    const plain: number[] = [];
    const slow: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      plain.push(timed(PLAIN_PATTERN));
      slow.push(timed(SLOW_PATTERN));
    }
    const ratio = median(slow) / median(plain);
    expect(ratio, `the median was ${median(slow).toFixed(0)} ms against ${median(plain).toFixed(0)} ms for a plain pattern`).toBeLessThan(MAX_RATIO);
  }, 120_000);
});
