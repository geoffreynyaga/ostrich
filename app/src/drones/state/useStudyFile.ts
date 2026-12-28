import { useStore } from "jotai";
import { useCallback } from "react";

import { studyFile } from "../model/studyFile";
import { assemblyAtom } from "./studySession";
import { useStudy } from "./StudyProvider";

/** The open study's name, and the function that builds its file. */
export function useStudyFile() {
  const { study, starts } = useStudy();
  const store = useStore();
  const build = useCallback(() => {
    const result = store.get(assemblyAtom);
    return studyFile(study, starts, result.status === "ok" ? result : null);
  }, [store, study, starts]);
  return { name: study.name, build };
}
