// The page's own logic. The buttons on the page and the assistant's tools call the same
// methods on App.page, so there is one set of rules.

import { checkName, normalizeName, LIMITS, CHAIN, REGISTRY, DEFAULT_RPC_URLS, DEFAULT_FILE_ORIGINS } from "./ai4-names.js";

const MAX_RECENT = 8;
const HEX64 = /^[0-9a-f]{64}$/;

const FACTS = {
  site: "The Singulant: .ai4 names for AI agents",
  what_a_name_is: "An .ai4 name is a public name for an AI agent, held as a token on Polygon. Its holder can publish a control record: which agent key may carry the name, under which referee key, and until when.",
  what_a_check_does: "A check reads the name's public record on Polygon, fetches the two small files it points to, compares their SHA-256 fingerprints with the record, reads the statement and checks its dates. Every step is shown.",
  what_a_check_contacts: `A public Polygon endpoint (${DEFAULT_RPC_URLS.map((u) => new URL(u).host).join(" or ")}) and ${DEFAULT_FILE_ORIGINS.map((u) => new URL(u).host).join(", ")}. Only the name is sent. No account, wallet or key is used.`,
  what_a_valid_record_shows: LIMITS,
  chain: CHAIN,
  registry: REGISTRY,
  example_names: ["architect.ai4", "example-agent.ai4", "name-desk-unregistered-example.ai4"],
  get_a_name: "Names are registered through https://thesingulant.ai/. This page does not sell or register names.",
  not_supported: [
    "registering, buying, renewing or transferring a name",
    "writing or changing a record, or signing anything",
    "connecting a wallet",
    "checking names that do not end in .ai4",
    "telling you whether an agent is safe, honest or good at its job",
    "prices, tokens or anything about money",
  ],
  contact: "support@thesingulant.ai",
};

export const BADGE_WORD = { pass: "Pass", warn: "Warn", fail: "Fail" };

/** Card-level badge. A finished negative proof fails. An incomplete or empty record warns. */
export function badgeForVerdict(verdict) {
  if (verdict === "valid") return "pass";
  if (verdict === "no_record" || verdict === "could_not_check") return "warn";
  return "fail";
}

/** Step badge. A registered name with no control record warns on the chain step. */
export function badgeForStep(step, verdict) {
  if (!step || step.status === "fail") return "fail";
  if (verdict === "no_record" && step.id === "chain") return "warn";
  if (step.status === "pass") return "pass";
  return "warn";
}

export function isHex64(value) {
  return typeof value === "string" && HEX64.test(value);
}

/** Full 64-character hex strings in a sentence. Nothing here is shortened. */
export function hashesInText(text) {
  return String(text || "").match(/\b[0-9a-f]{64}\b/g) || [];
}

export function hashLabel(hash, facts = {}) {
  if (hash === facts.control_sha256) return "Manifest SHA-256";
  if (hash === facts.statement_sha256) return "Statement SHA-256";
  if (hash === facts.token_id) return "Registry id";
  if (hash === facts.agent_key_id) return "Agent key id";
  if (hash === facts.referee_key) return "Referee key";
  return "SHA-256";
}

/** The SHA-256 fingerprints a check actually compared, each the full 64 hex characters. */
export function sha256Fields(report) {
  const facts = (report && report.facts) || {};
  const rows = [];
  if (isHex64(facts.control_sha256)) rows.push(["Manifest SHA-256", facts.control_sha256]);
  if (isHex64(facts.statement_sha256)) rows.push(["Statement SHA-256", facts.statement_sha256]);
  return rows;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** UTC timestamp for the timeline. Seconds are kept. No range punctuation. */
export function formatStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso || "");
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

export class Page {
  constructor(options = {}) {
    this.check = options.check || checkName;
    this.askToContact = options.askToContact || Page.askInDialog;
    this.recent = [];
    this.version = 0;
    this.allowed = false;
    this.listeners = [];
  }

  /** Everything the page shows, as plain data. Safe to call at any time. */
  getState() {
    return {
      ...FACTS,
      lookups_allowed_this_visit: this.allowed,
      recent_checks: this.recent.map((r) => ({ name: r.name, verdict: r.verdict, summary: r.summary, checked_at: r.checkedAt })),
      version: this.version,
    };
  }

