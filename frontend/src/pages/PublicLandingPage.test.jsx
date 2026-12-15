import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PublicLandingPage from "./PublicLandingPage";

vi.mock("../Auth/authApi", () => ({
  BACKEND_URL: "http://localhost:5000",
  hasAuthenticatedTab: () => true,
}));

const catalogResponse = {
  ok: true,
  json: async () => ({ data: [], categories: [], settings: {} }),
};

function renderLandingPage() {
  return render(<MemoryRouter><PublicLandingPage /></MemoryRouter>);
}

describe("PublicLandingPage mobile navigation", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(catalogResponse));
  });

  afterEach(() => {
    document.body.style.overflow = "";
    vi.unstubAllGlobals();
  });

  it("opens the drawer, exposes the requested destinations, and closes with Escape", async () => {
    renderLandingPage();
    const openButton = screen.getByRole("button", { name: "Open marketplace navigation" });
    fireEvent.click(openButton);

    const drawer = await screen.findByRole("dialog", { name: "Marketplace navigation" });
    const backdrop = drawer.parentElement;
    expect(await screen.findByRole("link", { name: /Home/ })).toHaveAttribute("href", "#home");
    expect(screen.getByRole("link", { name: /Shop Products/ })).toHaveAttribute("href", "#public-catalog");
    expect(screen.getByRole("link", { name: /All Categories/ })).toHaveAttribute("href", "#categories");
    expect(screen.getByRole("link", { name: /Stores & Supermarkets/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Trade Partners$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Wishlist/ })).toHaveAttribute("href", "/buyer?view=wishlist");
    expect(screen.getByRole("link", { name: /My Shopping Cart/ })).toHaveAttribute("href", "/buyer?view=cart");
    expect(screen.getByRole("link", { name: /My Account/ })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /^Seller PortalBusiness Sellers & Trade Partners$/ })).toHaveAttribute("href", "/seller-portal");
    expect(screen.getByRole("link", { name: /Become a Seller \/ Trade Partner/ })).toHaveAttribute("href", "/seller-portal");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(backdrop).toHaveAttribute("aria-hidden", "true"));
    expect(document.body.style.overflow).toBe("");
  });

  it("closes when the user clicks outside the drawer or selects a navigation link", async () => {
    renderLandingPage();
    fireEvent.click(screen.getByRole("button", { name: "Open marketplace navigation" }));
    const drawer = await screen.findByRole("dialog", { name: "Marketplace navigation" });
    const backdrop = drawer.parentElement;
    fireEvent.mouseDown(backdrop);
    await waitFor(() => expect(backdrop).toHaveAttribute("aria-hidden", "true"));

    fireEvent.click(screen.getByRole("button", { name: "Open marketplace navigation" }));
    const reopenedDrawer = await screen.findByRole("dialog", { name: "Marketplace navigation" });
    fireEvent.click(screen.getByRole("link", { name: /Shop Products/ }));
    await waitFor(() => expect(reopenedDrawer.parentElement).toHaveAttribute("aria-hidden", "true"));
  });
});

describe("PublicLandingPage marketplace settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders admin-configured marketplace branding and hero copy", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [],
        categories: [],
        settings: {
          marketplaceName: "Huduma Select",
          homeBannerTitle: "Shop with confidence",
          homeBannerDescription: "Curated products from the Huduma marketplace.",
        },
      }),
    }));

    renderLandingPage();

    expect(await screen.findByRole("heading", { name: "Shop with confidence" })).toBeInTheDocument();
    expect(screen.getByText("Curated products from the Huduma marketplace.")).toBeInTheDocument();
    expect(screen.getAllByText("Huduma Select").length).toBeGreaterThan(0);
  });

  it("renders enabled banners and homepage sections in configured order", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [],
        categories: [{ name: "Home", visible: true, image: "" }],
        featuredProducts: [],
        newArrivals: [],
        promotionalProducts: [],
        settings: {
          marketplaceName: "Huduma Select",
          homeBanners: [
            {
              _id: "banner-visible",
              title: "Live campaign",
              description: "A real CMS banner.",
              imageUrl: "/uploads/banner.webp",
              buttonLabel: "Browse",
              destination: "#public-catalog",
              visible: true,
              displayOrder: 1,
            },
            {
              _id: "banner-hidden",
              title: "Hidden campaign",
              description: "This banner is disabled.",
              imageUrl: "/uploads/hidden.webp",
              buttonLabel: "Hidden CTA",
              destination: "/register",
              visible: false,
              displayOrder: 2,
            },
          ],
          homeSections: [
            { key: "catalog", title: "Shop everything", visible: true, displayOrder: 20 },
            { key: "categories", title: "Browse rooms", visible: true, displayOrder: 10 },
            { key: "trust-strip", title: "Trust disabled", visible: false, displayOrder: 30 },
          ],
        },
      }),
    }));

    renderLandingPage();

    expect(await screen.findByRole("heading", { name: "Live campaign" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Hidden campaign" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse" })).toHaveAttribute("href", "/#public-catalog");
    const categoriesHeading = screen.getByRole("heading", { name: "Browse rooms" });
    const catalogHeading = screen.getByRole("heading", { name: "Shop everything" });
    expect(Boolean(categoriesHeading.compareDocumentPosition(catalogHeading) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(screen.queryByText("Availability you can see")).not.toBeInTheDocument();
  });
});

describe("PublicLandingPage search experience", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses live catalog data in the hero and submits the existing search query", async () => {
    const products = [
      {
        _id: "listing-1",
        name: "Ceramic table lamp",
        category: "Home",
        price: 650,
        image: "/uploads/lamp.webp",
      },
      {
        _id: "listing-2",
        name: "Woven market tote",
        category: "Accessories",
        price: 420,
        image: "/uploads/tote.webp",
      },
    ];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: products,
        featuredProducts: [products[0]],
        newArrivals: [products[1]],
        categories: [{ name: "Home", visible: true, image: "" }],
        settings: {},
      }),
    });
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      renderLandingPage();

      expect(await screen.findByRole("status", { name: "2 live listings loaded" })).toBeInTheDocument();
      expect(document.querySelectorAll(".public-hero-tile")).toHaveLength(2);
      expect(screen.getByRole("link", { name: /Browse categories/ })).toHaveAttribute("href", "#categories");

      fireEvent.change(screen.getByRole("searchbox", { name: "Search products and services" }), {
        target: { value: "woven market tote" },
      });
      fireEvent.submit(screen.getByRole("search"));

      await waitFor(() => {
        expect(fetchMock).toHaveBeenLastCalledWith(
          "http://localhost:5000/api/public/catalog?limit=12&q=woven+market+tote",
        );
      });
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth" });
    } finally {
      if (originalScrollIntoView) {
        Object.defineProperty(Element.prototype, "scrollIntoView", {
          configurable: true,
          value: originalScrollIntoView,
        });
      } else {
        delete Element.prototype.scrollIntoView;
      }
    }
  });
});
