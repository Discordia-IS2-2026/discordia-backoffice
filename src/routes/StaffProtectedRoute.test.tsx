import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StaffProtectedRoute } from "./StaffProtectedRoute";

const mockUseAuth = vi.fn();
vi.mock("../lib/authContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function renderStaffRoute() {
  return render(
    <MemoryRouter initialEntries={["/staff"]}>
      <Routes>
        <Route path="/login" element={<p>pantalla de login</p>} />
        <Route path="/unauthorized" element={<p>sin permisos</p>} />
        <Route
          path="/staff"
          element={
            <StaffProtectedRoute>
              <p>panel de staff</p>
            </StaffProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("StaffProtectedRoute", () => {
  it("redirige a /login si no hay sesión activa", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    renderStaffRoute();

    expect(screen.getByText("pantalla de login")).toBeInTheDocument();
  });

  it("redirige a /unauthorized si el usuario no tiene rol staff", () => {
    mockUseAuth.mockReturnValue({ user: { id: "1", rol: "user" }, loading: false });
    renderStaffRoute();

    expect(screen.getByText("sin permisos")).toBeInTheDocument();
  });

  it("muestra el panel si el usuario tiene rol staff", () => {
    mockUseAuth.mockReturnValue({ user: { id: "1", rol: "staff" }, loading: false });
    renderStaffRoute();

    expect(screen.getByText("panel de staff")).toBeInTheDocument();
  });
});
