# The Singulant name desk

Name Desk (`names.thesingulant.ai`) is an open agentic website for the Open Agentic Web Challenge. A visitor, or another site's agent, asks who stands behind an AI agent's .ai4 name. The page reads the name's public record on Polygon in the visitor's browser, fetches the two small published files, compares fingerprints, checks the dates and shows every step. An agent network published as plain data does the same through the page's own functions.

The page is ready for a public launch: it does not send `noindex`. This branch is not a deployment.

## Run it

    node --test "tests/*.test.mjs"
    node SKILL_DIR/scripts/build_network.mjs site/ai4_name_desk.hocon --manifest site/agent-manifest.json --check
    node SKILL_DIR/scripts/serve_site.mjs site --port 8080

SKILL_DIR is `skills/agentify-website` in github.com/cognizant-ai-labs/agentic-web.

## Judge Demo and live model

The page opens on Interactive Judge Demo. Curated prompts, and questions that match them, call the page tools `get_site_facts`, `check_name` and `clear_recent_checks` in the browser. No API key is required, and the tool trace is the real result. Live model mode keeps the Open Agentic Web runtime: a visitor adds their own key and the same network runs through the hosted model.

## What is ours and what is not

- New for this entry: everything under `site/` except `site/runtime/`, and everything under `tests/`.
- `site/runtime/` is the browser runtime from the Open Agentic Web project, github.com/cognizant-ai-labs/agentic-web, under Apache 2.0 (see `site/runtime/LICENSE.txt`). As `site/runtime/README.md` explains, that copy is the nsdeploy browser runtime plus the edits listed there, so an agent can call this page's functions as tools. This entry keeps that behavior. It only changes punctuation in `ui.js`, `action-transport.js` and `actions.js`, so text a visitor can see has no em dash or en dash.
- `tests/fixtures/` holds copies of two public files published at thesingulant.ai.
- No code comes from any private repository. No keys or secrets are in this repository.
