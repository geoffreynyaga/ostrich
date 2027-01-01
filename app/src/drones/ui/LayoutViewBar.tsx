import { useAtom, useAtomValue } from "jotai";
import { useRef } from "react";

import type { Geometry } from "../model/designFields";
import { toText } from "../model/fields";
import {
  cutMmAtom,
  layoutShownAtom,
  layoutSkinAtom,
  layoutViewAtom,
  shellPctAtom,
  useCameraMemory,
} from "../state/layoutView";
import { useStudy } from "../state/StudyProvider";
import type { SceneCamera, SceneView, Skin } from "./AircraftScene";
import { Button } from "./controls";
import { DetailedModels } from "./DetailedModels";
import { downloadFile } from "./download";
import { Slider } from "./Slider";
import { ViewBar, ViewChoice, ViewToggles } from "./ViewBar";

const VIEWS = (
  ["3D", "Top", "Side", "Front", "Section", "Detail"] as const
).map((id: SceneView) => ({ id, label: id }));

const SKINS: { id: Skin; label: string }[] = [
  { id: "glass", label: "Clear" },
  { id: "open", label: "Cut open" },
  { id: "none", label: "No shell" },
];

/** What the pages that draw the whole assembly have in common. */
export function useLayoutView() {
  const view = useAtomValue(layoutViewAtom);
  const { labels, ...shown } = useAtomValue(layoutShownAtom);
  const skin = useAtomValue(layoutSkinAtom);
  const shellPct = useAtomValue(shellPctAtom);
  const cutMm = useAtomValue(cutMmAtom);
  const memory = useCameraMemory();
  const camera = useRef<SceneCamera>(null);
  return {
    camera,
    labels,
    /** Null in the views that cut nothing. */
    cutM: view.name === "Section" ? cutMm / 1000 : null,
    scene: {
      ref: camera,
      view,
      ...shown,
      skin,
      shellStrength: shellPct / 50,
      cutM: cutMm / 1000,
      memory,
    },
  };
}

/** View, shell, section and name controls, shared so that every page agrees. */
export function LayoutViewBar({
  layout,
  geometry,
  lifted,
}: {
  layout: ReturnType<typeof useLayoutView>;
  geometry: Geometry;
  lifted: boolean;
}) {
  const { study } = useStudy();
  const [view, setView] = useAtom(layoutViewAtom);
  const [shown, setShown] = useAtom(layoutShownAtom);
  const [skin, setSkin] = useAtom(layoutSkinAtom);
  const [shellPct, setShellPct] = useAtom(shellPctAtom);
  const [cutMm, setCutMm] = useAtom(cutMmAtom);
  const section = view.name === "Section";
  const reachMm = Math.floor((geometry.spanM ?? 0) * 500);
  const cutTo = (mm: number) =>
    setCutMm(Math.max(-reachMm, Math.min(reachMm, mm)));
  return (
    <ViewBar>
      <ViewChoice
        label="View"
        options={VIEWS}
        value={view.name}
        onChange={(name) => setView({ name })}
      />
      <ViewToggles
        label="Shown on the drawing"
        options={[
          { id: "labels", label: "Labels", on: shown.labels },
          ...(section
            ? []
            : [
                {
                  id: "dimensions" as const,
                  label: "Dimensions",
                  on: shown.dimensions,
                },
              ]),
          { id: "propellers", label: "Propellers", on: shown.propellers },
          ...(lifted
            ? [{ id: "hover" as const, label: "Hover", on: shown.hover }]
            : []),
        ]}
        onChange={(option, on) => setShown({ ...shown, [option]: on })}
      />
      {section ? (
        <div className="studio-panel flex items-center gap-2.5 px-3">
          Cut
          <span className="w-[150px]">
              <Slider
                aria-label="Section cut right of the centreline"
                aria-valuetext={`${toText(cutMm, 0)} mm`}
                min={-reachMm}
                max={reachMm}
                value={cutMm}
                onChange={(event) => cutTo(Number(event.target.value))}
              />
          </span>
          <input
            type="number"
            aria-label="Section cut right of the centreline, mm"
            className="w-[58px] border-0 border-b border-dashed border-ink-muted bg-transparent p-0 text-right text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
            value={cutMm}
            onChange={(event) => cutTo(Number(event.target.value))}
          />
          <span className="text-ink-muted">mm right</span>
          <Button disabled={cutMm === 0} onClick={() => setCutMm(0)}>
            Centreline
          </Button>
        </div>
      ) : (
        <ViewChoice
          label="Shell"
          options={SKINS}
          value={skin}
          onChange={setSkin}
        />
      )}
      {skin === "glass" ? (
        <div className="studio-panel flex min-h-[44px] items-center gap-2.5 px-3">
          Shell
          <span className="w-[90px]">
            <Slider
              aria-label="Strength of the clear shell, percent"
              min={0}
              max={100}
              value={shellPct}
              onChange={(event) => setShellPct(Number(event.target.value))}
            />
          </span>
        </div>
      ) : null}
      <Button
        onClick={async () => {
          const file = await layout.camera.current?.drawing();
          if (file)
            downloadFile(`${study.name}-${view.name.toLowerCase()}.png`, file);
        }}
      >
        Save picture
      </Button>
      <DetailedModels />
    </ViewBar>
  );
}
