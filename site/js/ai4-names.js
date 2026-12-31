// Reads and checks the public control record of an .ai4 name, in the browser.
//
// An .ai4 name is a token on the Unstoppable Domains registry on Polygon. Its holder can
// write two public records on it:
//   ai4.control         the https address of a small manifest file
//   ai4.control.sha256  the SHA-256 of that manifest file
// The manifest names a statement file and its SHA-256. The statement says, in ten plain
// lines, which agent key may carry the name, under which referee key, and for how long.
//
// Everything here is a read. Nothing is signed, written or paid for.

import { keccak256, toHex, fromHex } from "./keccak.js";

export const CHAIN = "eip155:137";
export const REGISTRY = "0xa9a6A3626993D487d2Dbda3173cf58cA1a9D9e9f";
export const RECORD_KEYS = ["ai4.control", "ai4.control.sha256"];
export const DEFAULT_RPC_URLS = [
  "https://polygon-bor-rpc.publicnode.com",
  "https://polygon.drpc.org",
  "https://polygon.gateway.tenderly.co",
];
export const DEFAULT_FILE_ORIGINS = ["https://www.thesingulant.ai"];
export const MAX_FILE_BYTES = 65536;
export const STATEMENT_TITLE = "AI4 name control statement v1";
export const MANIFEST_SCHEMA = "ai4.proof-manifest.v1";

const SELECTOR_OWNER_OF = "6352211e"; // ownerOf(uint256)
const SELECTOR_GET_MANY = "1bd8cc1a"; // getMany(string[],uint256)
const HEX64 = /^[0-9a-f]{64}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const encoder = new TextEncoder();

/** Lowercase and validate a name such as "architect.ai4". Returns null when it is not one. */
export function normalizeName(input) {
  if (typeof input !== "string") return null;
  const name = input.trim().toLowerCase();
  const parts = name.split(".");
  if (parts.length !== 2 || parts[1] !== "ai4" || !LABEL.test(parts[0])) return null;
  return name;
}

/** The registry token id of a name: the ENS-style name hash, as 64 hex characters. */
export function tokenIdOf(name) {
  let node = new Uint8Array(32);
  for (const label of name.split(".").reverse()) {
    const joined = new Uint8Array(64);
    joined.set(node, 0);
    joined.set(keccak256(encoder.encode(label)), 32);
    node = keccak256(joined);
  }
  return toHex(node);
}

function word(value) {
  return BigInt(value).toString(16).padStart(64, "0");
}

/** ABI-encode a string[] (without the leading offset word). */
export function encodeStringArray(strings) {
  const bodies = strings.map((text) => {
    const bytes = encoder.encode(text);
    const padded = Math.ceil(bytes.length / 32) * 32;
    return word(bytes.length) + toHex(bytes).padEnd(padded * 2, "0");
  });
  let offset = 32 * strings.length;
  let head = "";
  for (const body of bodies) {
    head += word(offset);
    offset += body.length / 2;
  }
  return word(strings.length) + head + bodies.join("");
}

/** Decode the return value of a function that returns one string[]. Throws on malformed data. */
export function decodeStringArray(hex) {
  const data = fromHex(hex);
  const read = (at) => {
    if (at + 32 > data.length) throw new Error("record data is cut short");
    const value = BigInt("0x" + toHex(data.subarray(at, at + 32)));
    if (value > BigInt(data.length)) throw new Error("record data points outside itself");
    return Number(value);
  };
  const base = read(0);
  const count = read(base);
  if (count > 16) throw new Error("more records than were asked for");
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const start = base + 32 + read(base + 32 + 32 * i);
    const length = read(start);
    if (start + 32 + length > data.length) throw new Error("record data is cut short");
    out.push(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(start + 32, start + 32 + length)));
  }
  return out;
}

export function ownerOfCall(tokenIdHex) {
  return "0x" + SELECTOR_OWNER_OF + tokenIdHex;
}

export function getManyCall(keys, tokenIdHex) {
  return "0x" + SELECTOR_GET_MANY + word(64) + tokenIdHex + encodeStringArray(keys);
}

/** SHA-256 of bytes as 64 hex characters, with the browser's own Web Crypto. */
export async function sha256Hex(bytes) {
  return toHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)));
}

