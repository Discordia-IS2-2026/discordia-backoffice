import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { StaffHomePage } from "./StaffHomePage";

const mockUseAuth = vi.fn();
vi.mock("../lib/authContext", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../lib/apiClient", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: {} }) },
}));

describe("StaffHomePage", () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({
      user: { id: "uuid-no-legible", name: "Ana Perez", email: "ana@discordia.com", rol: "staff" },
      logout: vi.fn(),
    });
  });

  it("BUG corregido: muestra el nombre del usuario, no el id crudo", async () => {
    render(<StaffHomePage />);

    expect(screen.getByText(/ana perez/i)).toBeInTheDocument();
    expect(screen.queryByText("uuid-no-legible")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/verificando|ok|denegado/i)).toBeInTheDocument());
  });

  it("muestra el email junto al nombre", async () => {
    render(<StaffHomePage />);
    expect(screen.getByText(/ana@discordia\.com/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/verificando|ok|denegado/i)).toBeInTheDocument());
  });

  it('el boton de logout llama a logout()', async () => {
    const logoutMock = vi.fn();
    mockUseAuth.mockReturnValue({
      user: { id: "1", name: "Ana", email: "a@a.com", rol: "staff" },
      logout: logoutMock,
    });

    render(<StaffHomePage />);
    screen.getByRole("button", { name: /cerrar sesión/i }).click();

    await waitFor(() => expect(logoutMock).toHaveBeenCalled());
  });
});
