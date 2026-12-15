import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { secureFetch } from "../Auth/authApi";
import SellerPortal from "./SellerPortal";

vi.mock("../Auth/authApi", () => ({
  secureFetch: vi.fn(),
}));

const response = (body, ok = true) => ({
  ok,
  status: ok ? 200 : 400,
  json: async () => body,
});

describe("SellerPortal", () => {
  afterEach(() => vi.clearAllMocks());

  it("formats a saved application status without runtime errors", async () => {
    secureFetch.mockResolvedValue(response({
      data: {
        status: "under_review",
        sellerType: "business",
        businessName: "Example Store",
      },
    }));

    render(<MemoryRouter><SellerPortal /></MemoryRouter>);

    expect(await screen.findByText("Under Review")).toBeInTheDocument();
    expect(screen.getByText("Your application is under review.")).toBeInTheDocument();
  });

  it("loads safely when the status is not a string", async () => {
    secureFetch.mockResolvedValue(response({ data: { status: 12 } }));

    render(<MemoryRouter><SellerPortal /></MemoryRouter>);

    await waitFor(() => expect(screen.queryByText("Loading application…")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Seller application" })).toBeInTheDocument();
  });

  it("shows a sign-in error from the application endpoint without crashing", async () => {
    secureFetch.mockResolvedValue(response({ message: "Please sign in." }, false));

    render(<MemoryRouter><SellerPortal /></MemoryRouter>);

    expect(await screen.findByRole("alert")).toHaveTextContent("Please sign in.");
  });
});
