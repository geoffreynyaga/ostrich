/*
 * Sadraey's Figure 12.12 — the control surface angle of attack effectiveness
 * parameter, τ, against the control-surface-to-lifting-surface chord ratio.
 *
 * The book is explicit that one curve serves all three surfaces: "Figure 12.12
 * is a general representative of the control surface effectiveness, it may be
 * applied to the aileron (τa), elevator (τe), and rudder (τr)." So the aileron,
 * elevator and rudder sheets all read off this same guide.
 *
 * The workbook reads the figure by eye and types the answer in. This reads it
 * for you and shows where you are on the curve, but it never writes the input
 * on its own — applying a value is a click, because a chart read is a judgement
 * and the sheet should record that you made it.
 */
import { SheetChart } from "../../components/chart/SheetChart";
import { QUIET_BUTTON } from "../../components/sheet/quietButton";
import {
  chordRatioForTau,
  CONTROL_EFFECTIVENESS_CURVE,
  tauAtChordRatio,
} from "../../domain/controlEffectiveness";

const FIRST = CONTROL_EFFECTIVENESS_CURVE[0];
const LAST =
  CONTROL_EFFECTIVENESS_CURVE[CONTROL_EFFECTIVENESS_CURVE.length - 1];

const nf = (value: number, digits = 3) =>
  Number.isFinite(value) ? value.toFixed(digits) : "—";

function Reading({
  label,
  value,
  note,
  apply,
}: {
  label: string;
  value: string;
  note: string;
  apply?: { label: string; run: () => void };
}) {
  return (
    <section>
      <h3 className="m-0 text-copy font-semibold text-ink">{label}</h3>
      <p className="m-0 mt-1 text-stat font-semibold text-ink">{value}</p>
      <p className="m-0 mt-1">{note}</p>
      {apply ? (
        <button
          className={`${QUIET_BUTTON} mt-3`}
          onClick={apply.run}
          type="button"
        >
          {apply.label}
        </button>
      ) : null}
    </section>
  );
}

export function ControlEffectivenessGuide({
  chordRatio,
  tau,
  requiredTau,
  onApplyTau,
  onApplyChordRatio,
}: {
  /** The chord ratio this sheet currently has typed in. */
  chordRatio: number;
  /** The τ this sheet is working with, whether typed or worked out. */
  tau: number;
  /** Set where the sheet solves for the τ its sizing needs. */
  requiredTau?: number;
  onApplyTau?: (tau: number) => void;
  onApplyChordRatio?: (ratio: number) => void;
}) {
  const readOff = tauAtChordRatio(chordRatio);
  const wanted = requiredTau ?? tau;
  const ratioForWanted = chordRatioForTau(wanted);
  const using = requiredTau === undefined ? "This sheet uses" : "The sizing needs";
  const known = requiredTau === undefined ? "Entered" : "Needed";

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-lg bg-studio-canvas p-3">
        <SheetChart
          label="Effectiveness of a control surface against its share of the chord, with this design marked"
          x="Control surface chord over total chord"
          y="Effectiveness, τ"
          height={280}
          lines={[
            {
              name: "Chart",
              x: CONTROL_EFFECTIVENESS_CURVE.map(([ratio]) => ratio),
              y: CONTROL_EFFECTIVENESS_CURVE.map(([, value]) => value),
              main: true,
            },
            {
              name: known,
              x: [FIRST[0], LAST[0]],
              y: [tau, tau],
              marker: true,
            },
          ]}
          points={
            readOff === null
              ? []
              : [{ name: "This design", x: chordRatio, y: readOff, main: true }]
          }
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Reading
          label="Effectiveness at this chord"
          value={readOff === null ? "Not on the chart" : nf(readOff)}
          note={
            readOff === null
              ? `The chart runs from ${FIRST[0]} to ${LAST[0]} of the chord. This design is at ${nf(chordRatio, 2)}.`
              : `Read at ${nf(chordRatio, 2)} of the chord. ${using} ${nf(tau)}.`
          }
          apply={
            readOff === null || !onApplyTau
              ? undefined
              : {
                  label: `Use ${nf(readOff)}`,
                  run: () => onApplyTau(Number(readOff.toFixed(3))),
                }
          }
        />
        <Reading
          label="Chord for this effectiveness"
          value={
            ratioForWanted === null
              ? "Not on the chart"
              : nf(ratioForWanted, 2)
          }
          note={
            ratioForWanted === null
              ? `The chart covers ${FIRST[1]} to ${LAST[1]}. ${using} ${nf(wanted)}.`
              : `The chord that gives ${nf(wanted)}. The two should agree, because both come from one curve.`
          }
          apply={
            ratioForWanted === null || !onApplyChordRatio
              ? undefined
              : {
                  label: `Use ${nf(ratioForWanted, 2)}`,
                  run: () => onApplyChordRatio(Number(ratioForWanted.toFixed(2))),
                }
          }
        />
      </div>

      <p className="m-0 text-small text-ink-muted">
        Sadraey, <i>Aircraft Design: A Systems Engineering Approach</i>, figure
        12.12. The same curve serves the aileron, the elevator and the rudder.
      </p>
    </div>
  );
}
