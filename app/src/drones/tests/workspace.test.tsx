import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { StudyList } from "../screens/StudyList";
import { setStudyStore } from "../storage/studyStore";
import { FLYING_WING } from "./fixtures";
import { openSection, renderDrones, testStudy } from "./renderDrones";

afterEach(() => {
  setStudyStore(null);
  window.localStorage.clear();
});

test("a study is created, edited and deleted apart from general aviation data", async () => {
  const user = userEvent.setup();
  window.localStorage.setItem("design:projectName", '"Kestrel"');
  const before = JSON.stringify(window.localStorage);
  const created = renderDrones();
  await user.click(await screen.findByRole("link", { name: "New drone" }));
  await user.click(screen.getByRole("button", { name: /Create study/ }));
  expect(created.rows.size).toBe(0);
  await user.type(screen.getByLabelText("Name this drone study"), "Clinic run");
  await user.click(screen.getByRole("button", { name: /Create study/ }));
  expect(await screen.findByText("Clinic run")).toBeVisible();
  expect([...created.rows.values()].map(({ name }) => name)).toEqual([
    "Clinic run",
  ]);
  created.unmount();

  const study = testStudy(FLYING_WING);
  const { rows, unmount } = renderDrones("/design", study);
  await openSection("Wing");
  const span = await screen.findByRole("textbox", { name: /^Span/ });
  await user.clear(span);
  await user.type(span, "3.2");
  await waitFor(() =>
    expect(rows.get(study.id)?.draft.choices.span).toBe("3.2")
  );
  unmount();

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <StudyList />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await user.click(
    await screen.findByRole("button", { name: "Delete Test study" })
  );
  expect(rows.has(study.id)).toBe(true);
  await user.click(
    screen.getByRole("button", { name: "Confirm delete Test study" })
  );
  await waitFor(() => expect(rows.has(study.id)).toBe(false));
  expect(JSON.stringify(window.localStorage)).toBe(before);
});
