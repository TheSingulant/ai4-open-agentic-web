# The Singulant name desk

Work in progress for the Open Agentic Web Challenge. Not public. Not deployed.

An open agentic website where a visitor, or another site's agent, asks who stands behind an AI
agent's .ai4 name. The page reads the name's public record on Polygon in the visitor's browser,
fetches the two small published files, compares fingerprints, checks the dates and shows every step.
An agent network published as plain data does the same through the page's own functions.

## Run it

    node --test "tests/*.test.mjs"
    node SKILL_DIR/scripts/build_network.mjs site/ai4_name_desk.hocon --manifest site/agent-manifest.json --check
    node SKILL_DIR/scripts/serve_site.mjs site --port 8080

SKILL_DIR is `skills/agentify-website` in github.com/cognizant-ai-labs/agentic-web.

## What is ours and what is not

- New for this entry: everything under `site/` except `site/runtime/`, and everything under `tests/`.
- `site/runtime/` is the browser runtime from github.com/cognizant-ai-labs/agentic-web, unmodified,
  under Apache 2.0 (see `site/runtime/LICENSE.txt`).
- `tests/fixtures/` holds copies of two public files published at thesingulant.ai.
- No code comes from any private repository. No keys or secrets are in this repository.