/** Parse the ten-line statement. Returns {ok, fields} or {ok: false, reason}. */
export function parseStatement(text) {
  const lines = text.split("\n");
  if (lines.length !== 10) return { ok: false, reason: `expected 10 lines, found ${lines.length}` };
  if (lines[0] !== STATEMENT_TITLE) return { ok: false, reason: "the first line is not the statement title" };
  const order = ["system", "name", "chain", "referee_key", "agent", "agent_key_id", "not_before", "expires_at"];
  const fields = {};
  for (let i = 0; i < order.length; i += 1) {
    const prefix = order[i] + ": ";
    if (!lines[i + 1].startsWith(prefix)) return { ok: false, reason: `line ${i + 2} should start with "${prefix}"` };
    fields[order[i]] = lines[i + 1].slice(prefix.length);
  }
  fields.sentence = lines[9];
  if (!HEX64.test(fields.referee_key)) return { ok: false, reason: "referee_key is not 64 lowercase hex characters" };
  if (!HEX64.test(fields.agent_key_id)) return { ok: false, reason: "agent_key_id is not 64 lowercase hex characters" };
  if (!TIME.test(fields.not_before) || !TIME.test(fields.expires_at)) return { ok: false, reason: "a date is not in the form 2026-01-31T00:00:00Z" };
  if (!(Date.parse(fields.not_before) < Date.parse(fields.expires_at))) return { ok: false, reason: "the window ends before it starts" };
  return { ok: true, fields };
}

/** Parse the manifest file. Returns {ok, manifest} or {ok: false, reason}. */
export function parseManifest(text) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    return { ok: false, reason: "the manifest is not JSON" };
  }
  const artifact = manifest && manifest.artifact;
  if (!manifest || manifest.schema_version !== MANIFEST_SCHEMA) return { ok: false, reason: `schema_version is not ${MANIFEST_SCHEMA}` };
  if (!manifest.subject || typeof manifest.subject.name !== "string") return { ok: false, reason: "subject.name is missing" };
  if (!artifact || typeof artifact.uri !== "string" || !HEX64.test(String(artifact.sha256))) return { ok: false, reason: "artifact.uri or artifact.sha256 is missing or malformed" };
  return { ok: true, manifest };
}

function allowedFileUrl(value, origins) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: "the address is not a URL" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "the address is not https" };
  if (url.username || url.password) return { ok: false, reason: "the address carries a login" };
  if (!origins.includes(url.origin)) return { ok: false, reason: `this site only fetches control files from ${origins.join(", ")}; the record points to ${url.origin}` };
  return { ok: true, url };
}

async function fetchBytes(fetchFn, url) {
  const response = await fetchFn(url, { method: "GET", credentials: "omit", redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_FILE_BYTES) throw new Error("the file is larger than this site reads");
  return bytes;
}

function rpcErrorMessage(body) {
  if (body && body.error && body.error.message) return String(body.error.message).slice(0, 120);
  return "the endpoint returned no result";
}

/** True when the node answered that the contract call reverted, not that the node failed. */
export function isExecutionRevert(body) {
  const err = body && body.error;
  if (!err) return false;
  const message = String(err.message || "").toLowerCase();
  const data = typeof err.data === "string" ? err.data.toLowerCase() : "";
  return err.code === 3 || message.includes("execution reverted") || data.startsWith("0x08c379a0");
}

/** ownerOf reverts with this when the registry has no token for the name. */
export function isMissingNameRevert(message) {
  const text = String(message || "").toLowerCase();
  return text.includes("invalid token id") || (text.includes("erc721") && text.includes("invalid token"));
}

function isZeroHolder(result) {
  return typeof result === "string" && /^0x0{64}$/i.test(result);
}

function rememberRpc(contacted, rpcUrls) {
  for (const rpcUrl of rpcUrls || []) {
    const origin = new URL(rpcUrl).origin;
    if (!contacted.includes(origin)) contacted.push(origin);
  }
}

async function ethCall(fetchFn, rpcUrls, data) {
  let lastError = new Error("no chain endpoint is configured");
  let revert = null;
  const answered = [];
  for (const rpcUrl of rpcUrls) {
    try {
      const response = await fetchFn(rpcUrl, {
        method: "POST",
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: REGISTRY, data }, "latest"] }),
      });
      if (!response.ok) throw new Error(`the endpoint answered ${response.status}`);
      const body = await response.json();
      if (body && typeof body.result === "string" && /^0x[0-9a-fA-F]*$/.test(body.result)) {
        answered.push(rpcUrl);
        return { result: body.result, rpcUrl, answered };
      }
      if (isExecutionRevert(body)) {
        answered.push(rpcUrl);
        revert = { message: rpcErrorMessage(body), rpcUrl };
        continue;
      }
      throw new Error(rpcErrorMessage(body));
    } catch (error) {
      lastError = error;
    }
  }
  if (revert) {
    const error = new Error(revert.message);
    error.reverted = true;
    error.rpcUrl = revert.rpcUrl;
    error.answered = answered;
    throw error;
  }
  lastError.answered = answered;
  throw lastError;
}

