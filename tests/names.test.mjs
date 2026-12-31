// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keccak256, toHex } from "../site/js/keccak.js";
import * as names from "../site/js/ai4-names.js";

const fixture = (file) => new Uint8Array(readFileSync(new URL("./fixtures/" + file, import.meta.url)));
const STATEMENT = fixture("architect-ai4-statement-v2.txt");
const MANIFEST = fixture("architect-ai4-manifest-v2.json");
const STATEMENT_URL = "https://www.thesingulant.ai/proof/control/architect-ai4-statement-v2.txt";
const MANIFEST_URL = "https://www.thesingulant.ai/proof/control/architect-ai4-manifest-v2.json";
const MANIFEST_SHA = "285aaf268758db04aa4543921dd636345329231cd614464d4181374d5ab96b20";
const STATEMENT_SHA = "63e604e25fe560f70ce5d165b289a794c8207bf8065c26c0b73fe0a4e4353338";
const TOKEN = "66a538e50d11aeaf95cff1ce057b7aa2255290266f4073576beb08450239249d";
const HOLDER = "ee6eb1cbed38f170031f1657f8257dc113c314e1";
const NOW = new Date("2026-12-07T00:00:00Z");

/** A stand-in for fetch: a chain endpoint and a file server, with a log of every request. */
function world(overrides = {}) {
  const w = {
    records: [MANIFEST_URL, MANIFEST_SHA],
    owner: HOLDER,
    files: { [MANIFEST_URL]: MANIFEST, [STATEMENT_URL]: STATEMENT },
    log: [],
    ...overrides,
  };
  w.fetchFn = async (url, init = {}) => {
    w.log.push({ url: String(url), method: init.method || "GET", credentials: init.credentials, body: init.body });
    if (init.method === "POST") {
      if (w.rpcDown) throw new TypeError("network error");
      if (Array.isArray(w.downUrls) && w.downUrls.includes(String(url))) throw new TypeError("network error");
      const call = JSON.parse(init.body).params[0];
      assert.equal(call.to, names.REGISTRY);
      const revert = () => ({
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted: ERC721: invalid token ID" } }),
      });
      let result;
      if (call.data.startsWith("0x6352211e")) {
        if (w.emptyOwner) result = "0x";
        else if (!w.owner || call.data !== names.ownerOfCall(TOKEN)) return revert();
        else result = "0x" + w.owner.padStart(64, "0");
      } else if (call.data === names.getManyCall(names.RECORD_KEYS, TOKEN)) {
        result = "0x" + (32).toString(16).padStart(64, "0") + names.encodeStringArray(w.records);
      } else result = "0x";
      return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
    }
    const bytes = w.files[String(url)];
    if (!bytes) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  };
  w.check = (name = "architect.ai4", options = {}) => names.checkName(name, { fetchFn: w.fetchFn, rpcUrls: ["https://rpc.test"], now: NOW, ...options });
  return w;
}

const failed = (report) => report.steps.filter((s) => s.status === "fail").map((s) => s.id);

