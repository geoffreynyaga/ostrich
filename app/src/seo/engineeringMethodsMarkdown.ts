import { CALCULATOR_CATALOG } from "../screens/calculators/catalog";
import { GUIDES, type Guide } from "../screens/guides/guideData";
import { DEFAULT_SITE_URL, normalizeSiteUrl } from "./siteUrl";

function formatGuideSection(guide: Guide, siteUrl: string): string {
  const lines: string[] = [
    `## ${guide.title}`,
    "",
    `- URL: ${siteUrl}/guides/${guide.slug}`,
    `- Category: ${guide.category}`,
    `- Summary: ${guide.summary}`,
    "",
    "### What this calculation answers",
    "",
    ...guide.whatItAnswers.flatMap((paragraph) => [paragraph, ""]),
    "### Governing equations",
    "",
  ];

  for (const equation of guide.equations) {
    lines.push(`#### ${equation.title}`, "");
    lines.push(`- Description: ${equation.texLabel}`);
    lines.push(`- Formula (TeX): \`${equation.tex}\``);
    lines.push("");
    lines.push(equation.explanation, "");
    lines.push("| Symbol (TeX) | Meaning | Units |");
    lines.push("| --- | --- | --- |");
    for (const variable of equation.variables) {
      const symbol = variable.symbolTex.replace(/\|/g, "\\|");
      const meaning = variable.meaning.replace(/\|/g, "\\|");
      const units = variable.units.replace(/\|/g, "\\|");
      lines.push(`| \`${symbol}\` | ${meaning} | ${units} |`);
    }
    lines.push("");
  }

  lines.push("### Typical design trade-offs", "");
  for (const tradeoff of guide.tradeoffs) {
    lines.push(`- **${tradeoff.heading}:** ${tradeoff.body}`);
  }
  lines.push("");

  lines.push("### References", "");
  for (const reference of guide.references) {
    lines.push(`- ${reference}`);
  }
  lines.push("");

  const links = [guide.primaryAction, ...guide.secondaryActions];
  lines.push("### Run in Ostrich", "");
  for (const action of links) {
    lines.push(`- [${action.label}](${siteUrl}${action.to})`);
  }
  lines.push("");

  return lines.join("\n");
}

/**
 * Render the machine-readable Markdown reference of Ostrich's conceptual
 * aircraft and UAS engineering methods, equations, calculators, and 3D
 * verification workflows.
 */
export function renderEngineeringMethodsMarkdown(
  siteUrl: string = DEFAULT_SITE_URL
): string {
  const origin = normalizeSiteUrl(siteUrl);

  const header = [
    "# Ostrich Aircraft and UAS Design Engineering Methods",
    "",
    "> Canonical reference for the aircraft and unmanned aerial system (UAS) sizing, aerodynamics, structures, stability, and performance calculations implemented in Ostrich. All equations run locally in the browser alongside 3D geometry generation and verification.",
    "",
    "## Platform capabilities and verification",
    "",
    `- [General aviation and aircraft workspace](${origin}/): iterative MTOW sizing, wing loading and powerplant constraint diagrams, stall limits, V-n flight envelopes, NACA airfoil geometry and NeuralFoil viscous polars, component drag build-up, detailed component weights, wing structures, performance, control surfaces, 3D aircraft layout, Vortex Lattice Method (VLM) lift analysis, and longitudinal/lateral flight stability.`,
    `- [Fixed-wing and VTOL drone workspace](${origin}/drones): mission-driven sizing for hand-launched, catapult, runway, and VTOL drones with equipment selection, mass and CG balance, hover sizing, energy balance, V-n envelope, component drag build-up, carbon spar sizing, and VLM aerodynamics.`,
    `- [3D aircraft and drone gallery](${origin}/gallery): completed reference designs with 3D renders, measured specifications, and downloadable JSON files.`,
    `- [Drone study JSON guide](${origin}/agents/drone-study.md): complete schema and example files for generating importable drone studies.`,
    "",
    "## Standalone browser calculators",
    "",
    ...CALCULATOR_CATALOG.map(
      (calc) =>
        `- [${calc.name}](${origin}${calc.path}): ${calc.summary} Formula: \`${calc.tex}\`. Guide: [${calc.guideTitle}](${origin}/guides/${calc.guideSlug}).`
    ),
    "",
    "## Engineering guides index",
    "",
    ...GUIDES.map(
      (guide) =>
        `- [${guide.title}](${origin}/guides/${guide.slug}) (${guide.category}): ${guide.summary}`
    ),
    "",
  ];

  const guideSections = GUIDES.map((guide) =>
    formatGuideSection(guide, origin)
  );

  return [...header, ...guideSections].join("\n").trimEnd() + "\n";
}
