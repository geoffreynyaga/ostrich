import { SHEETS } from "../navigation/sheets";
import {
  formatFormLabel,
  getGalleryDesignById,
} from "../screens/gallery/galleryData";
import {
  getGuideBySlug,
  GUIDES_INDEX_METADATA,
} from "../screens/guides/guideData";
import { DEFAULT_SITE_URL, toAbsoluteUrl } from "./siteUrl";

export interface PageMetadata {
  title: string;
  description: string;
  canonical: string | null;
  robots: string;
}

const HOME_DESCRIPTION =
  "Design aircraft and fixed-wing drones in your browser. Calculate takeoff weight, wing area, power requirements and flight performance with free, open-source software.";

const DRONES_DESCRIPTION =
  "Design and size hand-launched, catapult, runway, and VTOL fixed-wing drones in the browser. Explore mission range, altitude, payload, equipment selection, mass, energy, and reference airframes.";

const SHEET_TITLES: Record<string, string> = {
  "/mtow": "Takeoff Weight (MTOW) Sizing",
  "/sref": "Wing Area & Power Sizing",
  "/performance-constraints": "Mission Constraint Analysis",
  "/stall-limits": "Stall Limits",
  "/detailed-weights": "Detailed Component Weights",
  "/vn-diagram": "V-n Flight Envelope",
  "/wing-and-airfoil": "Wing & Airfoil Selection",
  "/drag-analysis": "Drag Buildup Analysis",
  "/wing-structural": "Wing Structural Loads",
  "/aircraft-layout": "3D Aircraft Layout",
  "/cost-analysis": "Aircraft Cost Analysis",
  "/performance/take-off": "Takeoff Performance",
  "/performance/climb": "Climb Performance",
  "/performance/cruise": "Cruise Performance",
  "/performance/range": "Range & Endurance",
  "/performance/landing": "Landing Performance",
  "/control/tail-arm": "Tail Arm Sizing",
  "/control/aileron": "Aileron Sizing",
  "/control/elevator": "Elevator Sizing",
  "/control/rudder": "Rudder Sizing",
};

const DRONE_STEP_LABELS: Record<string, string> = {
  mission: "Mission",
  range: "Range",
  altitude: "Altitude",
  time: "Time",
  payload: "Payload",
  launch: "Launch",
  layout: "Layout",
  review: "Review",
  design: "Design",
  equipment: "Equipment",
  sizing: "Sizing",
  energy: "Energy",
  evidence: "Evidence",
  objectives: "Objectives",
  search: "Search",
  proposals: "Proposals",
  revisions: "Revisions",
  compare: "Compare",
  export: "Export",
  name: "Rename Study",
};

function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