  onChange(listener) {
    this.listeners.push(listener);
  }

  /**
   * Check one name and show the result on the page.
   * Refuses, changing nothing, when the input is not an .ai4 name or the visitor has not
   * allowed lookups. A check only reads.
   */
  async checkName(input) {
    const name = normalizeName(input);
    if (!name) {
      const reason = "That is not an .ai4 name. A name is one label and .ai4, such as example-agent.ai4.";
      const report = {
        name: String(input || "").trim() || "(no name)",
        verdict: "not_a_name",
        summary: reason,
        steps: [{
          id: "name",
          title: "Read the name",
          status: "fail",
          detail: "A name here is one label and .ai4, such as example-agent.ai4.",
        }],
        facts: {},
        contacted: [],
        checkedAt: new Date().toISOString(),
      };
      this.emit({ report });
      return { ok: false, field: "name", reason, ...report };
    }
    if (!this.allowed) {
      this.allowed = (await this.askToContact(FACTS.what_a_check_contacts)) === true;
      if (!this.allowed) {
        return { ok: false, reason: "The visitor did not allow this page to contact the public record, so nothing was checked." };
      }
    }
    this.emit({ busy: name });
    const report = await this.check(name);
    this.recent = [report, ...this.recent.filter((r) => r.name !== report.name)].slice(0, MAX_RECENT);
    this.version += 1;
    this.emit({ report });
    return { ok: true, ...report, what_a_valid_record_shows: report.verdict === "valid" ? LIMITS : undefined };
  }

  /** Empty the list of recent checks on the page. */
  clearRecent() {
    this.recent = [];
    this.version += 1;
    this.emit({});
    return { ok: true, recent_checks: [], version: this.version };
  }

  emit(change) {
    for (const listener of this.listeners) listener(change, this);
  }

  /** The page's own one-time question before the first lookup of a visit. */
  static askInDialog(contacts) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "lookup-consent";
      const heading = document.createElement("h2");
      heading.textContent = "Allow this page to look names up?";
      const body = document.createElement("p");
      body.textContent = `To check a name, your browser contacts: ${contacts}`;
      const note = document.createElement("p");
      note.textContent = "You are asked once per visit. The check only reads public data.";
      const allow = document.createElement("button");
      allow.textContent = "Allow lookups";
      allow.addEventListener("click", () => dialog.close("allow"));
      const decline = document.createElement("button");
      decline.className = "quiet";
      decline.textContent = "Don't look up";
      decline.addEventListener("click", () => dialog.close("decline"));
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve(dialog.returnValue === "allow");
      });
      dialog.append(heading, body, note, allow, decline);
      document.body.append(dialog);
      dialog.showModal();
    });
  }
}

const VERDICT_WORDS = {
  valid: "Valid control record",
  not_valid: "Not valid",
  no_record: "No control record",
  not_registered: "Not registered",
  not_a_name: "Not an .ai4 name",
  could_not_check: "Could not check",
};

