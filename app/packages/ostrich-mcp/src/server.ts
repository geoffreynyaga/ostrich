#!/usr/bin/env node
/**
 * Local stdio MCP server for Ostrich non-3D agent handoff.
 *
 * Bundled as a standalone Node ESM CLI (`ostrich-mcp`) so users of the shipped
 * Ostrich web or desktop apps can connect their own MCP client via `npx`
 * without cloning the repository, installing Bun, or supplying AI API keys.
 *
 * Usage:
 *   npx -y ostrich-mcp --dir /path/to/handoff-folder
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";

import { agentGuide } from "../../../src/drones/guide/agentGuide";
import {
  compareDrafts,
  comparisonToMarkdown,
} from "../../../src/drones/handoff/compare";
import {
  buildHandoffPackage,
  buildScopedCopy,
  buildStudySchemaDocument,
} from "../../../src/drones/handoff/packageBuilder";
import {
  applyReturnedRevision,
  inspectReturnedRevision,
  readPortableStudyOrPackage,
} from "../../../src/drones/handoff/revisionImport";
import {
  buildRulesDocument,
  getEngineeringRulesProvider,
} from "../../../src/drones/handoff/rulesAdapter";
import {
  RETURN_REVISION_FORMAT,
  RETURN_REVISION_VERSION,
  type CopyScope,
  type RevisionOperation,
} from "../../../src/drones/handoff/types";
import { exportStudy } from "../../../src/drones/model/revisions";

const SERVER_INFO = {
  name: "ostrich-mcp",
  version: "0.1.0",
};

const PROTOCOL_VERSION = "2024-11-05";

function parseArgs(argv: string[]): { dir: string } {
  let dir = process.env.OSTRICH_HANDOFF_DIR || process.cwd();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dir" && argv[i + 1]) {
      dir = argv[i + 1];
      i++;
    }
  }
  return { dir: resolve(dir) };
}

const { dir: ROOT_DIR } = parseArgs(process.argv.slice(2));

/** Keeps every file read/write inside ROOT_DIR. */
function safePath(fileName: string): string {
  const full = resolve(ROOT_DIR, fileName);
  const rel = relative(ROOT_DIR, full);
  if (rel.startsWith("..") || rel.includes("/../") || rel === "..") {
    throw new Error(`Path must stay inside ${ROOT_DIR}: ${fileName}`);
  }
  return full;
}

async function loadStudyFromFile(fileName: string) {
  const full = safePath(fileName);
  const raw = await readFile(full, "utf8");
  const study = await readPortableStudyOrPackage(raw);
  return { full, study };
}