export function resolveRouteMetadata(
  pathname: string,
  siteUrl: string = DEFAULT_SITE_URL
): PageMetadata {
  const path = normalizePathname(pathname);

  if (path === "/") {
    return {
      title: "Free Open-Source Aircraft Design Software | Ostrich",
      description: HOME_DESCRIPTION,
      canonical: toAbsoluteUrl("/", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/projects") {
    return {
      title: "Projects — Ostrich",
      description: HOME_DESCRIPTION,
      canonical: toAbsoluteUrl("/", siteUrl),
      robots: "noindex, follow",
    };
  }

  if (path === "/gallery") {
    return {
      title: "3D Aircraft and Drone Design Gallery — Ostrich",
      description:
        "Explore 3D conceptual aircraft and drone designs created in Ostrich, from single-engine pistons, turboprops, canards, sailplanes, and jets to VTOL, blended-wing, and tail-sitter drones, with JSON downloads for each design.",
      canonical: toAbsoluteUrl("/gallery", siteUrl),
      robots: "index, follow",
    };
  }

  const galleryMatch = /^\/gallery\/([^/]+)$/.exec(path);
  if (galleryMatch) {
    const design = getGalleryDesignById(galleryMatch[1]);
    if (design) {
      const kind = design.type === "aircraft" ? "Aircraft" : "Drone";
      return {
        title: `${design.name} — 3D ${kind} Design — Ostrich`,
        description: `${design.name} (${formatFormLabel(design.form)}): ${design.summary} Inspect 3D renders, specifications, and download JSON in Ostrich.`,
        canonical: toAbsoluteUrl(`/gallery/${design.id}`, siteUrl),
        robots: "index, follow",
      };
    }
  }

  if (path === "/calculators") {
    return {
      title: "Aircraft Engineering Calculators — Wing Loading, Stall Speed & MTOW — Ostrich",
      description:
        "Free browser-based aircraft engineering calculators for wing loading (W/S), ISA stall speed, and iterative maximum takeoff weight (MTOW) sizing using Raymer, Gudmundsson, Roskam, and Sadraey methods.",
      canonical: toAbsoluteUrl("/calculators", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/calculators/wing-loading") {
    return {
      title: "Aircraft Wing Loading Calculator (W/S) — Metric & Imperial — Ostrich",
      description:
        "Calculate aircraft wing loading (W/S) in lb/ft², kg/m², and N/m² with wing-area sensitivity curves and typical category comparisons from Raymer and Gudmundsson.",
      canonical: toAbsoluteUrl("/calculators/wing-loading", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/calculators/stall-speed") {
    return {
      title: "Aircraft Stall Speed Calculator (ISA Altitude & CLmax) — Ostrich",
      description:
        "Calculate true and equivalent aircraft stall speed from wing loading, maximum lift coefficient (CLmax), and ISA standard atmosphere altitude, with altitude and CLmax curves.",
      canonical: toAbsoluteUrl("/calculators/stall-speed", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/calculators/mtow") {
    return {
      title: "Aircraft MTOW Calculator — Iterative Takeoff Weight Sizing — Ostrich",
      description:
        "Estimate aircraft maximum takeoff weight (MTOW) iteratively across Raymer, Gudmundsson, Roskam, and Sadraey methods with payload, fuel, and empty weight breakdown.",
      canonical: toAbsoluteUrl("/calculators/mtow", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/guides") {
    return {
      title: GUIDES_INDEX_METADATA.title,
      description: GUIDES_INDEX_METADATA.description,
      canonical: toAbsoluteUrl("/guides", siteUrl),
      robots: "index, follow",
    };
  }

  const guideMatch = /^\/guides\/([^/]+)$/.exec(path);
  if (guideMatch) {
    const guide = getGuideBySlug(guideMatch[1]);
    if (guide) {
      return {
        title: guide.seoTitle,
        description: guide.seoDescription,
        canonical: toAbsoluteUrl(`/guides/${guide.slug}`, siteUrl),
        robots: "index, follow",
      };
    }
  }
  if (path === "/projects/create") {
    return {
      title: "Create Aircraft Project — Ostrich",
      description:
        "Start a new conceptual aircraft design project by choosing an aircraft class, from single-engine general aviation and sailplanes to jets and uncrewed aircraft.",
      canonical: toAbsoluteUrl("/projects/create", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/drones") {
    return {
      title: "Drone Design Studies — Fixed-Wing & VTOL UAV Sizing — Ostrich",
      description: DRONES_DESCRIPTION,
      canonical: toAbsoluteUrl("/drones", siteUrl),
      robots: "index, follow",
    };
  }

  if (path === "/drones/create") {
    return {
      title: "Create Drone Study — Ostrich",
      description:
        "Start an empty fixed-wing or VTOL drone study or load an existing reference aircraft design to size mission range, mass, equipment, and energy.",
      canonical: toAbsoluteUrl("/drones/create", siteUrl),
      robots: "index, follow",
    };
  }

  const projectMatch = /^\/projects\/[^/]+(\/.*)?$/.exec(path);
  if (projectMatch) {
    const sheetPath = projectMatch[1] ?? "/mtow";
    const sheet = SHEETS.find(({ path: at }) => `/${at}` === sheetPath);
    const label =
      SHEET_TITLES[sheetPath] ?? sheet?.label ?? "Aircraft Project";
    return {
      title: `${label} — Ostrich`,
      description: HOME_DESCRIPTION,
      canonical: toAbsoluteUrl("/", siteUrl),
      robots: "noindex, follow",
    };
  }

  const droneMatch = /^\/drones\/[^/]+(?:\/([^/]+))?$/.exec(path);
  if (droneMatch) {
    const stepSlug = droneMatch[1];
    const stepLabel = stepSlug ? DRONE_STEP_LABELS[stepSlug] : undefined;
    const title = stepLabel
      ? `${stepLabel} — Drone Study — Ostrich`
      : "Drone Study — Ostrich";
    return {
      title,
      description: DRONES_DESCRIPTION,
      canonical: toAbsoluteUrl("/drones", siteUrl),
      robots: "noindex, follow",
    };
  }

  return {
    title: "Page Not Found — Ostrich",
    description:
      "The requested page could not be found in Ostrich conceptual aircraft and drone design software.",
    canonical: null,
    robots: "noindex, nofollow",
  };
}
