import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@testing-library/jest-dom/vitest";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";

describe("Krikbuzz Live shell", () => {
  it("renders navigation and match centre", () => {
    render(<MemoryRouter><AuthProvider><App /></AuthProvider></MemoryRouter>);
    expect(screen.getAllByText(/Krikbuzz/i).length).toBeGreaterThan(0);
  });
});