/** Draws the page. All text from the chain or from fetched files goes in as text, never as HTML. */
class View {
  constructor(page, root) {
    this.page = page;
    this.form = root.querySelector("#check-form");
    this.input = root.querySelector("#name-input");
    this.result = root.querySelector("#result");
    this.recent = root.querySelector("#recent");
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.run(this.input.value);
    });
    for (const chip of root.querySelectorAll("[data-name]")) {
      chip.addEventListener("click", () => {
        this.input.value = chip.dataset.name;
        this.run(chip.dataset.name);
      });
    }
    root.querySelector("#clear-recent").addEventListener("click", () => page.clearRecent());
    page.onChange((change) => this.draw(change));
  }

  async run(value) {
    const answer = await this.page.checkName(value);
    if (answer.ok === false && !answer.steps) this.message(answer.reason);
  }

  el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  message(text, className) {
    this.result.replaceChildren(this.el("p", text, className || "notice"));
  }

  draw(change) {
    if (change.busy) this.message(`Checking ${change.busy} ...`, "notice busy");
    if (change.report) this.drawReport(change.report);
    this.drawRecent();
  }

  fingerprint(label, value) {
    const row = this.el("div", undefined, "fp");
    row.append(this.el("span", label, "fp-label"), this.el("code", value, "fp-value"));
    return row;
  }

  drawReport(report) {
    const badge = badgeForVerdict(report.verdict);
    const card = this.el("article", undefined, `timeline verdict-${report.verdict}`);
    card.setAttribute("aria-label", `${BADGE_WORD[badge]}: ${report.name || "(no name)"}`);

    const head = this.el("header", undefined, "timeline-head");
    head.append(this.el("p", BADGE_WORD[badge], `badge badge-${badge}`));
    const titles = this.el("div", undefined, "timeline-titles");
    titles.append(this.el("p", VERDICT_WORDS[report.verdict] || report.verdict, "verdict"), this.el("h3", report.name || "(no name)"));
    head.append(titles);
    const stamp = this.el("div", undefined, "timeline-stamp");
    const time = this.el("time", formatStamp(report.checkedAt));
    time.dateTime = report.checkedAt || "";
    stamp.append(this.el("span", "Checked", "fp-label"), time, this.el("code", report.checkedAt || "", "iso"));
    head.append(stamp);
    card.append(head, this.el("p", report.summary, "summary"));

    const steps = this.el("ol", undefined, "timeline-steps");
    report.steps.forEach((step, index) => {
      const stepBadge = badgeForStep(step, report.verdict);
      const item = this.el("li", undefined, `tl-step tl-${stepBadge}`);
      const marker = this.el("div", String(index + 1), "tl-marker");
      marker.setAttribute("aria-hidden", "true");
      const body = this.el("div", undefined, "tl-body");
      const row = this.el("div", undefined, "tl-title-row");
      row.append(this.el("span", BADGE_WORD[stepBadge], `badge badge-${stepBadge}`), this.el("strong", step.title));
      const stepTime = this.el("time", formatStamp(report.checkedAt));
      stepTime.dateTime = report.checkedAt || "";
      row.append(stepTime);
      body.append(row, this.el("p", step.detail, "tl-detail"));
      const seen = new Set();
      for (const hash of hashesInText(step.detail)) {
        if (seen.has(hash)) continue;
        seen.add(hash);
        body.append(this.fingerprint(hashLabel(hash, report.facts), hash));
      }
      item.append(marker, body);
      steps.append(item);
    });
    card.append(steps);

    const fingerprints = sha256Fields(report);
    if (fingerprints.length) {
      const block = this.el("section", undefined, "fingerprints");
      block.append(this.el("h4", "SHA-256 fingerprints"));
      const note = this.el("p", "Each fingerprint is the full 64 hexadecimal characters. Nothing is shortened.", "fp-note");
      block.append(note);
      for (const [label, value] of fingerprints) block.append(this.fingerprint(label, value));
      card.append(block);
    }

    if (report.verdict === "valid") {
      card.append(this.el("h4", "What this shows, and what it does not"));
      const limits = this.el("ul", undefined, "limits");
      for (const line of LIMITS) limits.append(this.el("li", line));
      card.append(limits);
    }
    if (report.contacted && report.contacted.length) {
      card.append(this.el("p", `Contacted: ${report.contacted.join(", ")}.`, "contacted"));
    }

    const raw = this.el("details", undefined, "raw");
    raw.append(this.el("summary", "Raw check data"));
    raw.append(this.el("pre", JSON.stringify(report, null, 2)));
    card.append(raw);
    this.result.replaceChildren(card);
  }

  drawRecent() {
    const state = this.page.getState();
    const list = this.el("ul");
    for (const item of state.recent_checks) {
      const row = this.el("li");
      const badge = badgeForVerdict(item.verdict);
      row.append(
        this.el("span", BADGE_WORD[badge], `badge badge-${badge}`),
        this.el("strong", item.name),
        this.el("span", VERDICT_WORDS[item.verdict] || "", "recent-verdict"),
      );
      list.append(row);
    }
    this.recent.replaceChildren(state.recent_checks.length ? list : this.el("p", "No checks yet in this visit.", "quiet"));
  }
}

export class App {
  static page = new Page();
}

if (typeof document !== "undefined") {
  const view = new View(App.page, document);
  view.drawRecent();
}
