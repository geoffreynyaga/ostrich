import { useState, type ReactNode } from "react";

import { Hint, type HintSpec } from "./Hint";
import { QUIET_BUTTON } from "./quietButton";

export interface RowSpec extends HintSpec {
  unit?: string;
  /** Most decimals shown. The stored value keeps all of them. */
  digits?: number;
  /** The only values offered, when a rule fixes them. */
  options?: readonly { value: string; label: string }[];
}

/** A stored number as its entry shows it. */
export const shownNumber = (value: number, digits?: number) =>
  String(digits === undefined ? value : Number(value.toFixed(digits)));

const INPUT =
  "min-h-[32px] w-[92px] shrink-0 border-b border-dashed border-ink-muted bg-transparent py-1 text-right text-copy font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-muted focus-visible:border-solid focus-visible:border-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink data-[waiting=true]:border-attention-line data-[waiting=true]:bg-attention-wash data-[waiting=true]:px-2 data-[wrong=true]:border-accent data-[wrong=true]:bg-accent-wash data-[wrong=true]:px-2";

function RowLabel({
  id,
  spec,
  htmlFor,
  tag,
}: {
  id: string;
  spec: RowSpec;
  htmlFor?: string;
  tag?: ReactNode;
}) {
  const words = (
    <>
      {spec.label}
      {spec.unit ? (
        <span className="font-normal text-ink-muted"> {spec.unit}</span>
      ) : null}
    </>
  );
  return (
    <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
      <span className="min-w-0">
        {htmlFor ? <label htmlFor={htmlFor}>{words}</label> : words}
        {tag}
      </span>
      <Hint inputId={id} spec={spec} />
    </span>
  );
}

/** One value a person types, with what it still needs under it. */
export function EntryRow({
  id,
  spec,
  value,
  error = null,
  estimate = false,
  onChange,
  onBlur,
  onConfirm,
  placeholder = "Not set",
}: {
  id: string;
  spec: RowSpec;
  value: string;
  error?: string | null;
  /** The value stands in until someone confirms it. */
  estimate?: boolean;
  onChange: (raw: string) => void;
  onBlur?: (raw: string) => void;
  onConfirm?: () => void;
  placeholder?: string;
}) {
  const blank = value.trim() === "";
  const waiting = estimate || (Boolean(error) && blank);
  const { options } = spec;
  const control = {
    id,
    value,
    className: INPUT,
    "aria-describedby": error || estimate ? `${id}-status` : undefined,
    "aria-invalid": Boolean(error) || estimate,
    "data-waiting": waiting,
    "data-wrong": Boolean(error) && !waiting,
  };
  return (
    <div className="px-5 py-1.5">
      <div className="flex items-center justify-between gap-3">
        <RowLabel id={id} spec={spec} htmlFor={id} />
        {options ? (
          <select {...control} onChange={(event) => onChange(event.target.value)}>
            {options.some((option) => option.value === value) ? null : (
              <option value={value}>{value || placeholder}</option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...control}
            inputMode="decimal"
            autoComplete="off"
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur && ((event) => onBlur(event.target.value))}
          />
        )}
      </div>
      {estimate ? (
        <div className="flex items-center justify-between gap-2.5 pt-1.5 text-small text-ink-muted">
          <span id={`${id}-status`}>Estimate.</span>
          {onConfirm ? (
            <button
              type="button"
              aria-label={`Confirm ${spec.label}`}
              className={QUIET_BUTTON}
              onClick={onConfirm}
            >
              Confirm
            </button>
          ) : null}
        </div>
      ) : null}
      {error && !estimate ? (
        <p
          id={`${id}-status`}
          className={`m-0 mt-1 text-right text-small ${
            waiting ? "text-ink-muted" : "text-accent-dark"
          }`}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** An entry kept as a number. Half-typed text never reaches the design. */
export function NumberEntry({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: RowSpec;
  /** Null until someone enters it. */
  value: number | null;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const isNumber = (raw: string) =>
    raw.trim() !== "" && Number.isFinite(Number(raw));
  const text = draft ?? (value === null ? "" : shownNumber(value, spec.digits));
  return (
    <EntryRow
      id={id}
      spec={spec}
      value={text}
      error={
        isNumber(text) || (draft === null && value !== null)
          ? null
          : "Enter a number."
      }
      onChange={(raw) => {
        setDraft(raw);
        if (isNumber(raw)) onChange(Number(raw));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** A value another sheet owns, or one worked out from the entries. */
export function CarriedRow({
  id,
  spec,
  value,
  confirmed = true,
  tag,
}: {
  id: string;
  spec: RowSpec;
  value: ReactNode;
  confirmed?: boolean;
  tag?: ReactNode;
}) {
  return (
    <div className="flex min-h-[38px] items-center justify-between gap-3 px-5 py-1 shadow-carried">
      <RowLabel id={id} spec={spec} tag={tag} />
      <span
        className={`shrink-0 text-right ${
          confirmed ? "text-ink-body" : "text-small text-attention-line"
        }`}
      >
        {confirmed ? value : "Not confirmed"}
      </span>
    </div>
  );
}

export function ResetButton({
  children,
  onClick,
}: {
  children: string;
  onClick: () => void;
}) {
  return (
    <div className="px-5 pb-2 pt-4">
      <button type="button" className={`${QUIET_BUTTON} w-full`} onClick={onClick}>
        {children}
      </button>
    </div>
  );
}
