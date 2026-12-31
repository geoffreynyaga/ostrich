import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import LandingPage from "../landingPage";

test("a guide opens from the index and recalculates hover power for another aircraft", async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/guides"]}>
        <LandingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await user.click(screen.getByRole("link", { name: /VTOL UAV hover power/i }));

  // Actuator disc hand calculations: 6.5 kg on four rotors, then 22 kg on eight at 1,500 m.
  const summary = screen.getByLabelText("VTOL hover sizing summary");
  expect(summary).toHaveTextContent("829 W");
  await user.click(screen.getByRole("button", { name: /heavy cargo vtol/i }));
  expect(summary).toHaveTextContent("2,816 W");

  await user.clear(screen.getByLabelText(/takeoff mass/i));
  expect(screen.queryByLabelText("VTOL hover sizing summary")).toBeNull();
});
