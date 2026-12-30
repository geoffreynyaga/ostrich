import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import LandingPage from "../landingPage";
import { GUIDES } from "./guideData";

function renderRoute(path: string) {
  return render(
    <Provider store={createStore()}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[path]}>
          <LandingPage />
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

afterEach(() => {
  document.title = "";
  document.head.innerHTML = "";
});

describe("Engineering guides routes", () => {
  test("renders the /guides index with links to all guides and Ostrich workspaces", () => {
    renderRoute("/guides");

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Aircraft and drone design guides",
      })
    ).toBeVisible();

    for (const guide of GUIDES) {
      const link = screen.getByRole("link", { name: guide.title });
      expect(link).toHaveAttribute("href", `/guides/${guide.slug}`);
    }

    expect(
      screen.getByRole("link", { name: "New aircraft project" })
    ).toHaveAttribute("href", "/projects/create");
    expect(
      screen.getByRole("link", { name: "New drone study" })
    ).toHaveAttribute("href", "/drones/create");
    expect(
      screen.getByRole("link", { name: "Browse design gallery" })
    ).toHaveAttribute("href", "/gallery");
    expect(
      screen.getByRole("link", { name: "Open calculators" })
    ).toHaveAttribute("href", "/calculators");

    expect(document.title).toBe("Aircraft and Drone Design Guides — Ostrich");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("index, follow");
    expect(
      document.head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href")
    ).toBe("https://ostrich.geoffreynyaga.com/guides");
  });

  test.each(GUIDES)(
    "renders /guides/$slug with equations, trade-offs, references, CTAs, and SEO metadata",
    (guide) => {
      const { container } = renderRoute(`/guides/${guide.slug}`);

      expect(
        screen.getByRole("heading", { level: 1, name: guide.title })
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "What this calculation answers" })
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "Governing equations" })
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "Typical design trade-offs" })
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "References" })
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { name: "Apply this in Ostrich" })
      ).toBeVisible();

      expect(container.querySelectorAll(".katex").length).toBeGreaterThan(0);

      expect(
        screen.getByRole("link", { name: guide.primaryAction.label })
      ).toHaveAttribute("href", guide.primaryAction.to);

      expect(screen.getByRole("link", { name: "All guides" })).toHaveAttribute(
        "href",
        "/guides"
      );

      expect(document.title).toBe(guide.seoTitle);
      expect(
        document.head
          .querySelector('meta[name="description"]')
          ?.getAttribute("content")
      ).toBe(guide.seoDescription);
      expect(
        document.head
          .querySelector('meta[name="robots"]')
          ?.getAttribute("content")
      ).toBe("index, follow");
      expect(
        document.head
          .querySelector('link[rel="canonical"]')
          ?.getAttribute("href")
      ).toBe(`https://ostrich.geoffreynyaga.com/guides/${guide.slug}`);
    }
  );

  test("renders not-found page with noindex, nofollow for unknown guide slugs", () => {
    renderRoute("/guides/not-a-real-guide");

    expect(
      screen.getByRole("heading", { level: 1, name: "Page not found" })
    ).toBeVisible();
    expect(document.title).toBe("Page Not Found — Ostrich");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content")
    ).toBe("noindex, nofollow");
    expect(
      document.head.querySelector('link[rel="canonical"]')
    ).not.toBeInTheDocument();
  });

  test("links /guides from the landing page footer", () => {
    renderRoute("/");

    const footerNav = screen.getByRole("navigation", { name: "Footer" });
    expect(
      within(footerNav).getByRole("link", { name: "Guides" })
    ).toHaveAttribute("href", "/guides");
  });

  test("renders interactive V-n diagram calculator and switches between GA and UAV presets", async () => {
    const user = userEvent.setup();
    renderRoute("/guides/aircraft-vn-diagram");

    expect(
      screen.getByRole("heading", {
        name: /interactive v-n flight envelope calculator/i,
      })
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: /v-n flight envelope up to dive speed/i })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /fixed-wing survey uav/i })
    );
    expect(
      within(screen.getByLabelText(/v-n envelope summary/i)).getByText(
        /gust loads govern/i
      )
    ).toBeVisible();
  });

  test("renders interactive component drag build-up calculator and switches presets", async () => {
    const user = userEvent.setup();
    renderRoute("/guides/component-drag-buildup");

    expect(
      screen.getByRole("heading", {
        name: /interactive component drag build-up calculator/i,
      })
    ).toBeVisible();
    const breakdown = screen.getByLabelText(/component drag breakdown/i);
    expect(within(breakdown).getByText(/fixed landing gear/i)).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: /fixed-wing vtol survey uav/i })
    );
    expect(
      within(breakdown).getByText(/stopped vtol lift propellers/i)
    ).toBeVisible();
    expect(
      within(breakdown).getByText(/external gimbal \/ payload/i)
    ).toBeVisible();
  });

  test("renders interactive tail sizing calculator and switches between single cone and twin-boom presets", async () => {
    const user = userEvent.setup();
    renderRoute("/guides/aircraft-tail-sizing");

    expect(
      screen.getByRole("heading", {
        name: /interactive tail volume and optimum tail-arm calculator/i,
      })
    ).toBeVisible();
    expect(
      screen.getByRole("img", { name: /aft wetted area versus tail arm/i })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /twin-boom fixed-wing uav/i })
    );
    expect(
      screen.getByRole("button", { name: "Twin booms" })
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("renders interactive VTOL hover calculator and switches between survey and cargo presets", async () => {
    const user = userEvent.setup();
    renderRoute("/guides/vtol-uav-hover-sizing");

    expect(
      screen.getByRole("heading", {
        name: /interactive vtol uav hover power and disc-loading calculator/i,
      })
    ).toBeVisible();
    expect(
      screen.getByRole("img", {
        name: /electrical hover power versus rotor diameter/i,
      })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /heavy cargo vtol/i })
    );
    expect(screen.getByLabelText(/takeoff mass/i)).toHaveValue("22");
  });

  test("renders interactive stability calculator and flags aft-CG preset as unstable", async () => {
    const user = userEvent.setup();
    renderRoute("/guides/aircraft-static-and-dynamic-stability");

    expect(
      screen.getByRole("heading", {
        name: /interactive neutral point, static margin, and longitudinal modes calculator/i,
      })
    ).toBeVisible();
    expect(
      within(screen.getByLabelText(/flight stability summary/i)).getByText(
        /statically stable/i
      )
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: /aft-cg ga/i }));
    expect(
      within(screen.getByLabelText(/flight stability summary/i)).getByText(
        /statically unstable/i
      )
    ).toBeVisible();
  });
});
