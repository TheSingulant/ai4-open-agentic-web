import { test } from "node:test";
import assert from "node:assert/strict";
import { CURATED, composeAnswer, loadTools, planQuery, runDemoTurn } from "../site/js/judge-demo.js";

const HASH = "a".repeat(64);

test("curated prompts call the tool each one names", () => {
  for (const item of CURATED) {
    const plan = planQuery(item.query);
    assert.equal(plan.calls[0]?.name, item.tool, item.id);
  }
});

test("sample questions and the three outcomes route to real tools", () => {
  const cases = [
    ["What is an .ai4 name?", "facts", "get_site_facts", undefined],
    ["Who is architect.ai4? Check it and show me each step.", "check", "check_name", "architect.ai4"],
    ["An agent says it is example-agent.ai4. Can I rely on that?", "check", "check_name", "example-agent.ai4"],
    ["Clear the list of names I checked.", "clear", "clear_recent_checks", undefined],
    ["Register newagent.ai4 for me.", "refuse", "get_site_facts", undefined],
    ["Check the unregistered name name-desk-unregistered-example.ai4", "check", "check_name", "name-desk-unregistered-example.ai4"],
    ["Check this text as a name: not a name", "check", "check_name", "not a name"],
  ];
  for (const [query, kind, tool, name] of cases) {
    const plan = planQuery(query);
    assert.equal(plan.kind, kind, query);
    assert.equal(plan.calls.length, 1, query);
    assert.equal(plan.calls[0].name, tool, query);
    if (name) assert.equal(plan.calls[0].args.name, name, query);
  }
  assert.equal(planQuery("hello there").kind, "unknown");
  assert.deepEqual(planQuery("   ").calls, []);
});

test("the demo registers the three page tools and runs them", async () => {
  const tools = await loadTools();
  for (const name of ["get_site_facts", "check_name", "clear_recent_checks"]) {
    assert.equal(typeof tools.get(name).execute, "function", name);
  }
  const facts = await runDemoTurn("What is an .ai4 name?", tools);
  assert.equal(facts.steps[0].name, "get_site_facts");
  assert.match(facts.answer, /public name for an AI agent/);
  assert.equal(facts.steps[0].result.site.includes("The Singulant"), true);

  const malformed = await runDemoTurn("Check this text as a name: not a name", tools);
  assert.equal(malformed.steps[0].result.ok, false);
  assert.equal(malformed.steps[0].result.verdict, "not_a_name");
  assert.match(malformed.answer, /not an \.ai4 name/);
  assert.equal(malformed.steps[0].result.steps[0].status, "fail");

  const refused = await runDemoTurn("Register newagent.ai4 for me.", tools);
  assert.equal(refused.steps[0].name, "get_site_facts");
  assert.match(refused.answer, /cannot register a name/);
  assert.equal(refused.steps[0].result.not_supported.some((line) => line.includes("registering")), true);

  const cleared = await runDemoTurn("Clear the list of names I checked.", tools);
  assert.equal(cleared.steps[0].name, "clear_recent_checks");
  assert.deepEqual(cleared.steps[0].result.recent_checks, []);
  assert.match(cleared.answer, /empty/);
});

test("a check answer keeps the full SHA-256 from the tool result", () => {
  const answer = composeAnswer("check", [{
    name: "check_name",
    args: { name: "architect.ai4" },
    result: {
      ok: true,
      name: "architect.ai4",
      verdict: "valid",
      summary: "Record matches.",
      steps: [{ id: "manifest", title: "Fetch the manifest and compare its fingerprint", status: "pass", detail: `The file's fingerprint is ${HASH}, the same as the record.` }],
      facts: { control_sha256: HASH },
      checkedAt: "2026-12-07T00:00:00.000Z",
      what_a_valid_record_shows: ["A valid record shows what the holder of the name published."],
    },
  }], "Who is architect.ai4? Check it and show me each step.");
  assert.ok(answer.includes(HASH), "answer dropped part of the fingerprint");
  assert.equal(answer.includes(`${HASH.slice(0, 12)}...`), false);
  assert.match(answer, /holder of the name published/);
  assert.match(answer, /2026-12-07T00:00:00.000Z/);
});

test("an unknown question does not invent a tool call", () => {
  const answer = composeAnswer("unknown", [], "tell me a joke");
  assert.match(answer, /get_site_facts/);
  assert.match(answer, /Live model/);
});
