import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { CHOICE_OPTION, CHOICE_TRACK } from "../../components/choiceOption";
import { PAGE_BUTTON, PAGE_FOCUS } from "../../components/pageButton";
import { downloadJson } from "../../drones/ui/download";
import NotFound from "../NotFound";
import {
  formatFormLabel,
  formatPaxLabel,
  getGalleryDesignById,
  getRelatedGalleryDesigns,
  type GalleryDesign,
} from "./galleryData";

function DownloadIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="h-4 w-4 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 3v10" />
      <path d="M6.25 9.75 10 13.5l3.75-3.75" />
      <path d="M4 16.25h12" />
    </svg>
  );
}

function buildSpecificationRows(
  design: GalleryDesign
): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const seen = new Set<string>();

  const pushUnique = (label: string, value: string) => {
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ label, value });
  };

  pushUnique("Type", design.type === "aircraft" ? "Aircraft" : "Drone");
  pushUnique("Form", formatFormLabel(design.form));

  if (design.type === "aircraft") {
    if (design.pax !== null) {
      pushUnique("Passengers", String(design.pax));
    }
    if (design.crew !== null) {
      pushUnique("Crew", String(design.crew));
    }
  } else {
    pushUnique("Occupancy", formatPaxLabel(design));
  }

  for (const spec of design.specs) {
    pushUnique(spec.label, spec.value);
  }

  return rows;
}

function DesignDetailContent({ design }: { design: GalleryDesign }) {
  const [viewIndex, setViewIndex] = useState(0);
  const activeView = design.views[viewIndex] ?? design.views[0];
  const typeLabel = design.type === "aircraft" ? "Aircraft" : "Drone";
  const formLabel = formatFormLabel(design.form);
  const specs = buildSpecificationRows(design);
  const relatedDesigns = getRelatedGalleryDesigns(design, 3);
  const startHref =
    design.type === "drone" ? "/drones/create" : "/projects/create";
  const startLabel =
    design.type === "drone"
      ? "Start a drone study"
      : "Start an aircraft project";

  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-20 pt-8 text-[16px] leading-[1.5] text-ink sm:px-8">
      <nav aria-label="Breadcrumb" className="pb-6 text-[14px] text-ink-muted">
        <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
          <li>
            <Link
              to="/gallery"
              className={`text-ink-body no-underline hover:text-ink hover:underline ${PAGE_FOCUS}`}
            >
              Design gallery
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-ink">
            {design.name}
          </li>
        </ol>
      </nav>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
        <section aria-label={`${design.name} 3D render`} className="flex flex-col gap-4">
          <div className="bg-studio-canvas">
            <img
              src={activeView.src}
              alt={activeView.alt}
              width={activeView.width}
              height={activeView.height}
              loading="eager"
              className="block h-auto w-full"
            />
          </div>

          {design.views.length > 1 ? (
            <div
              role="group"
              aria-label={`${design.name} view`}
              className={`flex w-fit gap-[3px] rounded-lg p-[3px] ${CHOICE_TRACK}`}
            >
              {design.views.map((view, index) => (
                <button
                  key={view.label}
                  type="button"
                  aria-pressed={viewIndex === index}
                  onClick={() => setViewIndex(index)}
                  className={`min-h-[38px] rounded-md px-4 text-[14px] font-medium transition-colors ${PAGE_FOCUS} ${CHOICE_OPTION}`}
                >
                  {view.label}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <aside className="flex flex-col gap-5 rounded-lg bg-studio-panel p-6">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-studio-fill px-2.5 py-1 text-[13px] font-medium text-ink-body">
                {typeLabel}
              </span>
              <span className="rounded-md bg-studio-fill px-2.5 py-1 text-[13px] font-medium text-ink-body">
                {formLabel}
              </span>
            </div>
            <h1 className="m-0 text-section text-ink">{design.name}</h1>
            <p className="m-0 text-pretty text-[16px] leading-[1.5] text-ink-body">
              {design.summary}
            </p>
          </header>

          <section aria-label="Specifications">
            <h2 className="m-0 pb-3 text-[16px] font-semibold text-ink">
              Specifications
            </h2>
            <dl className="m-0 flex flex-col gap-2 text-[14px]">
              {specs.map(({ label, value }) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-4 border-b border-studio-fill pb-2 last:border-b-0 last:pb-0"
                >
                  <dt className="text-ink-muted">{label}</dt>
                  <dd className="m-0 text-right font-medium text-ink">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="flex flex-col gap-2.5 pt-1">
            <Link to={startHref} className={`${PAGE_BUTTON.ink} w-full`}>
              {startLabel}
            </Link>
            <button
              type="button"
              aria-label={`Download ${design.name} JSON`}
              onClick={() =>
                downloadJson(design.jsonFilename, design.buildJson())
              }
              className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-studio-fill px-5 text-[16px] font-semibold text-ink transition-colors hover:bg-studio-trough active:bg-studio-rule ${PAGE_FOCUS}`}
            >
              <DownloadIcon />
              <span>Download JSON</span>
            </button>
          </div>

          {design.type === "drone" ? (
            <p className="m-0 text-[13px] text-ink-muted">
              This JSON uses the Ostrich study format and can be dropped onto{" "}
              <Link
                to="/projects"
                className={`text-ink underline ${PAGE_FOCUS}`}
              >
                Projects
              </Link>{" "}
              or{" "}
              <Link to="/drones" className={`text-ink underline ${PAGE_FOCUS}`}>
                Drone studies
              </Link>{" "}
              to import directly.
            </p>
          ) : null}
        </aside>
      </div>

      {relatedDesigns.length > 0 ? (
        <section
          aria-label={
            design.type === "drone"
              ? "More drone designs"
              : "More aircraft designs"
          }
          className="pt-16"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-4 pb-6">
            <h2 className="m-0 text-[24px] font-semibold leading-[1.2] tracking-[-0.015em] text-ink">
              {design.type === "drone"
                ? "More drone designs"
                : "More aircraft designs"}
            </h2>
            <Link
              to={`/gallery?type=${design.type}`}
              className={`text-[14px] font-medium text-ink underline ${PAGE_FOCUS}`}
            >
              All {design.type === "drone" ? "drone" : "aircraft"} designs
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {relatedDesigns.map((related) => {
              const cover = related.views[0];
              return (
                <article
                  key={related.id}
                  className="overflow-hidden rounded-lg bg-studio-panel"
                >
                  <Link
                    to={`/gallery/${related.id}`}
                    className={`block bg-studio-canvas ${PAGE_FOCUS}`}
                  >
                    <img
                      src={cover.src}
                      alt={cover.alt}
                      width={cover.width}
                      height={cover.height}
                      loading="lazy"
                      className="block h-auto w-full"
                    />
                  </Link>
                  <div className="flex flex-col gap-2 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="m-0 text-[18px] font-semibold leading-[1.25] text-ink">
                        <Link
                          to={`/gallery/${related.id}`}
                          className={`text-ink no-underline hover:underline ${PAGE_FOCUS}`}
                        >
                          {related.name}
                        </Link>
                      </h3>
                      <span className="flex-none rounded-md bg-studio-fill px-2.5 py-1 text-[13px] font-medium text-ink-body">
                        {formatFormLabel(related.form)}
                      </span>
                    </div>
                    <p className="m-0 text-pretty text-[14px] leading-[1.45] text-ink-body">
                      {related.summary}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </main>
  );
}

export default function GalleryDesignDetail() {
  const { id } = useParams<{ id: string }>();
  const design = getGalleryDesignById(id);

  if (!design) {
    return <NotFound />;
  }

  return <DesignDetailContent key={design.id} design={design} />;
}
