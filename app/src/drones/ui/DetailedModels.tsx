import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { Hint } from "../../components/sheet/Hint";
import { getPackStore } from "../library/packStore";
import { dimensions, keyFor, type Part } from "../model/equipment";
import { toText } from "../model/fields";
import { useStudy } from "../state/StudyProvider";
import { Button, SELECT } from "./controls";
import { importPack, PACK_KEY, productKey, useModelPack } from "./useDetailedModels";
import { ViewToggles } from "./ViewBar";

const INPUT_ID = "model-pack";

const messageOf = (error: unknown) =>
  error instanceof Error && error.name === "PackError"
    ? error.message
    : "The model pack could not be read or saved.";

/** Switches imported 3D models on, and imports or removes the pack. */
export function DetailedModels() {
  const { on, setOn, pack, error, isLoading } = useModelPack();
  const queries = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      queries.setQueryData(PACK_KEY, await work());
    } catch (reason) {
      setFailure(reason);
    } finally {
      setBusy(false);
    }
  };
  const problem = failure ?? error;
  return (
    <>
      <ViewToggles
        label="Equipment models"
        options={[{ id: "detailed", label: "Detailed models", on }]}
        onChange={(_, next) => {
          setFailure(null);
          setOn(next);
        }}
      />
      {on && !isLoading ? (
        <div className="studio-panel flex items-center gap-2 p-1">
          {pack ? (
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await getPackStore().remove();
                  return null;
                })
              }
            >
              Remove models
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => picker.current?.click()}>
              Import models
            </Button>
          )}
          <input
            ref={picker}
            id={INPUT_ID}
            type="file"
            accept=".zip"
            aria-label="Model pack"
            hidden
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              event.target.value = "";
              if (file) void run(() => importPack(file));
            }}
          />
          <Hint
            inputId={INPUT_ID}
            spec={{
              label: "Detailed models",
              body: "Choose an Ostrich model pack, a ZIP file. It is kept on this device and works offline. A part without a model of its size keeps its simple drawing. Sizes, masses and clearances do not change.",
            }}
          />
          {problem ? (
            <span role="alert" className="pr-2 text-small text-accent-dark">
              {messageOf(problem)}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

const PICKED = {
  computer: "autopilot",
  servo: "servo",
  battery: "battery",
} as const;

/** Lists the products in the pack for a part, and enters the size of one. */
export function ModelPicker({
  part,
  write,
}: {
  part: Part;
  write: (values: Record<string, string>) => void;
}) {
  const { pack } = useModelPack();
  const { draft } = useStudy().study;
  const category = PICKED[part.kind as keyof typeof PICKED];
  if (!pack || !category) return null;
  const key = productKey(part);
  const models = pack.manifest.models.filter(
    (model) => model.category === category && model.sizeMm
  );
  const keys = [key, ...dimensions.map((dim) => keyFor(part.id, dim))];
  return (
    <label className="flex items-center justify-between gap-3">
      Product
      <select
        className={`${SELECT} min-w-0`}
        value={draft.choices[key] ?? ""}
        disabled={keys.some((id) => draft.locked.includes(id))}
        onChange={(event) => {
          const model = pack.models.get(event.target.value);
          write({
            [key]: event.target.value,
            ...Object.fromEntries(
              dimensions.map((dim, i) => [
                keyFor(part.id, dim),
                model ? toText(model.sizeMm![i], 2) : "",
              ])
            ),
          });
        }}
      >
        <option value="">Not chosen</option>
        {models.map(({ id, maker, name }) => (
          <option key={id} value={id}>
            {maker} {name}
          </option>
        ))}
      </select>
    </label>
  );
}
