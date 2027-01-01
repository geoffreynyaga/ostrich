import { useState } from "react";

import { useStudy } from "../state/StudyProvider";
import { Button } from "./controls";
import { downloadFile } from "./download";
import { PanelSection } from "./StepFrame";

/** Pixels of the picture for each unit of the sheet. */
const SHARPNESS = 2;

/** The sheet as a picture, drawn by the browser from the same file. */
async function pictureOf(svg: string): Promise<Blob | null> {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth * SHARPNESS;
    canvas.height = image.naturalHeight * SHARPNESS;
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((done) => canvas.toBlob(done));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves the three views exactly as the page shows them. */
export function SheetExport({ svg }: { svg: string }) {
  const { study } = useStudy();
  const [failed, setFailed] = useState(false);
  const file = `${study.name}-three-views`;
  return (
    <PanelSection
      title="Three views"
      hint={{
        label: "Three views",
        body: "Front, top and right at one scale, with every dimension measured from the current entries. Parts without a confirmed size and position are left out.",
      }}
    >
      <div className="flex flex-col gap-2">
        <Button
          onClick={() =>
            downloadFile(`${file}.svg`, new Blob([svg], { type: "image/svg+xml" }))
          }
        >
          Three views SVG
        </Button>
        <Button
          onClick={async () => {
            const picture = await pictureOf(svg).catch(() => null);
            setFailed(!picture);
            if (picture) downloadFile(`${file}.png`, picture);
          }}
        >
          Three views PNG
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="mb-0 mt-2 text-accent-dark">
          This browser could not make the picture. Save the SVG instead.
        </p>
      ) : null}
    </PanelSection>
  );
}
