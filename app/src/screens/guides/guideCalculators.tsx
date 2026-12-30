import DragBuildupGuideCalculator from "./calculators/DragBuildupGuideCalculator";
import VnDiagramGuideCalculator from "./calculators/VnDiagramGuideCalculator";

export function GuideCalculator({ slug }: { slug: string }) {
  switch (slug) {
    case "aircraft-vn-diagram":
      return <VnDiagramGuideCalculator />;
    case "component-drag-buildup":
      return <DragBuildupGuideCalculator />;
    default:
      return null;
  }
}
