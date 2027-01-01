import { useQueryClient } from "@tanstack/react-query";
import { Provider, useAtomValue } from "jotai";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { kernelReady, loadSolidKernel } from "../model/solidOperations";
import { FEATURE_KEY } from "../model/features";
import type { StudyRecord } from "../model/study";
import { getStudyStore } from "../storage/studyStore";
import {
  canUndoAtom,
  openStudySession,
  saveStateAtom,
  startsAtom,
  studyAtom,
  type StudySession,
} from "./studySession";
import { studyKeys } from "./studyKeys";

const SessionContext = createContext<StudySession | null>(null);

/** Opens `record` for editing. Mount with `key={record.id}`. */
export function StudyProvider({
  record,
  children,
}: {
  record: StudyRecord;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(
    () =>
      kernelReady() ||
      ![record.draft, ...record.revisions.map((r) => r.draft)].some((d) =>
        d.choices[FEATURE_KEY]?.includes('"operation"')
      )
  );
  useEffect(() => {
    if (!ready)
      void loadSolidKernel().then(
        () => setReady(true),
        () => setReady(true)
      );
  }, [ready]);
  if (!ready) return <p role="status">Opening solid features…</p>;
  return (
    <StudySessionProvider record={record}>{children}</StudySessionProvider>
  );
}

function StudySessionProvider({
  record,
  children,
}: {
  record: StudyRecord;
  children: ReactNode;
}) {
  const [session] = useState(() => openStudySession(record, getStudyStore()));
  const queryClient = useQueryClient();

  // The cached copy is out of date as soon as this session edits the study.
  useEffect(
    () => () => queryClient.removeQueries({ queryKey: studyKeys.all }),
    [queryClient]
  );

  return (
    <SessionContext.Provider value={session}>
      <Provider store={session.store}>{children}</Provider>
    </SessionContext.Provider>
  );
}

export function useStudy() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useStudy needs a StudyProvider.");
  return {
    study: useAtomValue(studyAtom),
    starts: useAtomValue(startsAtom),
    saveState: useAtomValue(saveStateAtom),
    update: session.update,
    retry: session.retry,
    undo: session.undo,
    canUndo: useAtomValue(canUndoAtom),
  };
}
