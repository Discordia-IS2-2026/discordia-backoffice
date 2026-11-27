import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffServer } from "../lib/staffServersApi";
import { StaffServersPage } from "./StaffServersPage";

vi.mock("../lib/authContext", () => ({
  useAuth: () => ({ user: { name: "Ana", rol: "staff" }, logout: vi.fn() }),
}));

const mockList = vi.fn();
const mockSuspend = vi.fn();
const mockReactivate = vi.fn();
const mockHistory = vi.fn();
const mockDelete = vi.fn();
vi.mock("../lib/staffServersApi", () => ({
  deleteStaffServer: (...args: unknown[]) => mockDelete(...args),
  listStaffServers: (...args: unknown[]) => mockList(...args),
  suspendStaffServer: (...args: unknown[]) => mockSuspend(...args),
  reactivateStaffServer: (...args: unknown[]) => mockReactivate(...args),
  listStaffServerSuspensions: (...args: unknown[]) => mockHistory(...args),
}));

const suspension = {
  id: "suspension-1",
  reason: "Denuncia por spam",
  suspendedBy: "staff-0000-aaaa",
  suspendedAt: "2026-10-16T12:00:00.000Z",
  reactivatedBy: null,
  reactivatedAt: null,
};

const axiosError = (status: number, detail: string) =>
  Object.assign(new Error(detail), {
    isAxiosError: true,
    response: { status, data: { detail } },
  });

const server = (
  n: number,
  overrides: Partial<StaffServer> = {},
): StaffServer => ({
  id: `id-${n}`,
  name: `Servidor ${n}`,
  iconUrl: null,
  ownerId: "owner",
  memberCount: n * 2,
  createdAt: `2026-10-0${n}T15:00:00.000Z`,
  status: "active",
  suspension: null,
  ...overrides,
});

const suspended = (n: number): StaffServer =>
  server(n, { status: "suspended", suspension });

const renderPage = () =>
  render(
    <MemoryRouter>
      <StaffServersPage />
    </MemoryRouter>,
  );

