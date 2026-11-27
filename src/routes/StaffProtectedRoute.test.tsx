import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StaffProtectedRoute } from "./StaffProtectedRoute";

const mockUseAuth = vi.fn();
vi.mock("../lib/authContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function renderStaffRoute(path = "/staff") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        {["/staff/users/:userId/dossier", "/staff/servers/:serverId/dossier"].map(path => <Route key={path} path={path} element={<StaffProtectedRoute><p>expediente privado</p></StaffProtectedRoute>} />)}
        <Route path="/login" element={<p>pantalla de login</p>} />
        <Route path="/unauthorized" element={<p>sin permisos</p>} />
        <Route
          path="/staff"
          element={
            <StaffProtectedRoute>
              <p>panel de moderación</p>
            </StaffProtectedRoute>
          }
        />
        <Route
          path="/staff/metrics"
          element={
            <StaffProtectedRoute>
              <p>métricas privadas</p>
            </StaffProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("StaffProtectedRoute", () => {
  it.each(["/staff/users/user-1/dossier", "/staff/servers/server-1/dossier"])("CA3: impide abrir %s sin rol staff", (path) => {
    mockUseAuth.mockReturnValue({ user: { id: "user", rol: "user" }, loading: false });
    renderStaffRoute(path);
    expect(screen.getByText("sin permisos")).toBeInTheDocument();
    expect(screen.queryByText("expediente privado")).not.toBeInTheDocument();
  });

  it("muestra la carga de sesión sin exponer el panel antes de verificar permisos", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true });
    renderStaffRoute();

    expect(screen.getByRole("status")).toHaveTextContent("Cargando sesión");
    expect(screen.queryByText("panel de moderación")).not.toBeInTheDocument();
    expect(screen.queryByText("pantalla de login")).not.toBeInTheDocument();
  });

  it("redirige a /login si no hay sesión activa", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    renderStaffRoute();

    expect(screen.getByText("pantalla de login")).toBeInTheDocument();
  });

  it("redirige a /unauthorized si el usuario no tiene rol de moderador", () => {
    mockUseAuth.mockReturnValue({ user: { id: "1", rol: "user" }, loading: false });
    renderStaffRoute();

    expect(screen.getByText("sin permisos")).toBeInTheDocument();
  });

  it("muestra el panel si el usuario tiene rol de moderador", () => {
    mockUseAuth.mockReturnValue({ user: { id: "1", rol: "staff" }, loading: false });
    renderStaffRoute();

    expect(screen.getByText("panel de moderación")).toBeInTheDocument();
  });

  it("impide abrir la ruta de métricas a un usuario sin rol staff", () => {
    mockUseAuth.mockReturnValue({ user: { id: "1", rol: "user" }, loading: false });
    renderStaffRoute("/staff/metrics");

    expect(screen.getByText("sin permisos")).toBeInTheDocument();
    expect(screen.queryByText("métricas privadas")).not.toBeInTheDocument();
  });
});
