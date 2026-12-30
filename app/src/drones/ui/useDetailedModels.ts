import { useQuery } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";

import type { ModelEntry } from "../library/manifest";
import type { ModelLibrary } from "../library/modelLibrary";
import type { ModelPack } from "../library/packFile";
import { getPackStore } from "../library/packStore";
import { productsFor, REFERENCE_MODELS } from "../library/productModels";
import { selectedLiftBattery } from "../model/engine";
import { keyFor, type Part } from "../model/equipment";
import { selectedHardware } from "../model/hardware";
import { selectedLift } from "../model/liftSystem";
import type { Draft } from "../model/study";
import { detailedModelsAtom } from "../state/viewOptions";
import type { DetailedPart } from "./detailedModel";

export type DetailedParts = Record<string, DetailedPart>;

export interface OpenPack extends ModelPack {
  library: ModelLibrary;
}

export const PACK_KEY = ["drone-model-pack"];

/** Loaded on demand, so that the app starts without any of it. */
async function open(file: Blob): Promise<OpenPack> {
  const [{ openPack }, { createModelLibrary }] = await Promise.all([
    import("../library/packFile"),
    import("../library/modelLibrary"),
  ]);
  const pack = await openPack(file);
  return { ...pack, library: createModelLibrary(pack) };
}

/** Checks a file and keeps it on this device. */
export async function importPack(file: Blob) {
  const pack = await open(file);
  await getPackStore().save(file);
  return pack;
}

/** The imported pack, read only once detailed models are switched on. */
export function useModelPack() {
  const [on, setOn] = useAtom(detailedModelsAtom);
  const { data, error, isLoading } = useQuery({
    queryKey: PACK_KEY,
    queryFn: async () => {
      const file = await getPackStore().get();
      return file && open(file);
    },
    enabled: on,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  return { on, setOn, pack: (on && data) || null, error, isLoading };
}

/** The product a person chose for a part that has no kit of its own. */
export const productKey = (part: Part) => keyFor(part.id, "product");

interface Wanted {
  body?: string;
  count?: number;
  propeller?: string;
}

/** The catalogue ID of the model for each part, where there is one. */
export function wantedModels(
  draft: Draft,
  parts: Part[]
): Record<string, Wanted> {
  const kit = selectedHardware(draft);
  const lift = selectedLift(draft);
  const battery = kit?.battery ?? selectedLiftBattery(draft);
  const wantedFor = (part: Part): Wanted => {
    const chosen = draft.choices[productKey(part)];
    if (part.engineId) return productsFor.engine(part.engineId);
    if (part.kind === "lift") return lift ? productsFor.lift(lift) : {};
    if (part.kind === "motor" && kit) {
      const { motor, propeller } = productsFor.hardware(kit);
      return { body: motor, propeller };
    }
    if (part.kind === "battery" && battery)
      return { body: productsFor.battery(battery.id), count: battery.modules };
    return { body: chosen || REFERENCE_MODELS[part.kind] };
  };
  return Object.fromEntries(parts.map((part) => [part.id, wantedFor(part)]));
}

/** The loaded models for these parts. Undefined while the light ones show. */
export function useDetailedModels(
  draft: Draft,
  parts: Part[]
): DetailedParts | undefined {
  const { pack } = useModelPack();
  const wanted = JSON.stringify(pack ? wantedModels(draft, parts) : {});
  const [loaded, setLoaded] = useState<{ wanted: string; parts: DetailedParts }>();
  useEffect(() => {
    if (!pack) return;
    const rows = Object.entries(JSON.parse(wanted) as Record<string, Wanted>);
    const entries = new Map<string, ModelEntry>();
    for (const [, { body, propeller }] of rows)
      for (const id of [body, propeller]) {
        const entry = id && pack.models.get(id);
        if (entry) entries.set(entry.id, entry);
      }
    const files = [...new Set([...entries.values()].map(({ file }) => file))];
    let current = true;
    void Promise.allSettled(files.map(pack.library.acquire)).then((results) => {
      if (!current) return;
      const models = new Map(
        results.flatMap((result, i) =>
          result.status === "fulfilled" ? [[files[i], result.value]] : []
        )
      );
      const loadedModel = (id?: string) => {
        const entry = id && entries.get(id);
        const model = entry && models.get(entry.file);
        return entry && model ? { entry, model } : undefined;
      };
      setLoaded({
        wanted,
        parts: Object.fromEntries(
          rows.map(([id, { body, count, propeller }]) => [
            id,
            { body: loadedModel(body), count, propeller: loadedModel(propeller) },
          ])
        ),
      });
    });
    return () => {
      current = false;
      files.forEach(pack.library.release);
    };
  }, [pack, wanted]);
  return useMemo(
    () => (pack && loaded?.wanted === wanted ? loaded.parts : undefined),
    [pack, loaded, wanted]
  );
}