const TOOLS = [
  {
    name: "ostrich_list_studies",
    description:
      "List JSON study, handoff package, and returned revision files in the local Ostrich handoff directory.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_read_package",
    description:
      "Build a versioned Ostrich agent handoff package (study.json, schema.json, rules.json, results.json, AGENT.md) or scoped brief from a local study file.",
    inputSchema: {
      type: "object",
      properties: {
        file: {
          type: "string",
          description:
            "Relative path to a study or handoff JSON file in the handoff directory.",
        },
        scope: {
          type: "string",
          enum: ["mission", "page", "selection", "study"],
          description: "Scope to return. Defaults to study.",
        },
        step: {
          type: "string",
          description:
            "Optional page step (for example equipment, fuselage, mission).",
        },
        partId: {
          type: "string",
          description:
            "Optional selected equipment part ID (for example payload, battery, gps).",
        },
      },
      required: ["file"],
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_inspect_rules",
    description:
      "Run Ostrich's engineering rules adapter on a study file and return structured pass/warning/fail/unknown findings with parts, actual vs required gaps, severities, and sources.",
    inputSchema: {
      type: "object",
      properties: {
        file: {
          type: "string",
          description: "Relative path to a study or handoff JSON file.",
        },
      },
      required: ["file"],
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_validate_revision",
    description:
      "Dry-run structured edit operations against a study file, checking locks, unknown keys, local revalidation, and mass/CG/conflict deltas without writing files.",
    inputSchema: {
      type: "object",
      properties: {
        baseFile: {
          type: "string",
          description: "Relative path to the base study file.",
        },
        summary: {
          type: "string",
          description:
            "Plain-language summary of what the proposed revision changes.",
        },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              op: { type: "string", enum: ["set", "propose", "clear"] },
              key: { type: "string" },
              value: { type: "string" },
              reason: { type: "string" },
            },
            required: ["op", "key"],
          },
        },
        focusStep: { type: "string" },
        focusPartId: { type: "string" },
        notes: { type: "array", items: { type: "string" } },
      },
      required: ["baseFile", "summary", "operations"],
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_propose_revision",
    description:
      "Validate and write a safe returned revision (.agent-revision.json) plus an updated portable study file (.revised-study.json) preserving the original revision and leaving visual review pending.",
    inputSchema: {
      type: "object",
      properties: {
        baseFile: {
          type: "string",
          description: "Relative path to the base study file.",
        },
        outputPrefix: {
          type: "string",
          description:
            "Filename prefix (without extension) for output files in the handoff directory.",
        },
        summary: {
          type: "string",
          description: "Plain-language summary of the returned revision.",
        },
        author: {
          type: "string",
          description: "Optional agent or client name.",
        },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              op: { type: "string", enum: ["set", "propose", "clear"] },
              key: { type: "string" },
              value: { type: "string" },
              reason: { type: "string" },
            },
            required: ["op", "key"],
          },
        },
        focusStep: { type: "string" },
        focusPartId: { type: "string" },
        notes: { type: "array", items: { type: "string" } },
      },
      required: ["baseFile", "summary", "operations"],
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_compare_revisions",
    description:
      "Compare two study files locally and return recalculated mass, CG, static margin, energy, conflict, and changed-entry diffs.",
    inputSchema: {
      type: "object",
      properties: {
        baseFile: { type: "string" },
        candidateFile: { type: "string" },
      },
      required: ["baseFile", "candidateFile"],
      additionalProperties: false,
    },
  },
  {
    name: "ostrich_export_package_files",
    description:
      "Write study.json, schema.json, rules.json, results.json, and AGENT.md into a folder inside the handoff directory.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string" },
        outDir: {
          type: "string",
          description: "Relative folder name inside the handoff directory.",
        },
        step: { type: "string" },
        partId: { type: "string" },
      },
      required: ["file", "outDir"],
      additionalProperties: false,
    },
  },
];

const RESOURCES = [
  {
    uri: "ostrich://schema",
    name: "Ostrich study schema (schema.json)",
    mimeType: "application/json",
    description:
      "Versioned field definitions, units, catalogues and return revision schema.",
  },
  {
    uri: "ostrich://rules/catalog",
    name: "Ostrich rules catalog",
    mimeType: "application/json",
    description:
      "Active rule definitions exposed via the engineering rules adapter.",
  },
  {
    uri: "ostrich://guide",
    name: "Ostrich agent study guide",
    mimeType: "text/markdown",
    description:
      "Complete guide to Ostrich drone study files generated from the app models.",
  },
];

