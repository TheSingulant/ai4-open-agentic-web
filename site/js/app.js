// The page's own logic. The buttons on the page and the assistant's tools call the same
// methods on App.page, so there is one set of rules.

import { checkName, normalizeName, LIMITS, CHAIN, REGISTRY, DEFAULT_RPC_URLS, DEFAULT_FILE_ORIGINS } from "./ai4-names.js";

const MAX_RECENT = 8;

const FACTS = {
  site: "The Singulant: .ai4 names for AI agents",
  what_a_name_is: "An .ai4 name is a public name for an AI agent, held as a token on Polygon. Its holder can publish a control record: which agent key may carry the name, under which referee key, and until when.",
  what_a_check_does: "A check reads the name's public record on Polygon, fetches the two small files it points to, compares their SHA-256 fingerprints with the record, reads the statement and checks its dates. Every step is shown.",
  what_a_check_contacts: `A public Polygon endpoint (${DEFAULT_RPC_URLS.map((u) => new URL(u).host).join(" or ")}) and ${DEFAULT_FILE_ORIGINS.map((u) => new URL(u).host).join(", ")}. Only the name is sent. No account, wallet or key is used.`,
  what_a_valid_record_shows: LIMITS,
  chain: CHAIN,
  registry: REGISTRY,
  example_names: ["architect.ai4", "example-agent.ai4"],
  get_a_name: "Names are registered through https://www.thesingulant.ai/. This page does not sell or register names.",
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
      return { ok: false, field: "name", reason: "That is not an .ai4 name. A name is one label and .ai4, such as example-agent.ai4." };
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
      note.textContent = "You are asked once per visit.";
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
    if (answer.ok === false) this.message(answer.reason);
  }

  el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  message(text) {
    this.result.replaceChildren(this.el("p", text, "notice"));
  }

  draw(change) {
    if (change.busy) this.message(`Checking ${change.busy} ...`);
    if (change.report) this.drawReport(change.report);
    this.drawRecent();
  }

  drawReport(report) {
    const card = this.el("article", undefined, `report verdict-${report.verdict}`);
    card.append(this.el("p", VERDICT_WORDS[report.verdict], "verdict"), this.el("h3", report.name || "(no name)"), this.el("p", report.summary, "summary"));
    const steps = this.el("ol", undefined, "steps");
    for (const step of report.steps) {
      const item = this.el("li", undefined, `step ${step.status}`);
      item.append(this.el("strong", `${step.status === "pass" ? "Passed" : "Failed"}: ${step.title}`), this.el("span", step.detail));
      steps.append(item);
    }
    card.append(steps);
    if (report.verdict === "valid") {
      card.append(this.el("h4", "What this shows, and what it does not"));
      const limits = this.el("ul", undefined, "limits");
      for (const line of LIMITS) limits.append(this.el("li", line));
      card.append(limits);
    }
    if (report.contacted.length) card.append(this.el("p", `Contacted: ${report.contacted.join(", ")}. Checked at ${report.checkedAt}.`, "contacted"));
    this.result.replaceChildren(card);
  }

  drawRecent() {
    const state = this.page.getState();
    const list = this.el("ul");
    for (const item of state.recent_checks) {
      const row = this.el("li");
      row.append(this.el("strong", item.name), this.el("span", ` ${VERDICT_WORDS[item.verdict]}`));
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
