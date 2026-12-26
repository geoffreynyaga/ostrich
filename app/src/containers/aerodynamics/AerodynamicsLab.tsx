import { useAtomValue } from "jotai";
import { useContext, useState } from "react";
import { Link } from "react-router-dom";

import {
  AerodynamicsControlRail,
  AerodynamicsLabCanvas,
} from "../../components/aerodynamics/AerodynamicsLabView";
import { useAerodynamicsLab } from "../../components/aerodynamics/useAerodynamicsLab";
import type { LatticeDisplayOptions } from "../../components/aerodynamics/VortexLatticeScene";
import { Blocked } from "../../components/sheet/Blocked";
import { SheetFrame, SheetShell } from "../../components/sheet/SheetFrame";
import { activeProjectIdAtom } from "../../domain/atoms";
import { useAerodynamicsSeed } from "./useAerodynamicsSeed";

const LINK =
  "text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink";

const fmt = (value: number, digits = 2) =>
  Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
    : "—";

export default function AerodynamicsLab() {
  const { href } = useContext(SheetShell);
  const projectId = useAtomValue(activeProjectIdAtom) ?? "default";
  const [display, setDisplay] = useState<LatticeDisplayOptions>({
    camera: "3D",
    showGrid: true,
    showVortices: true,
    showWake: true,
    showComparison: true,
  });

  const { waiting, seed, noTail } = useAerodynamicsSeed();
  const lab = useAerodynamicsLab(`ga-${projectId}`, seed);
  const baseline = lab.result?.baseline ?? null;

  const title = baseline
    ? `Span efficiency ${fmt(baseline.spanEfficiency, 3)} at ${fmt(lab.controls.alphaDeg, 1)}° angle of attack`
    : "Aerodynamics";
  let sheetBody = (
    <p className="m-0 text-copy text-ink-muted">
      Calculating…
    </p>
  );
  if (waiting.length > 0) {
    sheetBody = <Blocked waiting={waiting} />;
  } else if (lab.result) {
    sheetBody = (
      <AerodynamicsLabCanvas
        result={lab.result}
        cgX={seed?.cgX}
        display={display}
        onDisplayChange={setDisplay}
        assumptions={`Attached flow at small angles, without friction, stall or the body.${
          noTail
            ? ""
            : " The tail is assumed unswept, symmetric, at zero incidence and level with the wing."
        }`}
      />
    );
  } else if (lab.error) {
    sheetBody = <Blocked waiting={[]} problems={[lab.error]} />;
  }

  return (
    <SheetFrame
      title={title}
      results={
        baseline
          ? [
              { label: "Lift coefficient", value: fmt(baseline.cl, 3) },
              {
                label: "Induced drag coefficient",
                value: fmt(baseline.cdi, 5),
              },
              {
                label: "Lift / induced drag",
                value: fmt(baseline.liftToInducedDrag, 1),
              },
              {
                label: "Neutral point",
                value: `${fmt(baseline.neutralX, 3)} m`,
              },
              {
                label: "Root bending",
                value: `${fmt(baseline.rootBendingNm / 1000, 2)} kN·m`,
              },
            ]
          : []
      }
      beforeEntries={
        seed && noTail ? (
          <p className="m-0 px-5 py-[18px] text-small text-ink-muted">
            Tail left out. Set it in{" "}
            <Link to={href?.("control/tail-arm") ?? ""} className={LINK}>
              Tail arm
            </Link>{" "}
            and{" "}
            <Link to={href?.("control/elevator") ?? ""} className={LINK}>
              Elevator
            </Link>
          </p>
        ) : undefined
      }
      entries={
        seed ? (
          <AerodynamicsControlRail
            controls={lab.controls}
            onPatch={lab.patchControls}
            onReset={lab.resetControls}
            hasOverrides={lab.hasOverrides}
            cruise={seed}
          />
        ) : undefined
      }
    >
      {sheetBody}
    </SheetFrame>
  );
}
