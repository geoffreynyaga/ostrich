import { existsSync, readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import GlobalBar from "./GlobalBar";

test("the home page, its source, llms.txt and the sitemap link to the published guide for agents", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <GlobalBar />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const path = screen.getByRole("link", { name: "Agent guide" }).getAttribute("href");
  expect(existsSync(`public${path}`)).toBe(true);
  for (const file of ["index.html", "public/llms.txt", "public/sitemap.xml"])
    expect(readFileSync(file, "utf8")).toContain(path);
  expect(screen.getByRole("link", { name: "Gallery" })).toHaveAttribute(
    "href",
    "/gallery"
  );
  expect(screen.getByRole("link", { name: "Calculators" })).toHaveAttribute(
    "href",
    "/calculators"
  );
  const sitemap = readFileSync("public/sitemap.xml", "utf8");
  for (const calcPath of [
    "/calculators",
    "/calculators/wing-loading",
    "/calculators/stall-speed",
    "/calculators/mtow",
  ]) {
    expect(sitemap).toContain(calcPath);
  }
  expect(
    screen.queryByRole("link", { name: "Drones" })
  ).not.toBeInTheDocument();
});
