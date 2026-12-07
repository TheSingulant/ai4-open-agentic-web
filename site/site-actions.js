// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method the page's own buttons use. No rules live in this file.

import { App } from "./js/app.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readFactsAction());
    actions.register(SiteActions.checkNameAction());
    actions.register(SiteActions.clearRecentAction());
  }

  static readFactsAction() {
    return {
      name: "get_site_facts",
      description: "Read what this page says about .ai4 names: what a name is, what a check does and contacts, what a valid record shows and does not show, what this site cannot do, how to get a name, and the names checked in this visit. Call it before answering any question about .ai4 names or about this site, and again in each turn that needs the list of recent checks.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: SiteActions.readFacts,
    };
  }

  static readFacts() {
    return App.page.getState();
  }

  static checkNameAction() {
    return {
      name: "check_name",
      description: "Check the public control record of one .ai4 name and show the result on the page. It reads the record on Polygon, fetches the two published files, compares fingerprints and checks the dates. It only reads. Call it when the visitor asks who a name is, whether a name is valid, or to verify an agent's name. Call it once per name per turn. The first check of a visit asks the visitor on the page for permission to contact the public record; if result.ok is false, tell them result.reason. Report result.verdict and result.summary, and the steps when asked. A verdict of valid shows what the holder published and nothing more: when the verdict is valid, always add what a valid record does not show, from result.what_a_valid_record_shows.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 5, maxLength: 67, description: "The name to check, such as example-agent.ai4. One label and .ai4." },
        },
      },
      execute: SiteActions.checkName,
    };
  }

  static checkName(args) {
    return App.page.checkName(args.name);
  }

  static clearRecentAction() {
    return {
      name: "clear_recent_checks",
      description: "Empty the list of names checked in this visit, shown on the page. Call it only when the visitor asks to clear the list. Nothing else changes, and any name can be checked again.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: SiteActions.clearRecent,
    };
  }

  static clearRecent() {
    return App.page.clearRecent();
  }
}

export const registerActions = SiteActions.registerActions;