test("keccak256 matches known values", () => {
  const hash = (text) => toHex(keccak256(new TextEncoder().encode(text)));
  assert.equal(hash(""), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(hash("abc"), "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  assert.equal(hash("a".repeat(200)).slice(0, 16), "96ea54061def936c"); // crosses the 136-byte block
  assert.equal(hash("ownerOf(uint256)").slice(0, 8), "6352211e");
  assert.equal(hash("getMany(string[],uint256)").slice(0, 8), "1bd8cc1a");
});

test("names are normalized and anything else is refused", () => {
  assert.equal(names.normalizeName(" Architect.AI4 "), "architect.ai4");
  assert.equal(names.normalizeName("example-agent.ai4"), "example-agent.ai4");
  for (const bad of ["", "ai4", ".ai4", "a.b.ai4", "architect.eth", "-a.ai4", "a-.ai4", "a b.ai4", "a_b.ai4", "ａ.ai4", null, 7]) {
    assert.equal(names.normalizeName(bad), null, String(bad));
  }
});

test("the token id of architect.ai4 is the one on the registry", () => {
  assert.equal(names.tokenIdOf("architect.ai4"), TOKEN);
});

test("string arrays survive an encode and decode round trip", () => {
  for (const list of [[], [""], ["a"], ["x".repeat(32)], ["x".repeat(33), "", "ünï"], [MANIFEST_URL, MANIFEST_SHA]]) {
    assert.deepEqual(names.decodeStringArray((32).toString(16).padStart(64, "0") + names.encodeStringArray(list)), list);
  }
  assert.throws(() => names.decodeStringArray("00"));
  assert.throws(() => names.decodeStringArray("f".repeat(128)));
});

test("the published files have the fingerprints the record names", async () => {
  assert.equal(await names.sha256Hex(MANIFEST), MANIFEST_SHA);
  assert.equal(await names.sha256Hex(STATEMENT), STATEMENT_SHA);
});

test("a valid record passes every step", async () => {
  const w = world();
  const report = await w.check();
  assert.equal(report.verdict, "valid");
  assert.deepEqual(report.steps.map((s) => [s.id, s.status]), [
    ["name", "pass"], ["chain", "pass"], ["manifest", "pass"], ["manifest_content", "pass"],
    ["statement", "pass"], ["statement_content", "pass"], ["window", "pass"],
  ]);
  assert.equal(report.facts.agent, "ai4bot");
  assert.equal(report.facts.holder, "0x" + HOLDER);
  assert.equal(report.facts.expires_at, "2027-02-21T05:38:32Z");
  assert.equal(report.facts.days_remaining, 76);
  assert.deepEqual(report.contacted, ["https://rpc.test", "https://www.thesingulant.ai"]);
  // Nothing private goes out: no credentials, and the only bodies are the two chain reads.
  assert.ok(w.log.every((r) => r.credentials === "omit"));
  assert.equal(w.log.filter((r) => r.method === "POST").length, 2);
});

test("every way of being wrong fails closed at the right step", async () => {
  const edit = (bytes, from, to) => new TextEncoder().encode(new TextDecoder().decode(bytes).replace(from, to));
  const cases = [
    ["not a name", { }, "architect.eth", "not_a_name", ["name"]],
    ["chain unreachable", { rpcDown: true }, undefined, "could_not_check", ["chain"]],
    ["name not registered", { owner: null }, undefined, "not_registered", ["chain"]],
    ["owner read returned nothing", { emptyOwner: true }, undefined, "could_not_check", ["chain"]],
    ["no record set", { records: ["", ""] }, undefined, "no_record", []],
    ["record hash malformed", { records: [MANIFEST_URL, "0x" + MANIFEST_SHA] }, undefined, "not_valid", ["manifest"]],
    ["record hash differs", { records: [MANIFEST_URL, "0".repeat(64)] }, undefined, "not_valid", ["manifest"]],
    ["manifest on http", { records: [MANIFEST_URL.replace("https:", "http:"), MANIFEST_SHA] }, undefined, "not_valid", ["manifest"]],
    ["manifest on another origin", { records: ["https://evil.example/m.json", MANIFEST_SHA] }, undefined, "not_valid", ["manifest"]],
    ["manifest missing", { files: {} }, undefined, "could_not_check", ["manifest"]],
    ["manifest changed by one byte", { files: { [MANIFEST_URL]: edit(MANIFEST, "text/plain", "text/plaix"), [STATEMENT_URL]: STATEMENT } }, undefined, "not_valid", ["manifest"]],
    ["statement changed by one byte", { files: { [MANIFEST_URL]: MANIFEST, [STATEMENT_URL]: edit(STATEMENT, "ai4bot", "ai4bat") } }, undefined, "not_valid", ["statement"]],
    ["statement missing", { files: { [MANIFEST_URL]: MANIFEST } }, undefined, "could_not_check", ["statement"]],
  ];
  for (const [label, overrides, name, verdict, failedSteps] of cases) {
    const report = await world(overrides).check(name);
    assert.equal(report.verdict, verdict, label);
    assert.deepEqual(failed(report), failedSteps, label);
    assert.notEqual(report.verdict, "valid", label);
    if (verdict === "not_registered") {
      assert.match(report.summary, /not registered/);
      assert.match(report.steps.find((s) => s.id === "chain").detail, /not registered/);
    }
    if (verdict === "could_not_check" && failedSteps.includes("chain")) {
      assert.match(report.summary, /Try again/);
    }
  }
});

test("an unregistered name is reported as not registered, not as a failed read", async () => {
  const report = await world({ owner: null }).check("sleek.ai4");
  assert.equal(report.verdict, "not_registered");
  assert.equal(report.summary, "sleek.ai4 is not registered.");
  assert.equal(report.facts.token_id, names.tokenIdOf("sleek.ai4"));
  assert.equal(report.steps[1].detail.includes("Could not read"), false);
  assert.deepEqual(report.contacted, ["https://rpc.test"]);
});

test("an unregistered read tries each public RPC and records every one that answered", async () => {
  const w = world({ owner: null });
  const report = await w.check("sleek.ai4", { rpcUrls: ["https://rpc.one", "https://rpc.two"] });
  assert.equal(report.verdict, "not_registered");
  assert.deepEqual(report.contacted, ["https://rpc.one", "https://rpc.two"]);
});

test("a down endpoint falls back to the next public RPC", async () => {
  const w = world({ downUrls: ["https://rpc.down"] });
  const report = await w.check("architect.ai4", { rpcUrls: ["https://rpc.down", "https://rpc.test"] });
  assert.equal(report.verdict, "valid");
  assert.deepEqual(report.contacted, ["https://rpc.test", "https://www.thesingulant.ai"]);
});

test("every configured chain endpoint is a free public https URL", () => {
  assert.ok(names.DEFAULT_RPC_URLS.length >= 2);
  for (const url of names.DEFAULT_RPC_URLS) {
    assert.equal(url.startsWith("https://"), true, url);
    assert.equal(/api[_-]?key|apikey=/i.test(url), false, url);
  }
});

test("a file on another origin is never requested", async () => {
  const w = world({ records: ["https://evil.example/m.json", MANIFEST_SHA] });
  await w.check();
  assert.ok(w.log.every((r) => !r.url.includes("evil.example")));
});

test("a consistent record for another name, chain or time is refused", async () => {
  const rebuild = async (statementText, manifestEdit = (m) => m) => {
    const statement = new TextEncoder().encode(statementText);
    const manifest = manifestEdit(JSON.parse(new TextDecoder().decode(MANIFEST)));
    manifest.artifact.sha256 = await names.sha256Hex(statement);
    const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2) + "\n");
    return world({ files: { [MANIFEST_URL]: manifestBytes, [STATEMENT_URL]: statement }, records: [MANIFEST_URL, await names.sha256Hex(manifestBytes)] });
  };
  const text = new TextDecoder().decode(STATEMENT);
  let report = await (await rebuild(text.replace("name: architect.ai4", "name: example-agent.ai4"))).check();
  assert.deepEqual([report.verdict, failed(report)], ["not_valid", ["statement_content"]]);
  report = await (await rebuild(text.replace("eip155:137", "eip155:1"))).check();
  assert.deepEqual([report.verdict, failed(report)], ["not_valid", ["statement_content"]]);
  report = await (await rebuild(text + "\nextra line")).check();
  assert.deepEqual([report.verdict, failed(report)], ["not_valid", ["statement_content"]]);
  report = await (await rebuild(text, (m) => ({ ...m, subject: { name: "example-agent.ai4" } }))).check();
  assert.deepEqual([report.verdict, failed(report)], ["not_valid", ["manifest_content"]]);
  // The same untouched record, checked before it starts and after it ends.
  report = await world().check("architect.ai4", { now: new Date("2026-11-23T05:38:31Z") });
  assert.deepEqual([report.verdict, failed(report)], ["not_valid", ["window"]]);
  report = await world().check("architect.ai4", { now: new Date("2027-02-21T05:38:32Z") });
  assert.deepEqual([report.verdict, failed(report), report.summary], ["not_valid", ["window"], "The control record has expired."]);
  report = await world().check("architect.ai4", { now: new Date("2027-02-21T05:38:31Z") });
  assert.equal(report.verdict, "valid");
});
