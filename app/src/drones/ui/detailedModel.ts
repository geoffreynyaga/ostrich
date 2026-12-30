import * as T from "three";
import type { ModelEntry } from "../library/manifest";
import { drawnSize, type Part } from "../model/equipment";
import { BODY_NAME, PROPELLER_NAME } from "./equipmentModels";
import { BLADES_NAME, BLUR_NAME } from "./sceneRotor";

/** A model from the pack, shared by every part that shows it. */
export interface LoadedModel {
  entry: ModelEntry;
  model: T.Group;
}

/** The models that replace the light drawing of one part. */
export interface DetailedPart {
  body?: LoadedModel;
  /** How many of the body are stacked, as in a battery of several packs. */
  count?: number;
  propeller?: LoadedModel;
}

/** The node of a model that turns with the propeller. */
const TURNING_NAME = "turning";
const HUB_NAME = "hub";
const DETAIL = "detail";
/** Largest difference from the part's own size. */
const SIZE_MM = 1.5;
const DIAMETER_SHARE = 0.005;

/** Whether the model is the size the app works with. */
function fits(part: Part, { entry }: LoadedModel, count: number) {
  const size = drawnSize(part);
  if (!size || !entry.sizeMm) return false;
  // Motors are modelled lying down. A lift motor stands up.
  const [a, b, c] = entry.sizeMm;
  const model = part.kind === "lift" ? [c, b, a] : [a, b, c * count];
  return model.every((side, i) => Math.abs(side - size[i]) <= SIZE_MM);
}

function fitsDisc(part: Part, { entry }: LoadedModel) {
  const diameter = part.propDiameterMm ?? part.estimate?.propDiameterMm;
  return (
    !!diameter &&
    !!entry.diameterMm &&
    Math.abs(entry.diameterMm / diameter - 1) <= DIAMETER_SHARE
  );
}

function copyOf({ model }: LoadedModel) {
  const copy = model.clone();
  copy.userData[DETAIL] = true;
  return copy;
}

/**
 * Shows pack models in place of the light ones, which stay hidden underneath.
 * A model of another size is left out, so the drawing keeps the study's sizes.
 */
export function addDetail(asset: T.Object3D, part: Part, detail: DetailedPart) {
  const { body, propeller, count = 1 } = detail;
  const light = asset.getObjectByName(BODY_NAME);
  if (body && light && fits(part, body, count)) {
    const holder = new T.Group();
    holder.rotation.copy(light.rotation);
    const pitch = body.entry.sizeMm![2] / 1000;
    for (let i = 0; i < count; i++) {
      const copy = copyOf(body);
      copy.position.z = (i - (count - 1) / 2) * pitch;
      holder.add(copy);
    }
    light.parent!.add(holder);
    light.visible = false;
  }
  const blades = asset
    .getObjectByName(PROPELLER_NAME)
    ?.getObjectByName(BLADES_NAME);
  if (propeller && blades && fitsDisc(part, propeller)) {
    for (const item of blades.children)
      if (item.name !== BLUR_NAME) item.visible = false;
    const copy = copyOf(propeller);
    // The hub of a pusher starts at the engine and runs aft.
    const hub = part.pusher && copy.getObjectByName(HUB_NAME);
    if (hub) {
      copy.updateMatrixWorld(true);
      const { min, max } = new T.Box3().setFromObject(hub);
      copy.position.x = max.x - min.x;
    }
    blades.add(copy);
  }
}

/** Takes the shared models out, so that freeing the part leaves them whole. */
export function removeDetail(asset: T.Object3D) {
  const copies: T.Object3D[] = [];
  asset.traverse((item) => {
    if (item.userData[DETAIL]) copies.push(item);
  });
  copies.forEach((copy) => copy.removeFromParent());
}

/** Turns a motor's bell, or an engine's propeller washer, with the blades. */
export function turnDetail(asset: T.Object3D, part: Part, angle: number) {
  const turning = asset.getObjectByName(TURNING_NAME);
  // Forward in the model is -X in the app, and a pusher faces the other way.
  if (turning) turning.rotation.z = part.pusher ? angle : -angle;
}