/**
 * Check one name end to end and report every step.
 *
 * @param {string} input  A name such as "architect.ai4".
 * @param {object} options  fetchFn, rpcUrls, fileOrigins and now (a Date) can be supplied; tests do.
 * @returns {Promise<object>} {name, verdict, summary, steps, facts, contacted, checkedAt}
 *   verdict is one of: "valid", "not_valid", "no_record", "not_registered", "not_a_name", "could_not_check".
 */
export async function checkName(input, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch.bind(globalThis);
  const rpcUrls = options.rpcUrls || DEFAULT_RPC_URLS;
  const fileOrigins = options.fileOrigins || DEFAULT_FILE_ORIGINS;
  const now = options.now || new Date();
  const steps = [];
  const facts = {};
  const contacted = [];
  const report = { name: null, verdict: "could_not_check", summary: "", steps, facts, contacted, checkedAt: now.toISOString() };
  const step = (id, title, status, detail) => steps.push({ id, title, status, detail });
  const finish = (verdict, summary) => Object.assign(report, { verdict, summary });

  const name = normalizeName(input);
  if (!name) {
    step("name", "Read the name", "fail", "A name here is one label and .ai4, such as example-agent.ai4.");
    return finish("not_a_name", "That is not an .ai4 name.");
  }
  report.name = name;
  facts.chain = CHAIN;
  facts.registry = REGISTRY;
  facts.token_id = tokenIdOf(name);
  step("name", "Read the name", "pass", `${name} has registry id ${facts.token_id}.`);

  const readFailed = (error) => {
    const reason = error && error.message ? String(error.message).slice(0, 120) : "the endpoint did not answer";
    step("chain", "Read the public record on Polygon", "fail", `Could not read the public record: ${reason}. Try again.`);
    return finish("could_not_check", "The public record could not be read just now. Try again.");
  };
  const notRegistered = (rpcUrlsAnswered) => {
    rememberRpc(contacted, rpcUrlsAnswered);
    step("chain", "Read the public record on Polygon", "fail", `${name} is not registered. The registry has no token for this name.`);
    return finish("not_registered", `${name} is not registered.`);
  };

  let records;
  try {
    let owner;
    try {
      owner = await ethCall(fetchFn, rpcUrls, ownerOfCall(facts.token_id));
    } catch (error) {
      if (error && error.reverted && isMissingNameRevert(error.message)) return notRegistered(error.answered);
      rememberRpc(contacted, error && error.answered);
      return readFailed(error);
    }
    rememberRpc(contacted, owner.answered || [owner.rpcUrl]);
    if (isZeroHolder(owner.result)) return notRegistered(owner.answered || [owner.rpcUrl]);
    if (owner.result.length !== 66) return readFailed(new Error("the endpoint returned an owner value this page could not read"));
    facts.holder = "0x" + owner.result.slice(26);
    const manyUrls = [owner.rpcUrl, ...rpcUrls.filter((url) => url !== owner.rpcUrl)];
    let many;
    try {
      many = await ethCall(fetchFn, manyUrls, getManyCall(RECORD_KEYS, facts.token_id));
    } catch (error) {
      rememberRpc(contacted, error && error.answered);
      return readFailed(error);
    }
    rememberRpc(contacted, many.answered || [many.rpcUrl]);
    records = decodeStringArray(many.result);
    if (records.length !== RECORD_KEYS.length) return readFailed(new Error("the registry returned an unexpected number of records"));
  } catch (error) {
    return readFailed(error);
  }
  [facts.control_url, facts.control_sha256] = records;
  if (!facts.control_url && !facts.control_sha256) {
    step("chain", "Read the public record on Polygon", "pass", `Held by ${facts.holder}. No control record is set.`);
    return finish("no_record", `${name} is registered, and its holder has not published a control record.`);
  }
  step("chain", "Read the public record on Polygon", "pass", `Held by ${facts.holder}. The record points to ${facts.control_url} with fingerprint ${facts.control_sha256}.`);
  if (!HEX64.test(facts.control_sha256)) {
    step("manifest", "Fetch the manifest and compare its fingerprint", "fail", "The fingerprint on the record is not 64 lowercase hex characters.");
    return finish("not_valid", "The record on the name is malformed.");
  }

  const fetchChecked = async (id, title, address, expected) => {
    const allowed = allowedFileUrl(address, fileOrigins);
    if (!allowed.ok) {
      step(id, title, "fail", `Not fetched: ${allowed.reason}.`);
      return null;
    }
    let bytes;
    try {
      bytes = await fetchBytes(fetchFn, allowed.url.href);
      if (!contacted.includes(allowed.url.origin)) contacted.push(allowed.url.origin);
    } catch (error) {
      step(id, title, "fail", `Could not fetch ${allowed.url.href}: ${error.message}.`);
      return undefined;
    }
    const actual = await sha256Hex(bytes);
    if (actual !== expected) {
      step(id, title, "fail", `The file's fingerprint is ${actual}. The record says ${expected}. They differ.`);
      return null;
    }
    step(id, title, "pass", `The file's fingerprint is ${actual}, the same as the record.`);
    return new TextDecoder().decode(bytes);
  };

  const manifestText = await fetchChecked("manifest", "Fetch the manifest and compare its fingerprint", facts.control_url, facts.control_sha256);
  if (manifestText === undefined) return finish("could_not_check", "A published file could not be fetched just now. Try again.");
  if (manifestText === null) return finish("not_valid", "The manifest does not match the record on the name.");
  const parsedManifest = parseManifest(manifestText);
  if (!parsedManifest.ok || parsedManifest.manifest.subject.name !== name) {
    step("manifest_content", "Read the manifest", "fail", parsedManifest.ok ? `It is about ${parsedManifest.manifest.subject.name}, not ${name}.` : parsedManifest.reason + ".");
    return finish("not_valid", "The manifest is not a valid manifest for this name.");
  }
  facts.statement_url = parsedManifest.manifest.artifact.uri;
  facts.statement_sha256 = parsedManifest.manifest.artifact.sha256;
  step("manifest_content", "Read the manifest", "pass", `It is about ${name} and names a statement at ${facts.statement_url}.`);

  const statementText = await fetchChecked("statement", "Fetch the statement and compare its fingerprint", facts.statement_url, facts.statement_sha256);
  if (statementText === undefined) return finish("could_not_check", "A published file could not be fetched just now. Try again.");
  if (statementText === null) return finish("not_valid", "The statement does not match the manifest.");
  const parsed = parseStatement(statementText);
  const problem = !parsed.ok ? parsed.reason
    : parsed.fields.name !== name ? `it is about ${parsed.fields.name}, not ${name}`
    : parsed.fields.chain !== CHAIN ? `it names chain ${parsed.fields.chain}, not ${CHAIN}` : null;
  if (problem) {
    step("statement_content", "Read the statement", "fail", `The statement is not valid: ${problem}.`);
    return finish("not_valid", "The statement is not a valid statement for this name.");
  }
  Object.assign(facts, {
    agent: parsed.fields.agent,
    agent_key_id: parsed.fields.agent_key_id,
    referee_key: parsed.fields.referee_key,
    not_before: parsed.fields.not_before,
    expires_at: parsed.fields.expires_at,
  });
  step("statement_content", "Read the statement", "pass", `Agent "${facts.agent}" may carry ${name}, under referee key ${facts.referee_key}.`);

  const from = Date.parse(facts.not_before);
  const until = Date.parse(facts.expires_at);
  if (now.getTime() < from || now.getTime() >= until) {
    step("window", "Check the dates", "fail", `The statement runs from ${facts.not_before} to ${facts.expires_at}. It is not in force at ${report.checkedAt}.`);
    return finish("not_valid", now.getTime() < from ? "The control record has not started yet." : "The control record has expired.");
  }
  facts.days_remaining = Math.floor((until - now.getTime()) / 86400000);
  step("window", "Check the dates", "pass", `In force from ${facts.not_before} until ${facts.expires_at}: ${facts.days_remaining} days remain.`);
  return finish("valid", `${name} has a valid public control record: its holder says agent "${facts.agent}" may carry the name until ${facts.expires_at}.`);
}

/** What a valid record does and does not show. The page and the assistant use the same words. */
export const LIMITS = [
  "A valid record shows what the holder of the name published. It does not show that an agent you are talking to holds the named key.",
  "It is not a rating, a guarantee or insurance, and it says nothing about what an agent will do.",
  "It grants no permission and moves no funds.",
];
