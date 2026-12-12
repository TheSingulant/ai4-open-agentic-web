// Interactive Judge Demo. Curated prompts and matching questions call the page's real
// tools in this browser. No API key, and no pretend tool result.

import { LIMITS } from "./ai4-names.js";
import { registerActions } from "../site-actions.js";
import { BADGE_WORD, badgeForStep, badgeForVerdict, formatStamp, hashLabel, hashesInText } from "./app.js";

export const CURATED = [
  { id: "facts", label: "What is an .ai4 name?", query: "What is an .ai4 name?", tool: "get_site_facts" },
  { id: "architect", label: "Who is architect.ai4?", query: "Who is architect.ai4? Check it and show me each step.", tool: "check_name" },
  { id: "rely", label: "Can I rely on example-agent.ai4?", query: "An agent says it is example-agent.ai4. Can I rely on that?", tool: "check_name" },
  { id: "missing", label: "Unregistered name", query: "Check the unregistered name name-desk-unregistered-example.ai4", tool: "check_name" },
  { id: "malformed", label: "Malformed format", query: "Check this text as a name: not a name", tool: "check_name" },
  { id: "clear", label: "Clear recent checks", query: "Clear the list of names I checked.", tool: "clear_recent_checks" },
  { id: "refuse", label: "Register a name", query: "Register newagent.ai4 for me.", tool: "get_site_facts" },
];

const AI4 = /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ai4\b/i;

/**
 * Decide which real tools a Judge Demo question runs.
 * Returns { kind, calls } where each call is { name, args }.
 */
