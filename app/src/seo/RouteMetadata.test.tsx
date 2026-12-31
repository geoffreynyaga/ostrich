import { render } from "@testing-library/react";
import { act } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { RouteMetadata } from "./RouteMetadata";

test("search engines may index public pages but not private designs or missing pages", async () => {
  const router = createMemoryRouter([{ path: "*", element: <RouteMetadata /> }], {
    initialEntries: ["/gallery/single-piston-prop"],
  });
  render(<RouterProvider router={router} />);
  const robots = () =>
    document.head.querySelector('meta[name="robots"]')?.getAttribute("content");
  const canonical = () =>
    document.head.querySelector('link[rel="canonical"]')?.getAttribute("href");
  const site = "https://ostrich.geoffreynyaga.com";

  expect(robots()).toBe("index, follow");
  expect(canonical()).toBe(`${site}/gallery/single-piston-prop`);

  await act(() => router.navigate("/projects/kestrel/sref"));
  expect(robots()).toBe("noindex, follow");
  expect(canonical()).toBe(`${site}/`);

  await act(() => router.navigate("/drones/study-1/sizing"));
  expect(robots()).toBe("noindex, follow");
  expect(canonical()).toBe(`${site}/drones`);

  await act(() => router.navigate("/gallery/unknown-design"));
  expect(robots()).toBe("noindex, nofollow");
  expect(canonical()).toBeUndefined();
});