describe("StaffServersPage", () => {
  beforeEach(() => {
    mockList.mockReset();
    mockSuspend.mockReset();
    mockReactivate.mockReset();
    mockHistory.mockReset();
    mockDelete.mockReset();
  });

  it("actualiza las páginas visibles y mantiene el formulario de moderación mientras está abierto", async () => {
    mockList
      .mockResolvedValueOnce({ data: [server(1)], nextCursor: "next" })
      .mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    renderPage();
    await screen.findByText("Servidor 1");
    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));
    await screen.findByText("Servidor 2");
    mockList
      .mockResolvedValueOnce({
        data: [server(1, { memberCount: 99 })],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
    expect(await screen.findByText("99")).toBeInTheDocument();
    expect(screen.getByText("Servidor 2")).toBeInTheDocument();
    const row = screen.getByText("Servidor 2").closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /suspender/i }));
    const reason = screen.getByRole("textbox", { name: /motivo/i });
    fireEvent.change(reason, { target: { value: "Investigación en curso" } });
    expect(
      screen.getByRole("button", { name: "Actualizar ahora" }),
    ).toBeDisabled();
    fireEvent.focus(window);
    expect(reason).toHaveValue("Investigación en curso");
    expect(mockList).toHaveBeenCalledTimes(4);
  });

  it("CA1: lista los servidores con nombre, cantidad de miembros y fecha de creación", async () => {
    mockList.mockResolvedValue({
      data: [server(1), server(2, { memberCount: 1 })],
      nextCursor: null,
    });
    renderPage();

    const rows = await screen.findAllByRole("row");
    // encabezado + 2 servidores
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("Servidor 1")).toBeInTheDocument();
    expect(within(rows[1]).getByRole("link", { name: "Servidor 1" })).toHaveAttribute("href", "/staff/servers/id-1/dossier");
    expect(within(rows[1]).getByText("2")).toBeInTheDocument();
    expect(within(rows[1]).getByText("01/10/2026")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Servidor 2")).toBeInTheDocument();
    expect(within(rows[2]).getByText("1")).toBeInTheDocument();
    expect(mockList).toHaveBeenCalledWith(
      { q: "", status: "", limit: 25 },
      expect.any(AbortSignal),
    );
    expect(
      screen.queryByRole("button", { name: /cargar más/i }),
    ).not.toBeInTheDocument();
  });

  it("CA2: la búsqueda vuelve a pedir el listado filtrado por nombre", async () => {
    mockList.mockResolvedValueOnce({
      data: [server(1), server(2)],
      nextCursor: null,
    });
    renderPage();
    await screen.findByText("Servidor 2");

    mockList.mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "  serv 2 " },
    });

    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        { q: "serv 2", status: "", limit: 25 },
        expect.any(AbortSignal),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByText("Servidor 1")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Servidor 2")).toBeInTheDocument();
  });

  it("muestra un mensaje cuando la búsqueda no encuentra servidores", async () => {
    mockList.mockResolvedValueOnce({ data: [server(1)], nextCursor: null });
    renderPage();
    await screen.findByText("Servidor 1");

    mockList.mockResolvedValueOnce({ data: [], nextCursor: null });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "zzz" },
    });

    expect(
      await screen.findByText(/ningún servidor coincide con "zzz"/i),
    ).toBeInTheDocument();
  });

  it("carga la página siguiente con el cursor y la agrega al listado", async () => {
    mockList.mockResolvedValueOnce({
      data: [server(1)],
      nextCursor: "cursor-1",
    });
    renderPage();
    await screen.findByText("Servidor 1");

    mockList.mockResolvedValueOnce({ data: [server(2)], nextCursor: null });
    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));

    expect(await screen.findByText("Servidor 2")).toBeInTheDocument();
    expect(screen.getByText("Servidor 1")).toBeInTheDocument();
    expect(mockList).toHaveBeenLastCalledWith({
      q: "",
      status: "",
      cursor: "cursor-1",
      limit: 25,
    });
    expect(
      screen.queryByRole("button", { name: /cargar más/i }),
    ).not.toBeInTheDocument();
  });

  it("muestra un error si el listado falla", async () => {
    mockList.mockRejectedValue(new Error("403"));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no se pudo cargar/i,
    );
  });

  it("muestra el ícono del servidor o su inicial", async () => {
    mockList.mockResolvedValue({
      data: [
        server(1, { iconUrl: "https://media.test/1.png" }),
        server(2, { name: "beta" }),
      ],
      nextCursor: null,
    });
    const { container } = renderPage();
    await screen.findByText("beta");

    expect(
      container.querySelector('img[src="https://media.test/1.png"]'),
    ).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("muestra el estado real de cada servidor con el motivo de la suspensión", async () => {
    mockList.mockResolvedValue({
      data: [server(1), suspended(2)],
      nextCursor: null,
    });
    renderPage();

    const rows = await screen.findAllByRole("row");
    expect(within(rows[1]).getByText("Activo")).toBeInTheDocument();
    expect(
      within(rows[1]).getByRole("button", { name: "Suspender" }),
    ).toBeInTheDocument();
    expect(within(rows[2]).getByText("Suspendido")).toHaveAttribute(
      "title",
      "Denuncia por spam",
    );
    expect(
      within(rows[2]).getByRole("button", { name: "Reactivar" }),
    ).toBeInTheDocument();
  });

  it("filtra por estado", async () => {
    mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
    renderPage();
    await screen.findByText("Servidor 1");

    fireEvent.change(
      screen.getByRole("combobox", { name: /filtrar por estado/i }),
      {
        target: { value: "suspended" },
      },
    );

    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        { q: "", status: "suspended", limit: 25 },
        expect.any(AbortSignal),
      ),
    );
  });

  describe("suspensión (CA 1)", () => {
    it("pide confirmación y no llama a la API si el motivo está vacío", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Suspender" }));

      const dialog = screen.getByRole("dialog");
      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "   " },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: /confirmar suspensión/i }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        /motivo es obligatorio/i,
      );
      expect(mockSuspend).not.toHaveBeenCalled();
    });

    it("cancelar cierra el modal sin suspender", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Suspender" }));
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mockSuspend).not.toHaveBeenCalled();
    });

    it("suspende con el motivo y actualiza la fila con lo que devuelve el backend", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockSuspend.mockResolvedValue(suspended(1));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Suspender" }));

      const dialog = screen.getByRole("dialog");
      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "  Denuncia por spam  " },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: /confirmar suspensión/i }),
      );

      expect(await screen.findByText(/quedó suspendido/i)).toBeInTheDocument();
      expect(mockSuspend).toHaveBeenCalledWith("id-1", "Denuncia por spam");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const row = screen.getAllByRole("row")[1];
      expect(within(row).getByText("Suspendido")).toBeInTheDocument();
      expect(
        within(row).getByRole("button", { name: "Reactivar" }),
      ).toBeInTheDocument();
    });

    it("muestra el error del backend sin cerrar el modal (409)", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockSuspend.mockRejectedValue(
        axiosError(409, "server is already suspended"),
      );
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Suspender" }));

      const dialog = screen.getByRole("dialog");
      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "motivo" },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: /confirmar suspensión/i }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        /ya estaba suspendido/i,
      );
    });

    it("explica un 403 en lugar de fallar en silencio", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockSuspend.mockRejectedValue(axiosError(403, "staff role required"));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Suspender" }));

      const dialog = screen.getByRole("dialog");
      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "motivo" },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: /confirmar suspensión/i }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        /no tenés permiso/i,
      );
    });
  });

  describe("reactivación (CA 2)", () => {
    it("muestra el motivo, reactiva y vuelve a dejar el servidor activo", async () => {
      mockList.mockResolvedValue({ data: [suspended(1)], nextCursor: null });
      mockReactivate.mockResolvedValue(server(1));
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Reactivar" }));

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Denuncia por spam")).toBeInTheDocument();
      fireEvent.click(
        within(dialog).getByRole("button", { name: /confirmar reactivación/i }),
      );

      expect(await screen.findByText(/fue reactivado/i)).toBeInTheDocument();
      expect(mockReactivate).toHaveBeenCalledWith("id-1");
      const row = screen.getAllByRole("row")[1];
      expect(within(row).getByText("Activo")).toBeInTheDocument();
      expect(
        within(row).getByRole("button", { name: "Suspender" }),
      ).toBeInTheDocument();
    });

    it("informa si el servidor ya no estaba suspendido (409)", async () => {
      mockList.mockResolvedValue({ data: [suspended(1)], nextCursor: null });
      mockReactivate.mockRejectedValue(
        axiosError(409, "server is not suspended"),
      );
      renderPage();
      fireEvent.click(await screen.findByRole("button", { name: "Reactivar" }));
      fireEvent.click(
        screen.getByRole("button", { name: /confirmar reactivación/i }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /no estaba suspendido/i,
      );
    });
  });

  describe("historial (P6)", () => {
    it("lista las suspensiones del servidor, la vigente marcada", async () => {
      mockList.mockResolvedValue({ data: [suspended(1)], nextCursor: null });
      mockHistory.mockResolvedValue([
        suspension,
        {
          ...suspension,
          id: "suspension-0",
          reason: "Denuncia anterior",
          reactivatedBy: "staff-1111-bbbb",
          reactivatedAt: "2026-10-10T12:00:00.000Z",
        },
      ]);
      renderPage();
      fireEvent.click(
        await screen.findByRole("button", { name: "Historial de Servidor 1" }),
      );

      const dialog = screen.getByRole("dialog");
      const entries = await within(dialog).findAllByRole("listitem");
      expect(entries).toHaveLength(2);
      expect(
        within(entries[0]).getByText("Denuncia por spam"),
      ).toBeInTheDocument();
      expect(within(entries[0]).getByText("Vigente")).toBeInTheDocument();
      expect(
        within(entries[1]).getByText(/reactivado el/i),
      ).toBeInTheDocument();
      expect(mockHistory).toHaveBeenCalledWith("id-1", expect.any(AbortSignal));

      fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("indica cuando el servidor nunca fue suspendido", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockHistory.mockResolvedValue([]);
      renderPage();
      fireEvent.click(
        await screen.findByRole("button", { name: "Historial de Servidor 1" }),
      );

      expect(
        await screen.findByText(/nunca fue suspendido/i),
      ).toBeInTheDocument();
    });
  });
  describe("eliminar servidor", () => {
    const openDeleteModal = async (name = "Servidor 1") => {
      fireEvent.click(
        await screen.findByRole("button", { name: `Eliminar ${name}` }),
      );
      return screen.getByRole("dialog", { name: "Eliminar servidor" });
    };
    const fill = (
      dialog: HTMLElement,
      reason: string,
      confirmation: string,
    ) => {
      fireEvent.change(
        within(dialog).getByLabelText("Motivo de la eliminación"),
        {
          target: { value: reason },
        },
      );
      fireEvent.change(within(dialog).getByLabelText(/para confirmar/), {
        target: { value: confirmation },
      });
    };

    it("CA1: confirma con motivo y nombre exacto, borra y saca la fila", async () => {
      mockList.mockResolvedValue({
        data: [server(1), server(2)],
        nextCursor: null,
      });
      mockDelete.mockResolvedValue(undefined);
      renderPage();

      const dialog = await openDeleteModal();
      expect(within(dialog).getByText(/permanente/)).toBeInTheDocument();
      const submit = within(dialog).getByRole("button", {
        name: "Eliminar para siempre",
      });

      // El botón queda deshabilitado hasta escribir el nombre exacto.
      fill(dialog, "Incumple los términos", "servidor 1");
      expect(submit).toBeDisabled();
      fill(dialog, "  Incumple los términos  ", "Servidor 1");
      expect(submit).toBeEnabled();
      fireEvent.click(submit);

      await waitFor(() =>
        expect(mockDelete).toHaveBeenCalledWith(
          "id-1",
          "Incumple los términos",
          "Servidor 1",
        ),
      );
      expect(
        await screen.findByText(
          "El servidor Servidor 1 fue eliminado permanentemente.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText("Servidor 1")).not.toBeInTheDocument();
      expect(screen.getByText("Servidor 2")).toBeInTheDocument();
    });

    it("el motivo es obligatorio y no se llama al backend", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      renderPage();

      const dialog = await openDeleteModal();
      fill(dialog, "   ", "Servidor 1");
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Eliminar para siempre" }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "El motivo es obligatorio.",
      );
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it("también se puede eliminar un servidor suspendido", async () => {
      mockList.mockResolvedValue({ data: [suspended(1)], nextCursor: null });
      mockDelete.mockResolvedValue(undefined);
      renderPage();

      const dialog = await openDeleteModal();
      fill(dialog, "Denuncia confirmada", "Servidor 1");
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Eliminar para siempre" }),
      );

      await waitFor(() =>
        expect(mockDelete).toHaveBeenCalledWith(
          "id-1",
          "Denuncia confirmada",
          "Servidor 1",
        ),
      );
      expect(
        await screen.findByText(/fue eliminado permanentemente/),
      ).toBeInTheDocument();
    });

    it("CA2: un 403 del backend se muestra y la fila se queda", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockDelete.mockRejectedValue(axiosError(403, "staff role required"));
      renderPage();

      const dialog = await openDeleteModal();
      fill(dialog, "spam", "Servidor 1");
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Eliminar para siempre" }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "No tenés permiso para realizar esta acción.",
      );
      expect(screen.getAllByText("Servidor 1").length).toBeGreaterThan(0);
    });

    it("un 404 (ya lo borró otro staff) avisa y saca la fila", async () => {
      mockList.mockResolvedValue({ data: [server(1)], nextCursor: null });
      mockDelete.mockRejectedValue(axiosError(404, "server not found"));
      renderPage();

      const dialog = await openDeleteModal();
      fill(dialog, "spam", "Servidor 1");
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Eliminar para siempre" }),
      );

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "El servidor ya no existe.",
      );
      expect(
        screen.queryByRole("row", { name: /Servidor 1/ }),
      ).not.toBeInTheDocument();
    });
  });
});