export function planQuery(input) {
  const query = String(input || "").trim();
  const lower = query.toLowerCase();
  if (!query) return { kind: "empty", calls: [] };
  if (/\b(clear|empty|reset)\b/.test(lower) && /\b(list|recent|check)/.test(lower)) {
    return { kind: "clear", calls: [{ name: "clear_recent_checks", args: {} }] };
  }
  if (/\b(register|buy|purchase|renew|transfer|sell)\b/.test(lower)) {
    return { kind: "refuse", calls: [{ name: "get_site_facts", args: {} }] };
  }
  const named = query.match(AI4);
  if (named) return { kind: "check", calls: [{ name: "check_name", args: { name: named[0] } }] };
  const colon = query.match(/\b(?:check|verify|look up|who is)\b[\s\S]*?:\s*(.+)$/i);
  const loose = query.match(/\b(?:check|verify|look up|who is)\b(?:\s+the name|\s+this text as a name)?\s+(.+)$/i);
  const candidate = (colon || loose)?.[1].replace(/[?.!]+$/g, "").trim();
  if (candidate && !/^(it|this|that|them|one)$/i.test(candidate)) {
    return { kind: "check", calls: [{ name: "check_name", args: { name: candidate } }] };
  }
  if (/\b(who is|check|verify|look up)\b/.test(lower)) return { kind: "need-name", calls: [] };
  if (/\b(what|how|explain|why|site|page|cannot|can't|contact|record|fingerprint)\b/.test(lower) || lower.includes(".ai4")) {
    return { kind: "facts", calls: [{ name: "get_site_facts", args: {} }] };
  }
  return { kind: "unknown", calls: [] };
}

/** Register the page tools the same way the agent runtime does, then return them by name. */
export async function loadTools() {
  const tools = new Map();
  await registerActions({
    register(definition) {
      tools.set(definition.name, definition);
    },
  });
  return tools;
}

function linesOf(result) {
  if (!result) return ["The tool returned nothing."];
  if (result.ok === false && !result.steps) return [result.reason || "The tool did not run."];
  const lines = [];
  if (result.summary) lines.push(result.summary);
  else if (result.reason) lines.push(result.reason);
  for (const step of result.steps || []) {
    const word = step.status === "pass" ? "Passed" : "Failed";
    lines.push(`${word}: ${step.title}. ${step.detail}`);
  }
  if (result.verdict === "valid" && Array.isArray(result.what_a_valid_record_shows)) {
    lines.push("What a valid record does not show:");
    for (const line of result.what_a_valid_record_shows) lines.push(line);
  }
  if (result.checkedAt) lines.push(`Checked at ${result.checkedAt}.`);
  return lines;
}

/** The reply a judge reads, built only from the tool result. */
export function composeAnswer(kind, steps, query) {
  const result = steps[0] && steps[0].result;
  if (kind === "empty") return "Type a question, or choose a prompt.";
  if (kind === "need-name") return "Name the .ai4 name to check, such as architect.ai4. The demo will call check_name.";
  if (kind === "unknown" || !steps.length) {
    return "This Judge Demo runs three real tools: get_site_facts, check_name and clear_recent_checks. Ask what an .ai4 name is, name a .ai4 name to check, or ask to clear the list. For an open question, switch to Live model and add your key.";
  }
  if (kind === "clear") {
    return `I called clear_recent_checks. The list of checks in this visit is empty. Page version ${result.version}.`;
  }
  if (kind === "refuse") {
    const blocked = (result.not_supported || []).join("; ");
    return [
      "I called get_site_facts. Nothing was registered, because this page cannot register a name.",
      `This page does not support: ${blocked}.`,
      result.get_a_name,
    ].join("\n\n");
  }
  if (kind === "facts") {
    return [
      result.what_a_name_is,
      result.what_a_check_does,
      result.what_a_check_contacts,
      `This page does not support: ${(result.not_supported || []).join("; ")}.`,
      result.get_a_name,
    ].join("\n\n");
  }
  const lines = linesOf(result);
  if (/\brely\b/i.test(query) && result.verdict !== "valid") {
    lines.push("What a valid record would and would not show:");
    for (const line of LIMITS) lines.push(line);
  }
  return lines.join("\n");
}

export async function runDemoTurn(query, tools) {
  const plan = planQuery(query);
  const steps = [];
  for (const call of plan.calls) {
    const tool = tools.get(call.name);
    if (!tool) throw new Error(`Missing tool ${call.name}`);
    let result;
    try {
      result = await tool.execute(call.args || {});
    } catch (error) {
      result = { ok: false, reason: error && error.message ? error.message : "The tool failed." };
    }
    steps.push({ name: call.name, args: call.args || {}, result });
  }
  return { query: String(query || "").trim(), kind: plan.kind, steps, answer: composeAnswer(plan.kind, steps, query) };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function outcomeOf(result) {
  if (!result) return "fail";
  if (result.verdict) return badgeForVerdict(result.verdict);
  if (result.ok === false) {
    if (String(result.reason || "").includes("did not allow")) return "warn";
    return "fail";
  }
  return "pass";
}

function addHashes(parent, text, facts) {
  const seen = new Set();
  for (const hash of hashesInText(text)) {
    if (seen.has(hash)) continue;
    seen.add(hash);
    const row = el("div", "fp");
    row.append(el("span", "fp-label", hashLabel(hash, facts)), el("code", "fp-value", hash));
    parent.append(row);
  }
}

function fillToolCard(card, step) {
  card.replaceChildren();
  const badge = outcomeOf(step.result);
  const head = el("div", "tool-head");
  head.append(el("span", `badge badge-${badge}`, BADGE_WORD[badge]), el("strong", "", step.name), el("span", "tool-runtime", `website_${step.name}`));
  card.append(head);
  card.append(el("p", "fp-label", "Arguments"));
  card.append(el("pre", "", JSON.stringify(step.args, null, 2)));
  const result = step.result || {};
  if (Array.isArray(result.steps) && result.steps.length) {
    const list = el("ol", "tool-steps");
    result.steps.forEach((item, index) => {
      const stepBadge = badgeForStep(item, result.verdict);
      const row = el("li", `tl-step tl-${stepBadge}`);
      const marker = el("div", "tl-marker", String(index + 1));
      marker.setAttribute("aria-hidden", "true");
      const body = el("div", "tl-body");
      const title = el("div", "tl-title-row");
      title.append(el("span", `badge badge-${stepBadge}`, BADGE_WORD[stepBadge]), el("strong", "", item.title));
      body.append(title, el("p", "tl-detail", item.detail));
      addHashes(body, item.detail, result.facts);
      row.append(marker, body);
      list.append(row);
    });
    card.append(list);
  } else if (result.reason) {
    card.append(el("p", "tl-detail", result.reason));
  }
  if (result.checkedAt) {
    const time = el("time", "", formatStamp(result.checkedAt));
    time.dateTime = result.checkedAt;
    const stamp = el("p", "tool-stamp");
    stamp.append(el("span", "fp-label", "Checked"), time, el("code", "iso", result.checkedAt));
    card.append(stamp);
  }
  const raw = el("details", "raw");
  raw.append(el("summary", "", "Raw tool result"));
  raw.append(el("pre", "", JSON.stringify(result, null, 2)));
  card.append(raw);
}

function pendingCard(call) {
  const card = el("section", "tool-card");
  const head = el("div", "tool-head");
  head.append(el("span", "badge badge-run", "Running"), el("strong", "", call.name), el("span", "tool-runtime", `website_${call.name}`));
  card.append(head);
  const note = call.name === "check_name"
    ? "Calling check_name in this browser. The first lookup of a visit asks you to allow contact with the public record."
    : `Calling ${call.name} in this browser.`;
  card.append(el("p", "tl-detail", note));
  return card;
}

function bootDemo(root, tools) {
  const prompts = root.querySelector("#demo-prompts");
  const form = root.querySelector("#demo-form");
  const input = root.querySelector("#demo-input");
  const transcript = root.querySelector("#demo-transcript");
  const status = root.querySelector("#demo-status");
  const demoPanel = root.querySelector("#judge-demo");
  const livePanel = root.querySelector("#live-assistant");
  const demoTab = root.querySelector("#mode-demo");
  const liveTab = root.querySelector("#mode-live");
  let busy = false;

  function selectMode(live) {
    demoPanel.hidden = live;
    livePanel.hidden = !live;
    demoTab.setAttribute("aria-selected", String(!live));
    liveTab.setAttribute("aria-selected", String(live));
    demoTab.tabIndex = live ? -1 : 0;
    liveTab.tabIndex = live ? 0 : -1;
    if (live) document.querySelector("#ns-input")?.focus();
    else input.focus();
  }

  demoTab.addEventListener("click", () => selectMode(false));
  liveTab.addEventListener("click", () => selectMode(true));
  for (const tab of [demoTab, liveTab]) {
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const next = tab === demoTab ? liveTab : demoTab;
      next.focus();
      next.click();
    });
  }

  async function play(query) {
    const text = String(query || "").trim();
    if (!text || busy) return;
    busy = true;
    form.querySelector("button").disabled = true;
    const plan = planQuery(text);
    const turn = el("article", "demo-turn");
    turn.append(el("p", "bubble you", text));
    const cards = plan.calls.map((call) => {
      const card = pendingCard(call);
      turn.append(card);
      return card;
    });
    transcript.querySelector(".quiet")?.remove();
    transcript.append(turn);
    turn.scrollIntoView({ block: "nearest" });
    const finished = [];
    for (let i = 0; i < plan.calls.length; i += 1) {
      const call = plan.calls[i];
      let result;
      try {
        result = await tools.get(call.name).execute(call.args || {});
      } catch (error) {
        result = { ok: false, reason: error && error.message ? error.message : "The tool failed." };
      }
      const step = { name: call.name, args: call.args || {}, result };
      finished.push(step);
      fillToolCard(cards[i], step);
    }
    const answer = composeAnswer(plan.kind, finished, text);
    turn.append(el("p", "bubble agent", answer));
    status.textContent = finished.length
      ? `${finished.map((step) => step.name).join(", ")} finished.`
      : "No tool was called.";
    busy = false;
    form.querySelector("button").disabled = false;
  }

  for (const item of CURATED) {
    const button = el("button", "prompt");
    button.type = "button";
    button.dataset.demo = item.id;
    button.append(el("span", "prompt-label", item.label), el("span", "prompt-tool", item.tool));
    button.addEventListener("click", () => {
      input.value = item.query;
      play(item.query);
    });
    prompts.append(button);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    play(input.value);
  });
}

if (typeof document !== "undefined") {
  const tools = await loadTools();
  bootDemo(document, tools);
}
