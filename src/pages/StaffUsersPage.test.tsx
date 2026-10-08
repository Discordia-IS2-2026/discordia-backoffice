import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { StaffUsersPage } from "./StaffUsersPage";

const mockGet = vi.fn();
vi.mock("../lib/apiClient", () => ({
  apiClient: { get: (url: string, config?: unknown) => mockGet(url, config) },
}));

function userRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@test.com`,
    role: "user",
    status: "active",
    created_at: "2026-01-15T10:00:00Z",
    ...overrides,
  };
}

function page(data: unknown[], nextCursor: string | null = null, total?: number) {
  return { data, nextCursor, total: total ?? data.length };
}

function lastParams() {
  const calls = mockGet.mock.calls;
  const config = calls.length > 0 ? calls[calls.length - 1][1] : undefined;
  return (config as { params: Record<string, unknown> } | undefined)?.params ?? {};
}

describe("StaffUsersPage", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("carga el listado y muestra filas y total", async () => {
    mockGet.mockResolvedValue({
      data: page([userRow("1", { name: "Ana Perez" }), userRow("2", { name: "Beto Gomez" })]),
    });

    render(<StaffUsersPage />);

    expect(await screen.findByText("Ana Perez")).toBeInTheDocument();
    expect(screen.getByText("Beto Gomez")).toBeInTheDocument();
    expect(screen.getByText("2 usuarios encontrados")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith("/admin/users", expect.anything());
  });

  it("CA 1: busca por email o nombre y reenvía el término al endpoint", async () => {
    mockGet.mockResolvedValue({ data: page([]) });

    render(<StaffUsersPage />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByPlaceholderText("ana@discordia.com"), {
      target: { value: "ana@" },
    });
    fireEvent.click(screen.getByRole("button", { name: /buscar/i }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(lastParams().q).toBe("ana@");

    fireEvent.change(screen.getByPlaceholderText("ana@discordia.com"), {
      target: { value: "  gomez  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /buscar/i }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3));
    expect(lastParams().q).toBe("gomez");
  });

  it("CA 2: filtra por estado al cambiar el selector", async () => {
    mockGet.mockResolvedValue({ data: page([]) });

    render(<StaffUsersPage />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    expect(lastParams().status).toBeUndefined();

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "suspended" } });

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(lastParams().status).toBe("suspended");
    expect(lastParams().q).toBeUndefined();
  });

  it("muestra el estado vacío cuando no hay coincidencias", async () => {
    mockGet.mockResolvedValue({ data: page([]) });

    render(<StaffUsersPage />);

    expect(await screen.findByText("No se encontraron usuarios.")).toBeInTheDocument();
    expect(screen.getByText("0 usuarios encontrados")).toBeInTheDocument();
  });

  it("muestra el detalle del estado de cada usuario", async () => {
    mockGet.mockResolvedValue({
      data: page([
        userRow("1", { status: "active" }),
        userRow("2", { status: "suspended" }),
      ]),
    });

    render(<StaffUsersPage />);

    expect(await screen.findByText("Activo")).toBeInTheDocument();
    expect(screen.getByText("Suspendido")).toBeInTheDocument();
  });

  it("muestra el rol de cada usuario (Staff o Usuario)", async () => {
    mockGet.mockResolvedValue({
      data: page([
        userRow("1", { name: "Ana Perez", role: "staff" }),
        userRow("2", { name: "Beto Gomez", role: "user" }),
      ]),
    });

    render(<StaffUsersPage />);

    expect(await screen.findByText("Staff")).toBeInTheDocument();
    expect(screen.getByText("Usuario")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Rol" })).toBeInTheDocument();
  });

  it("ante un 403 explica que no hay permiso en lugar de crashear", async () => {
    mockGet.mockRejectedValue(
      Object.assign(new Error("forbidden"), { isAxiosError: true, response: { status: 403 } })
    );

    render(<StaffUsersPage />);

    expect(
      await screen.findByText("No tenés permiso para ver el listado de usuarios.")
    ).toBeInTheDocument();
  });

  it("ante un error de red muestra un mensaje genérico", async () => {
    mockGet.mockRejectedValue(Object.assign(new Error("boom"), { isAxiosError: true }));

    render(<StaffUsersPage />);

    expect(await screen.findByText("No se pudo cargar el listado de usuarios.")).toBeInTheDocument();
  });

  it("Cargar más pagina con el cursor y agrega filas sin duplicar", async () => {
    mockGet
      .mockResolvedValueOnce({
        data: page([userRow("1", { name: "Ana Perez" })], "cursor-2", 3),
      })
      .mockResolvedValueOnce({
        data: page([userRow("1"), userRow("2", { name: "Beto Gomez" })], null, 3),
      });

    const { container } = render(<StaffUsersPage />);
    await screen.findByText("Ana Perez");

    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(lastParams().cursor).toBe("cursor-2");

    expect(await screen.findByText("Beto Gomez")).toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /cargar más/i })).not.toBeInTheDocument();
  });
});
