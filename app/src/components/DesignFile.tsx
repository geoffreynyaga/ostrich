import { useMemo, useState } from "react";
import { NavLink } from "react-router-dom";

import { downloadJson } from "./download";

const ACTION =
  "rounded-sm font-medium text-ink no-underline hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const BUTTON =
  "studio-panel min-h-[44px] px-4 font-medium text-ink hover:bg-studio-fill focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink";

interface DesignFileProps {
  /** The open design's name, used for the file. */
  name: string;
  /** Builds the file when it is asked for, so it holds the latest entries. */
  build: () => unknown;
}

/** The open design's file, at the foot of a workspace's navigation. */
export function DesignFileLinks({
  name,
  build,
  to,
  onOpen,
}: DesignFileProps & {
  /** Where the whole file is shown. */
  to: string;
  onOpen: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-small">
      <NavLink
        to={to}
        onClick={onOpen}
        className={`${ACTION} aria-[current=page]:underline`}
      >
        View JSON
      </NavLink>
      <button
        type="button"
        className={ACTION}
        onClick={() => downloadJson(`${name}.json`, build())}
      >
        Download JSON
      </button>
    </div>
  );
}

const isGroup = (value: unknown): value is object =>
  value !== null && typeof value === "object";

function JsonNode({ name, value }: { name?: string; value: unknown }) {
  const label = name === undefined ? null : `${JSON.stringify(name)}: `;
  const list = Array.isArray(value);
  const rows = isGroup(value) ? Object.entries(value) : [];
  if (!rows.length || (list && !value.some(isGroup)))
    return (
      <div className="[overflow-wrap:anywhere]">
        <span className="text-ink-muted">{label}</span>
        {list
          ? `[${value.map((item) => JSON.stringify(item)).join(", ")}]`
          : JSON.stringify(value)}
      </div>
    );

  return (
    <details open>
      <summary className="cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
        <span className="text-ink-muted">{label}</span>
        {list ? `[${rows.length}]` : `{${rows.length}}`}
      </summary>
      <div className="ml-1 border-l border-studio-rule pl-4">
        {rows.map(([key, child]) => (
          <JsonNode key={key} name={list ? undefined : key} value={child} />
        ))}
      </div>
    </details>
  );
}

/** The whole file, with every object and list open until it is closed. */
export function DesignFileView({ name, build }: DesignFileProps) {
  const text = useMemo(() => JSON.stringify(build(), null, 2), [build]);
  const value = useMemo<unknown>(() => JSON.parse(text), [text]);
  const [copied, setCopied] = useState<{ text: string; ok: boolean }>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, ok: true });
    } catch {
      setCopied({ text, ok: false });
    }
  };
  let status = "";
  if (copied?.text === text)
    status = copied.ok
      ? "Copied"
      : "This browser blocked copying. Download the file instead.";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={BUTTON}
          onClick={() => downloadJson(`${name}.json`, value)}
        >
          Download file
        </button>
        <button type="button" className={BUTTON} onClick={copy}>
          Copy
        </button>
        <span role="status" className="text-ink-muted">
          {status}
        </span>
      </div>
      <div className="studio-panel p-5 font-[ui-monospace,monospace] text-small text-ink">
        <JsonNode value={value} />
      </div>
    </>
  );
}
