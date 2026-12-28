import { loadSmall } from "../../packages/neuralfoil/src/neuralfoil";
import modelUrl from "../../packages/neuralfoil/small-0.4.3.bin?url&inline";
import {
  LOW_CONFIDENCE_THRESHOLD,
  summarizeSectionPolar,
  type SectionAnalysis,
  type SectionPoint,
  type SectionPolarSummary,
} from "../api/neuralfoil";
import {
  airfoilCoordinatesAtThickness,
  airfoilSection,
} from "../domain/airfoil";

export {
  LOW_CONFIDENCE_THRESHOLD,
  summarizeSectionPolar,
  type SectionPolarSummary,
};

// Vite inlines the model in this lazy chunk for both Tauri and the web.
// The module cache shares the weights. Each sweep fits the geometry once.
const binary = atob(modelUrl.slice(modelUrl.indexOf(",") + 1));
const forSection = loadSmall(
  Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer
);

export function evaluateSection(input: SectionAnalysis): SectionPoint[] {
  const { designation, alphaDeg, endDeg, reynolds, mach, nCrit, thickness } =
    input;
  const section = airfoilSection(designation);
  const predict = forSection(
    thickness === undefined
      ? section.coordinates
      : airfoilCoordinatesAtThickness(section, thickness)
  );
  const intervals = 40;
  const angles =
    endDeg === undefined
      ? [alphaDeg]
      : Array.from({ length: intervals + 1 }, (_, i) =>
          i === intervals
            ? endDeg
            : alphaDeg + ((endDeg - alphaDeg) * i) / intervals
        );
  // A trip at the trailing edge allows natural transition over both surfaces.
  return angles.map((angle) => ({
    alphaDeg: angle,
    ...predict({
      alphaDeg: angle,
      reynolds,
      mach,
      nCrit,
      xtrUpper: 1,
      xtrLower: 1,
    }),
  }));
}
