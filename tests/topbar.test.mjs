import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../site/css/site.css", import.meta.url), "utf8");

test("the Singulant top bar links the sibling projects in order and marks Name Desk as current", () => {
  const bar = html.slice(html.indexOf("<div class=\"sgtb\""), html.indexOf("<header class=\"top\""));
  assert.match(bar, /<a class="sgtb-brand" href="https:\/\/www\.thesingulant\.ai\/"[^>]*>The <span class="sgtb-s">S<\/span>ingulant<\/a>/);
  const links = [...bar.matchAll(/<a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)].map((m) => [m[3], m[1], Boolean(m[2])]);
  assert.deepEqual(links, [
    ["thesingulant.ai", "https://www.thesingulant.ai/", false],
    ["Talk", "https://www.thesingulant.ai/talk/", false],
    ["Proof", "https://www.thesingulant.ai/proof/", false],
    ["Name Desk", "https://names.thesingulant.ai/", true],
    ["Rulebook", "https://singulant.tech/rulebook/", false],
    ["Cycle Index", "https://www.thesingulant.ai/cycle-index/", false],
  ]);
  assert.ok(html.indexOf("data-singulant-top-bar") < html.indexOf("<header class=\"top\""), "the bar sits above the sticky page header");
  assert.ok(!/<script/.test(bar) && !/src="https?:/.test(bar), "the bar has no scripts and no remote assets");
  assert.ok(css.includes(".sgtb .sgtb-links a[aria-current=\"page\"]"));
});
