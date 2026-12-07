import { test } from "node:test";
import assert from "node:assert/strict";
import { Page } from "../site/js/app.js";

const fakeReport = (name) => ({ name, verdict: "valid", summary: "ok", steps: [], facts: {}, contacted: [], checkedAt: "2026-12-07T00:00:00.000Z" });

test("a check asks the visitor once, and a refusal contacts nothing", async () => {
  let asked = 0;
  let checked = 0;
  let answer = false;
  const page = new Page({ askToContact: async () => { asked += 1; return answer; }, check: async (name) => { checked += 1; return fakeReport(name); } });
  let result = await page.checkName("architect.ai4");
  assert.equal(result.ok, false);
  assert.equal(checked, 0);
  assert.equal(page.getState().version, 0);
  answer = true;
  result = await page.checkName("architect.ai4");
  assert.equal(result.ok, true);
  await page.checkName("example-agent.ai4");
  assert.deepEqual([asked, checked], [2, 2]); // asked again only because the first answer was no
  assert.equal(page.getState().lookups_allowed_this_visit, true);
});

test("bad input is refused before anything else happens", async () => {
  const page = new Page({ askToContact: async () => { throw new Error("must not ask"); }, check: async () => { throw new Error("must not check"); } });
  const result = await page.checkName("architect.eth");
  assert.deepEqual([result.ok, result.field], [false, "name"]);
});

test("recent checks are listed newest first, without repeats, and can be cleared", async () => {
  const page = new Page({ askToContact: async () => true, check: async (name) => fakeReport(name) });
  for (const name of ["a.ai4", "b.ai4", "a.ai4"]) await page.checkName(name);
  assert.deepEqual(page.getState().recent_checks.map((r) => r.name), ["a.ai4", "b.ai4"]);
  assert.equal(page.clearRecent().ok, true);
  assert.deepEqual(page.getState().recent_checks, []);
});

test("the page states what it cannot do and names no price or token", () => {
  const state = new Page().getState();
  assert.ok(state.not_supported.length >= 5);
  const text = JSON.stringify(state).toLowerCase();
  for (const word of ["$", "usd", "price of", "invest", "buy now"]) assert.ok(!text.includes(word), word);
});
