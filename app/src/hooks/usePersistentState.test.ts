import { act, renderHook } from "@testing-library/react";

import { usePersistentState } from "./usePersistentState";

test("saved entries reopen with their values, new fields take defaults and lists stay lists", () => {
  const entries = renderHook(() => usePersistentState("entries", { a: 0 }));
  const open = renderHook(() => usePersistentState<string[]>("open", []));
  act(() => {
    entries.result.current[1]({ a: 5 });
    open.result.current[1](["wing"]);
  });
  entries.unmount();
  open.unmount();

  const reopened = renderHook(() =>
    usePersistentState("entries", { a: 0, addedLater: 9 })
  );
  expect(reopened.result.current[0]).toEqual({ a: 5, addedLater: 9 });
  const list = renderHook(() => usePersistentState<string[]>("open", []));
  expect(list.result.current[0]).toEqual(["wing"]);
});
