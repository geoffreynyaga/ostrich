import DragBuildupGuideCalculator from "./calculators/DragBuildupGuideCalculator";
import StabilityGuideCalculator from "./calculators/StabilityGuideCalculator";
import TailSizingGuideCalculator from "./calculators/TailSizingGuideCalculator";
import VnDiagramGuideCalculator from "./calculators/VnDiagramGuideCalculator";
import VtolHoverGuideCalculator from "./calculators/VtolHoverGuideCalculator";

export function GuideCalculator({ slug }: { slug: string }) {
  switch (slug) {
    case "aircraft-vn-diagram":
      return <VnDiagramGuideCalculator />;
    case "component-drag-buildup":
      return <DragBuildupGuideCalculator />;
    case "aircraft-tail-sizing":
      return <TailSizingGuideCalculator />;
    case "vtol-uav-hover-sizing":
      return <VtolHoverGuideCalculator />;
    case "aircraft-static-and-dynamic-stability":
      return <StabilityGuideCalculator />;
    default:
      return null;
  }
}