async function handleToolCall(
  name: string,
  args: Record<string, unknown>
): Promise<{ content: { type: "text"; text: string }[]; isError?: boolean }> {
  try {
    if (name === "ostrich_list_studies") {
      const entries = await readdir(ROOT_DIR, { withFileTypes: true });
      const files = entries
        .filter((e) => e.isFile() && e.name.endsWith(".json"))
        .map((e) => e.name)
        .sort();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ directory: ROOT_DIR, files }, null, 2),
          },
        ],
      };
    }

    if (name === "ostrich_read_package") {
      const file = String(args.file ?? "");
      const scope = (args.scope as CopyScope | undefined) ?? "study";
      const { study } = await loadStudyFromFile(file);
      const context = {
        ...(typeof args.step === "string" ? { step: args.step } : {}),
        ...(typeof args.partId === "string" ? { partId: args.partId } : {}),
      };
      if (scope === "study") {
        const pkg = buildHandoffPackage(study, { scope, context });
        return {
          content: [{ type: "text", text: JSON.stringify(pkg, null, 2) }],
        };
      }
      const scoped = buildScopedCopy(scope, study, { context });
      return {
        content: [{ type: "text", text: JSON.stringify(scoped, null, 2) }],
      };
    }

    if (name === "ostrich_inspect_rules") {
      const { study } = await loadStudyFromFile(String(args.file ?? ""));
      const rules = buildRulesDocument({ draft: study.draft });
      return {
        content: [{ type: "text", text: JSON.stringify(rules, null, 2) }],
      };
    }

    if (
      name === "ostrich_validate_revision" ||
      name === "ostrich_propose_revision"
    ) {
      const baseFile = String(args.baseFile ?? "");
      const { study } = await loadStudyFromFile(baseFile);
      const payload = {
        format: RETURN_REVISION_FORMAT,
        version: RETURN_REVISION_VERSION,
        studyId: study.id,
        baseRevisionId: study.draft.parent,
        summary: String(args.summary ?? "Proposed agent revision"),
        author: typeof args.author === "string" ? args.author : "mcp-agent",
        focusStep:
          typeof args.focusStep === "string" ? args.focusStep : "equipment",
        ...(typeof args.focusPartId === "string"
          ? { focusPartId: args.focusPartId }
          : {}),
        // Screen inspection is unavailable over headless stdio MCP, so always leave pending.
        visualReview: "pending" as const,
        notes: Array.isArray(args.notes) ? args.notes.map(String) : [],
        operations: (args.operations as RevisionOperation[]) ?? [],
      };

      const inspection = await inspectReturnedRevision(
        JSON.stringify(payload),
        study
      );

      if (name === "ostrich_validate_revision") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  valid: true,
                  warnings: inspection.preview.warnings,
                  blockedLockedKeys: inspection.preview.blockedLockedKeys,
                  unknownKeys: inspection.preview.unknownKeys,
                  invalidOptionKeys: inspection.preview.invalidOptionKeys,
                  comparison: inspection.comparison,
                  comparisonMarkdown: comparisonToMarkdown(
                    inspection.comparison
                  ),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const applied = await applyReturnedRevision(study, inspection.preview, {
        source: "agent-mcp",
      });
      const prefix =
        typeof args.outputPrefix === "string" && args.outputPrefix.trim()
          ? args.outputPrefix.trim()
          : `${basename(baseFile, ".json")}-revised`;

      const revisionFileName = `${prefix}.agent-revision.json`;
      const studyFileName = `${prefix}.revised-study.json`;

      await writeFile(
        safePath(revisionFileName),
        `${JSON.stringify(payload, null, 2)}\n`,
        "utf8"
      );
      await writeFile(
        safePath(studyFileName),
        `${JSON.stringify(exportStudy(applied.nextStudy), null, 2)}\n`,
        "utf8"
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                written: {
                  revisionFile: revisionFileName,
                  portableStudyFile: studyFileName,
                },
                originalRevisionId: applied.originalRevisionId,
                importedRevisionId: applied.importedRevisionId,
                visualReview: "pending",
                warnings: inspection.preview.warnings,
                comparison: inspection.comparison,
                nextStep:
                  "Import the .agent-revision.json file in Ostrich under Agent -> Import revision (or import .revised-study.json from /drones), then visually inspect Equipment and Fuselage.",
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === "ostrich_compare_revisions") {
      const { study: base } = await loadStudyFromFile(
        String(args.baseFile ?? "")
      );
      const { study: candidate } = await loadStudyFromFile(
        String(args.candidateFile ?? "")
      );
      const report = compareDrafts(base.draft, candidate.draft, {
        baseLabel: base.name,
        candidateLabel: candidate.name,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { report, markdown: comparisonToMarkdown(report) },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === "ostrich_export_package_files") {
      const { study } = await loadStudyFromFile(String(args.file ?? ""));
      const outDir = safePath(String(args.outDir ?? "package"));
      await mkdir(outDir, { recursive: true });
      const pkg = buildHandoffPackage(study, {
        context: {
          ...(typeof args.step === "string" ? { step: args.step } : {}),
          ...(typeof args.partId === "string" ? { partId: args.partId } : {}),
        },
      });
      await writeFile(
        join(outDir, "study.json"),
        `${JSON.stringify(pkg.files["study.json"], null, 2)}\n`,
        "utf8"
      );
      await writeFile(
        join(outDir, "schema.json"),
        `${JSON.stringify(pkg.files["schema.json"], null, 2)}\n`,
        "utf8"
      );
      await writeFile(
        join(outDir, "rules.json"),
        `${JSON.stringify(pkg.files["rules.json"], null, 2)}\n`,
        "utf8"
      );
      await writeFile(
        join(outDir, "results.json"),
        `${JSON.stringify(pkg.files["results.json"], null, 2)}\n`,
        "utf8"
      );
      await writeFile(join(outDir, "AGENT.md"), pkg.files["AGENT.md"], "utf8");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                exportedTo: outDir,
                files: [
                  "study.json",
                  "schema.json",
                  "rules.json",
                  "results.json",
                  "AGENT.md",
                ],
                overallStatus: pkg.files["results.json"].overallStatus,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    return {
      isError: true,
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
    };
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

function sendResponse(
  message: Record<string, unknown>,
  useContentLength: boolean
) {
  const json = JSON.stringify(message);
  if (useContentLength) {
    const bytes = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleRequest(
  req: JsonRpcRequest,
  useContentLength: boolean
): Promise<void> {
  if (req.method === "notifications/initialized") return;

  const reply = (result: unknown) => {
    if (req.id === undefined) return;
    sendResponse({ jsonrpc: "2.0", id: req.id, result }, useContentLength);
  };
  const fail = (code: number, message: string) => {
    if (req.id === undefined) return;
    sendResponse(
      { jsonrpc: "2.0", id: req.id, error: { code, message } },
      useContentLength
    );
  };

  if (req.method === "initialize") {
    reply({
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {
        tools: {},
        resources: {},
      },
      serverInfo: SERVER_INFO,
    });
    return;
  }

  if (req.method === "ping") {
    reply({});
    return;
  }

  if (req.method === "tools/list") {
    reply({ tools: TOOLS });
    return;
  }

  if (req.method === "tools/call") {
    const params = req.params ?? {};
    const toolName = String(params.name ?? "");
    const toolArgs =
      (params.arguments as Record<string, unknown> | undefined) ?? {};
    reply(await handleToolCall(toolName, toolArgs));
    return;
  }

  if (req.method === "resources/list") {
    reply({ resources: RESOURCES });
    return;
  }

  if (req.method === "resources/read") {
    const uri = String(req.params?.uri ?? "");
    if (uri === "ostrich://schema") {
      reply({
        contents: [
          {
            uri,
            mimeType: "application/json",
            text: JSON.stringify(buildStudySchemaDocument(), null, 2),
          },
        ],
      });
      return;
    }
    if (uri === "ostrich://rules/catalog") {
      const provider = getEngineeringRulesProvider();
      reply({
        contents: [
          {
            uri,
            mimeType: "application/json",
            text: JSON.stringify(
              {
                provider: { id: provider.id, version: provider.version },
                definitions: provider.describeRules(),
              },
              null,
              2
            ),
          },
        ],
      });
      return;
    }
    if (uri === "ostrich://guide") {
      reply({
        contents: [
          {
            uri,
            mimeType: "text/markdown",
            text: agentGuide(),
          },
        ],
      });
      return;
    }
    fail(-32602, `Unknown resource URI: ${uri}`);
    return;
  }

  fail(-32601, `Method not found: ${req.method}`);
}

let buffer = Buffer.alloc(0);

async function drainBuffer() {
  while (buffer.length > 0) {
    // Support Content-Length framing if present.
    const textStart = buffer.subarray(0, 32).toString("utf8");
    if (textStart.startsWith("Content-Length:")) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const header = buffer.subarray(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) return;
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (buffer.length < bodyStart + length) return;
      const body = buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
      buffer = buffer.subarray(bodyStart + length);
      try {
        const req = JSON.parse(body) as JsonRpcRequest;
        await handleRequest(req, true);
      } catch {
        // Ignore malformed framed messages.
      }
      continue;
    }

    // Standard MCP stdio newline-delimited JSON-RPC.
    const newline = buffer.indexOf("\n");
    if (newline === -1) return;
    const line = buffer.subarray(0, newline).toString("utf8").trim();
    buffer = buffer.subarray(newline + 1);
    if (!line) continue;
    try {
      const req = JSON.parse(line) as JsonRpcRequest;
      await handleRequest(req, false);
    } catch {
      sendResponse(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        },
        false
      );
    }
  }
}

let queue = Promise.resolve();
process.stdin.on("data", (chunk: Buffer) => {
  buffer = Buffer.concat([buffer, chunk]);
  queue = queue.then(() => drainBuffer());
});
