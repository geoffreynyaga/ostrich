import { useAtomValue, useStore } from "jotai";
import { useCallback } from "react";

import { projectNameAtom } from "../domain/atoms";
import { projectFile } from "../domain/projectFile";

/** The open project's name, and the function that builds its file. */
export function useProjectFile(id = "") {
  const store = useStore();
  const name = useAtomValue(projectNameAtom) || "Untitled project";
  const build = useCallback(() => projectFile(store.get, id), [id, store]);
  return { name, build };
}
