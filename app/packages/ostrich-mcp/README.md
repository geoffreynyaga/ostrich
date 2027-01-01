# ostrich-mcp

Standalone local stdio Model Context Protocol (MCP) server for Ostrich drone study handoff, validation, and revision comparison.

The published package bundles Ostrich's study schema generator, engineering rules adapter, flight evaluator, and revision validator into a single Node.js ESM file (`dist/ostrich-mcp.mjs`) with zero runtime dependencies. End users run it with Node 20 or newer via `npx` using their own external MCP client account, with no repository checkout, no Bun requirement, no embedded AI, and no API or subscription keys.

## Run via npx

Export a study or handoff package from Ostrich into a local folder (for example `~/ostrich-handoff`), then configure your MCP client:

```sh
npx -y ostrich-mcp --dir ~/ostrich-handoff
```

You can also set the folder with `OSTRICH_HANDOFF_DIR`.

### Client configuration example

```json
{
  "mcpServers": {
    "ostrich": {
      "command": "npx",
      "args": ["-y", "ostrich-mcp", "--dir", "/path/to/ostrich-handoff"]
    }
  }
}
```

## Build and test locally from a source checkout

From `app/packages/ostrich-mcp/`:

```sh
bun run build
node dist/ostrich-mcp.mjs --dir /path/to/ostrich-handoff
```

To inspect the npm tarball contents before publishing:

```sh
npm pack --dry-run
```

## Available tools

- `ostrich_list_studies` — list `.json` files in the handoff directory.
- `ostrich_read_package` — build the versioned 5-file package (`study.json`, `schema.json`, `rules.json`, `results.json`, `AGENT.md`) or a scoped brief (`mission`, `page`, `selection`, `study`).
- `ostrich_inspect_rules` — run the engineering rules adapter and return structured findings with parts, actual vs required gaps, severities, sources, and explicit `unknown` checks.
- `ostrich_validate_revision` — dry-run structured operations (`set`, `propose`, `clear`) with lock enforcement, unknown-key detection, and recalculated mass/CG/conflict deltas.
- `ostrich_propose_revision` — write both a returned `*.agent-revision.json` and a valid portable `*.revised-study.json` (preserving the original revision with real SHA-256 digests and marking `visualReview: "pending"`).
- `ostrich_compare_revisions` — compare two study files locally and return structured JSON and Markdown diffs.
- `ostrich_export_package_files` — write the 5 separate handoff package files into a folder inside the handoff directory.

## Available resources

- `ostrich://schema` — live `schema.json` contract.
- `ostrich://rules/catalog` — active rule definitions from the rules adapter.
- `ostrich://guide` — full agent study guide generated from the app definitions.
