import type { SceneData } from "../../domain/layout/model";
import type { Finish, Section } from "../../domain/layout/types";

export type { Field, Finish, Section } from "../../domain/layout/types";
export type CameraView = "orbit" | "top" | "side" | "front" | "cabin";
export type Skin = "solid" | "transparent" | "open";
export interface View {
  camera: CameraView;
  skin: Skin;
  dimensions: boolean;
  discs: boolean;
  fit: number; // increment to reframe
}
export interface Layout {
  sections: Section[];
  finish: Finish | null;
  setFinish: (value: Finish) => void;
  warnings: string[];
  scene: SceneData;
}
export interface ViewportProps {
  scene: SceneData;
  view: View;
  selected: string | null;
  onMove?: (id: string, dx: number, dy: number) => void;
  onSelect: (id: string | null) => void;
}
