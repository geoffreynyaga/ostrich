import { vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { rangeSummary } from "../model/rangeFields";
import { setStudyStore } from "../storage/studyStore";
import { renderDrones, testStudy } from "./renderDrones";

afterEach(() => setStudyStore(null));

test("a total distance needs every leg to be entered and confirmed", () => {
  const total = (choices: Record<string, string>, provisional: string[] = []) =>
    rangeSummary({ ...testStudy(choices).draft, provisional }).totalKm;
  const back = { profile: "return", outboundKm: "200", returnKm: "180" };
  expect(total(back)).toBe(380);
  expect(total({ ...back, profile: "one-way" })).toBe(200);
  expect(total({ ...back, returnKm: "12.5" })).toBe(212.5);
  for (const returnKm of ["  ", "0", "-4", "12km", "Infinity"])
    expect(total({ ...back, returnKm }), returnKm).toBeNull();
  expect(total(back, ["returnKm"])).toBeNull();
});

test("the return follows the outbound distance until it is entered", async () => {
  const user = userEvent.setup();
  renderDrones("/range", testStudy({ profile: "return" }));
  const out = await screen.findByLabelText(/^Outbound distance km$/);
  const back = screen.getByLabelText(/^Return distance km$/);
  await user.clear(out);
  expect(back).toHaveValue("10");
  await user.type(out, "200");
  expect(back).toHaveValue("200");
  expect(screen.queryByText("400 km")).toBeNull();
  await user.click(
    screen.getByRole("button", { name: "Confirm return distance" })
  );
  expect(screen.getByText("400 km")).toBeVisible();

  await user.clear(back);
  expect(screen.getByText("Return distance not entered")).toBeVisible();
  await user.click(
    screen.getByRole("button", { name: "Use the estimate for return distance" })
  );
  expect(back).toHaveValue("200");
});

test("a city search moves the map, preserves distances and does not import elevation", async () => {
  const user = userEvent.setup();
  const study = testStudy({
    profile: "one-way",
    outboundKm: "10",
    launchElevation: "2300",
  });
  const city = {
    name: "Copenhagen",
    country: "Denmark",
    latitude: 55.67594,
    longitude: 12.56553,
  };
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response(JSON.stringify({ results: [{ ...city, elevation: 14 }] }))
    );
  try {
    const { rows, container } = renderDrones("/range", study);
    const input = await screen.findByLabelText("Map start point");
    const firstTile = container.querySelector("img")?.src;
    await user.type(input, "Copenhagen{Enter}");
    await user.click(
      await screen.findByRole("button", { name: /Copenhagen · Denmark/ })
    );
    expect(await screen.findByText("Copenhagen")).toBeVisible();
    expect(container.querySelector("img")?.src).not.toBe(firstTile);
    await waitFor(() => {
      const { mapOrigin, ...other } = rows.get(study.id)!.draft.choices;
      expect({ ...other, mapOrigin }).toEqual({
        ...study.draft.choices,
        mapOrigin: expect.any(String),
      });
      expect(JSON.parse(mapOrigin)).toEqual({
        name: city.name,
        latitude: city.latitude,
        longitude: city.longitude,
        country: city.country,
      });
    });
    await user.click(screen.getByRole("button", { name: "Reset to Nairobi" }));
    expect(await screen.findByText("Nairobi")).toBeVisible();
  } finally {
    request.mockRestore();
  }
});
