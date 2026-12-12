import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Page, badgeForStep, badgeForVerdict, formatStamp, hashesInText, sha256Fields } from "../site/js/app.js";

const root = new URL("..", import.meta.url);

function walk(relative) {
  const absolute = join(root.pathname, relative);
  const info = statSync(absolute);
  if (info.isDirectory()) return readdirSync(absolute).flatMap((name) => walk(join(relative, name)));
  return [absolute];
}

test("badges, timestamps and fingerprints stay explicit", () => {
  assert.equal(badgeForVerdict("valid"), "pass");
  assert.equal(badgeForVerdict("no_record"), "warn");
  assert.equal(badgeForVerdict("could_not_check"), "warn");
  assert.equal(badgeForVerdict("not_valid"), "fail");
  assert.equal(badgeForVerdict("not_a_name"), "fail");
  assert.equal(badgeForStep({ status: "pass", id: "chain" }, "no_record"), "warn");
  assert.equal(badgeForStep({ status: "pass", id: "name" }, "valid"), "pass");
  assert.equal(badgeForStep({ status: "fail", id: "manifest" }, "not_valid"), "fail");
  assert.equal(formatStamp("2026-12-07T00:00:00.000Z"), "7 Dec 2026, 00:00:00 UTC");
  const hash = "ab".repeat(32);
  assert.equal(hash.length, 64);
  assert.deepEqual(hashesInText(`fingerprint ${hash}.`), [hash]);
  assert.deepEqual(hashesInText("abc"), []);
  const rows = sha256Fields({ facts: { control_sha256: hash, statement_sha256: "c".repeat(64) } });
  assert.deepEqual(rows.map((row) => row[1].length), [64, 64]);
});

test("a malformed name draws a failed step and contacts nothing", async () => {
  let report = null;
  const page = new Page({
    askToContact: async () => { throw new Error("must not ask"); },
    check: async () => { throw new Error("must not check"); },
  });
  page.onChange((change) => { report = change.report || report; });
  const result = await page.checkName("not a name");
  assert.equal(result.ok, false);
  assert.equal(result.field, "name");
  assert.equal(result.verdict, "not_a_name");
  assert.equal(report.steps[0].status, "fail");
  assert.equal(page.getState().recent_checks.length, 0);
  assert.equal(page.getState().version, 0);
});

test("the page is launch-ready and carries the Singulant mark", () => {
  const html = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
  assert.equal(html.includes("noindex"), false);
  for (const needle of [
    "og-image.png",
    "favicon.png",
    "brand/singulant-mark.png",
    "https://thesingulant.ai",
    "Interactive Judge Demo",
    "Why verifiable AI agent names matter",
    "architect.ai4",
    "name-desk-unregistered-example.ai4",
    "not a name",
    "get_site_facts",
    "check_name",
    "clear_recent_checks",
  ]) assert.ok(html.includes(needle), needle);
  for (const file of ["site/og-image.png", "site/favicon.png", "site/favicon-192.png", "site/apple-touch-icon.png", "site/brand/singulant-mark.png", "site/brand/singulant-icon-1024.png"]) {
    assert.equal(statSync(new URL("../" + file, import.meta.url)).isFile(), true, file);
  }
});

test("our files and the edited runtime files have no em dash or en dash", () => {
  const files = [
    "README.md",
    "site/index.html",
    "site/site.js",
    "site/site-actions.js",
    "site/runtime/README.md",
    "site/runtime/ui.js",
    "site/runtime/action-transport.js",
    "site/runtime/actions.js",
    ...walk("site/css"),
    ...walk("site/js"),
    ...walk("tests"),
  ];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(text.includes("\u2014"), false, file);
    assert.equal(text.includes("\u2013"), false, file);
  }
  const dialog = readFileSync(new URL("../site/runtime/action-transport.js", import.meta.url), "utf8");
  assert.match(dialog, /\$\{i\.action\}: \$\{i\.origin\}/);
});
