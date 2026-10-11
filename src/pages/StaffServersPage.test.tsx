import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffServer } from "../lib/staffServersApi";
import { StaffServersPage } from "./StaffServersPage";

vi.mock("../lib/authContext", () => ({
  useAuth: () => ({ user: { name: "Ana", rol: "staff" }, logout: vi.fn() }),
}));

const mockList = vi.fn();
vi.mock("../lib/staffServersApi", () => ({
  listStaffServers: (...args: unknown[]) => mockList(...args),
}));

const server = (n: number, overrides: Partial<StaffServer> = {}): StaffServer => ({
  id: `id-${n}`,
  name: `Servidor ${n}`,
  iconUrl: null,
  ownerId: "owner",
  memberCount: n * 2,
  createdAt: `2026-10-0${n}T15:00:00.000Z`,
  status: "active",
  ...overrides,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <StaffServersPage />
    </MemoryRouter>
  );

describe("StaffServersPage", () => {
  beforeEach(() => {
    mockList.mockReset();
  });

  it("CA1: lista los servidores con nombre, cantidad de miembros y fecha de creación", async () => {
    mockList.mockResolvedValue({ data: [server(1), server(2, { memberCount: 1 })], nextCursor: null });
    renderPage();

    const rows = await screen.findAllByRole("row");
    // encabezado + 2 servidores
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("Servidor 1")).toBeInTheDocument();
    expect(within(rows[1]).getByText("2")).toBeInTheDocument();
    expect(within(rows[1]).getByText("01/10/2026")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Servidor 2")).toBeInTheDocument();
    expect(within(rows[2]).getByText("1")).toBeInTheDocument();
    expect(mockList).toHaveBeenCalledWith({ q: "", limit: 25 }, expect.any(AbortSignal));
    expect(screen.queryByRole("button", { name: /cargar más/i })).not.toBeInTheDocument();
  });

  it("CA2: la búsqueda vuelve a pedir el listado filtrado por nombre", async () => {
    mockList.mockResolvedValueOnce({ data: [server(1), server(2)], nextCursor: null });
    renderPage();
    await screen.findByText("Servidor 2");

    mockList.mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  serv 2 " } });

    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith({ q: "serv 2", limit: 25 }, expect.any(AbortSignal))
    );
    await waitFor(() => expect(screen.queryByText("Servidor 1")).not.toBeInTheDocument());
    expect(screen.getByText("Servidor 2")).toBeInTheDocument();
  });

  it("muestra un mensaje cuando la búsqueda no encuentra servidores", async () => {
    mockList.mockResolvedValueOnce({ data: [server(1)], nextCursor: null });
    renderPage();
    await screen.findByText("Servidor 1");

    mockList.mockResolvedValueOnce({ data: [], nextCursor: null });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });

    expect(await screen.findByText(/ningún servidor coincide con "zzz"/i)).toBeInTheDocument();
  });

  it("carga la página siguiente con el cursor y la agrega al listado", async () => {
    mockList.mockResolvedValueOnce({ data: [server(1)], nextCursor: "cursor-1" });
    renderPage();
    await screen.findByText("Servidor 1");

    mockList.mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));

    expect(await screen.findByText("Servidor 2")).toBeInTheDocument();
    expect(screen.getByText("Servidor 1")).toBeInTheDocument();
    expect(mockList).toHaveBeenLastCalledWith({ q: "", cursor: "cursor-1", limit: 25 });
    expect(screen.queryByRole("button", { name: /cargar más/i })).not.toBeInTheDocument();
  });

  it("muestra un error si el listado falla", async () => {
    mockList.mockRejectedValue(new Error("403"));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo cargar/i);
  });

  it("muestra el ícono del servidor o su inicial", async () => {
    mockList.mockResolvedValue({
      data: [server(1, { iconUrl: "https://media.test/1.png" }), server(2, { name: "beta" })],
      nextCursor: null,
    });
    const { container } = renderPage();
    await screen.findByText("beta");

    expect(container.querySelector('img[src="https://media.test/1.png"]')).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });
});
