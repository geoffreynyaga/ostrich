import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

const BASE =
  "inline-flex min-h-[34px] items-center justify-center rounded-md px-3.5 py-1.5 text-copy font-medium no-underline transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:bg-studio-fill disabled:text-ink-muted";
const PRIMARY = `${BASE} bg-ink text-white hover:bg-ink-body active:bg-ink`;
const GO = `${BASE} bg-attention text-ink hover:bg-attention-hover active:bg-attention`;
const PLAIN = `${BASE} bg-studio-fill text-ink hover:bg-studio-rule active:bg-studio-fill`;

export const SELECT =
  "min-h-[34px] max-w-full rounded-md bg-studio-fill px-2.5 py-1.5 text-ink hover:bg-studio-rule focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink disabled:text-ink-muted";

/**
 * A number on a dashed line, washed yellow while it waits and red when wrong.
 * `data-slides` hides the line where a slider already shows it can change.
 */
export const VALUE_INPUT =
  "min-h-[32px] w-[84px] rounded-t border-b border-dashed border-ink-muted bg-transparent py-1 text-right text-copy font-semibold text-ink outline-none data-[slides=true]:[&:not(:hover)]:border-transparent placeholder:font-normal placeholder:text-ink-muted read-only:border-transparent focus-visible:border-solid focus-visible:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink data-[waiting=true]:border-attention-line data-[waiting=true]:bg-attention-wash data-[waiting=true]:px-2 aria-[invalid=true]:border-accent aria-[invalid=true]:bg-accent-wash aria-[invalid=true]:px-2";

export function Button({
  primary = false,
  go = false,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  /** The one pending action. At most one on a screen. */
  go?: boolean;
}) {
  const plainOrInk = primary ? PRIMARY : PLAIN;
  return (
    <button
      type="button"
      className={`${go ? GO : plainOrInk} ${className}`}
      {...rest}
    />
  );
}

export function ButtonLink({
  to,
  primary = false,
  children,
}: {
  to: string;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <Link className={primary ? PRIMARY : PLAIN} to={to}>
      {children}
    </Link>
  );
}

const ALERT =
  "grid grid-cols-[18px_minmax(0,1fr)] gap-x-2.5 bg-studio-panel px-5 py-4 text-copy text-ink-body [&:not(aside>*)]:rounded-lg";

/** A yellow triangle for something to settle, a red disc for a problem. */
function Mark({ problem }: { problem: boolean }) {
  return (
    <svg
      viewBox="0 0 18 18"
      aria-hidden="true"
      className="mt-px h-[18px] w-[18px]"
    >
      {problem ? (
        <circle cx="9" cy="9" r="8" className="fill-accent-dark" />
      ) : (
        <path
          d="M9 1.8 17 16H1Z"
          strokeWidth="1.6"
          strokeLinejoin="round"
          className="fill-attention stroke-attention"
        />
      )}
      <path
        d={problem ? "M9 4.8v4.9M9 12.6v.1" : "M9 6.4v4.3M9 13.2v.1"}
        strokeWidth="2"
        strokeLinecap="round"
        className={problem ? "stroke-white" : "stroke-ink"}
      />
    </svg>
  );
}

/** Something waiting on the person, at the top of the panel, with its action. */
export function Todo({
  title,
  children,
  action,
  onAction,
  disabled = false,
}: {
  title?: ReactNode;
  children?: ReactNode;
  action?: string;
  onAction?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={ALERT}>
      <Mark problem={false} />
      <div>
        {title ? <AlertTitle>{title}</AlertTitle> : null}
        {children}
        {action ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onAction}
            className={`${PRIMARY} mt-3`}
          >
            {action}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** What is wrong, in a few words. */
function AlertTitle({ children }: { children: ReactNode }) {
  return (
    <span className="mb-1 flex items-center gap-2 font-semibold text-ink">
      {children}
    </span>
  );
}

/** A limit passed or a failure, with what to do about it. */
export function Notice({
  title,
  children,
  actions,
}: {
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div role="alert" className={ALERT}>
      <Mark problem />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="max-w-[80ch]">
          {title ? <AlertTitle>{title}</AlertTitle> : null}
          {children}
        </div>
        {actions ? <span className="flex gap-2">{actions}</span> : null}
      </div>
    </div>
  );
}
