import {
  render as rtlRender,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { StaffUsersPage } from "./StaffUsersPage";

// La pantalla usa StaffLayout, que tiene links de navegación y necesita un router.
const render = (ui: ReactElement) =>
  rtlRender(<MemoryRouter>{ui}</MemoryRouter>);

const mockGet = vi.fn();
const mockPost = vi.fn();
vi.mock("../lib/apiClient", () => ({
  apiClient: {
    get: (url: string, config?: unknown) => mockGet(url, config),
    post: (url: string, body?: unknown) => mockPost(url, body),
  },
}));

const mockUseAuth = vi.fn();
vi.mock("../lib/authContext", () => ({
  useAuth: () => mockUseAuth(),
}));

function currentStaff(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      id: "staff-1",
      name: "Staff Logueado",
      email: "staff@test.com",
      rol: "staff",
    },
    login: vi.fn(),
    logout: vi.fn(),
    loading: false,
    ...overrides,
  };
}

function axiosError(status: number, detail?: string) {
  return Object.assign(new Error("request failed"), {
    isAxiosError: true,
    response: { status, data: detail ? { detail } : {} },
  });
}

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

function page(
  data: unknown[],
  nextCursor: string | null = null,
  total?: number,
) {
  return { data, nextCursor, total: total ?? data.length };
}

function lastParams() {
  const calls = mockGet.mock.calls;
  const config = calls.length > 0 ? calls[calls.length - 1][1] : undefined;
  return (
    (config as { params: Record<string, unknown> } | undefined)?.params ?? {}
  );
}

describe("StaffUsersPage", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockUseAuth.mockReset();
    mockUseAuth.mockReturnValue(currentStaff());
  });

  it("actualiza todas las páginas cargadas sin perder filas ni el texto de búsqueda", async () => {
    mockGet
      .mockResolvedValueOnce({ data: page([userRow("1")], "next", 2) })
      .mockResolvedValueOnce({ data: page([userRow("2")], null, 2) });
    render(<StaffUsersPage />);
    await screen.findByText("User 1");
    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));
    await screen.findByText("User 2");
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "borrador sin enviar" },
    });
    mockGet
      .mockResolvedValueOnce({
        data: page([userRow("1", { status: "suspended" })], "next", 2),
      })
      .mockResolvedValueOnce({ data: page([userRow("2")], null, 2) });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
    expect(await screen.findByText("Suspendido")).toBeInTheDocument();
    expect(screen.getByText("User 2")).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("borrador sin enviar");
    expect(mockGet.mock.calls[3][1].params.cursor).toBe("next");
  });

  it("carga el listado y muestra filas y total", async () => {
    mockGet.mockResolvedValue({
      data: page([
        userRow("1", { name: "Ana Perez" }),
        userRow("2", { name: "Beto Gomez" }),
      ]),
    });

    render(<StaffUsersPage />);

    expect(await screen.findByText("Ana Perez")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ana Perez" })).toHaveAttribute(
      "href",
      "/staff/users/1/dossier",
    );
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

    fireEvent.change(screen.getByLabelText("Estado"), {
      target: { value: "suspended" },
    });

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(lastParams().status).toBe("suspended");
    expect(lastParams().q).toBeUndefined();
  });

  it("muestra el estado vacío cuando no hay coincidencias", async () => {
    mockGet.mockResolvedValue({ data: page([]) });

    render(<StaffUsersPage />);

    expect(
      await screen.findByText("No se encontraron usuarios."),
    ).toBeInTheDocument();
    expect(screen.getByText("0 usuarios encontrados")).toBeInTheDocument();
  });

  it("conserva la tabla y el scroll al agregar nombres y correos largos", async () => {
    const longName = "Nombre muy largo ".repeat(20);
    const longEmail = `${"correo-muy-largo-".repeat(20)}@test.com`;
    mockGet
      .mockResolvedValueOnce({ data: page([userRow("first", { name: "Ana" })], "next") })
      .mockResolvedValueOnce({ data: page([userRow("long", { name: longName, email: longEmail })]) });
    render(<StaffUsersPage />);
    const firstRow = (await screen.findByRole("link", { name: "Ana" })).closest("tr");
    const table = screen.getByRole("table");
    const scroll = table.parentElement!;
    expect(table).toHaveClass("staff-users-list");
    expect(table.querySelectorAll("colgroup col")).toHaveLength(6);
    expect(table.querySelector("colgroup col:last-child")).toHaveClass("staff-users-col-actions");
    scroll.scrollLeft = 200;
    fireEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    const name = await screen.findByRole("link", { name: longName.trim() });
    expect(name).toHaveAttribute("title", longName);
    expect(name).toHaveClass("staff-users-truncate");
    expect(screen.getByText(longEmail)).toHaveAttribute("title", longEmail);
    expect(screen.getByText(longEmail)).toHaveClass("staff-users-truncate");
    expect(screen.getByRole("table")).toBe(table);
    expect(screen.getByRole("link", { name: "Ana" }).closest("tr")).toBe(firstRow);
    expect(scroll.scrollLeft).toBe(200);
    expect(within(firstRow!).getByRole("button", { name: "Ajustar puntos" })).toBeEnabled();
  });

  it("muestra el tooltip de cuenta propia fuera del contenedor con scroll", async () => {
    mockGet.mockResolvedValue({ data: page([userRow("staff-1", { name: "Yo", role: "staff" })]) });
    render(<StaffUsersPage />);
    const own = await screen.findByText("Cuenta propia");
    fireEvent.focus(own);
    const tooltip = screen.getByRole("tooltip");
    expect(screen.getByRole("table").parentElement).not.toContainElement(tooltip);
    expect(own).toHaveAccessibleDescription("No puedes suspender tu propia cuenta ni modificar tus propios puntos");
    fireEvent.keyDown(own, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.mouseEnter(own);
    expect(screen.getByRole("tooltip")).toBeVisible();
    fireEvent.scroll(window);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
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

  it("muestra el rol de cada usuario (Moderador o Usuario)", async () => {
    mockGet.mockResolvedValue({
      data: page([
        userRow("1", { name: "Ana Perez", role: "staff" }),
        userRow("2", { name: "Beto Gomez", role: "user" }),
      ]),
    });

    render(<StaffUsersPage />);

    expect(await screen.findByText("Moderador")).toBeInTheDocument();
    expect(screen.getByText("Usuario")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Rol" }),
    ).toBeInTheDocument();
  });

  it("ante un 403 explica que no hay permiso en lugar de crashear", async () => {
    mockGet.mockRejectedValue(
      Object.assign(new Error("forbidden"), {
        isAxiosError: true,
        response: { status: 403 },
      }),
    );

    render(<StaffUsersPage />);

    expect(
      await screen.findByText(
        "No tienes permiso para ver el listado de usuarios.",
      ),
    ).toBeInTheDocument();
  });

  it("ante un error de red muestra un mensaje genérico", async () => {
    mockGet.mockRejectedValue(
      Object.assign(new Error("boom"), { isAxiosError: true }),
    );

    render(<StaffUsersPage />);

    expect(
      await screen.findByText("No se pudo cargar el listado de usuarios."),
    ).toBeInTheDocument();
  });

  it("Cargar más pagina con el cursor y agrega filas sin duplicar", async () => {
    mockGet
      .mockResolvedValueOnce({
        data: page([userRow("1", { name: "Ana Perez" })], "cursor-2", 3),
      })
      .mockResolvedValueOnce({
        data: page(
          [userRow("1"), userRow("2", { name: "Beto Gomez" })],
          null,
          3,
        ),
      });

    const { container } = render(<StaffUsersPage />);
    await screen.findByText("Ana Perez");

    fireEvent.click(screen.getByRole("button", { name: /cargar más/i }));

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(lastParams().cursor).toBe("cursor-2");

    expect(await screen.findByText("Beto Gomez")).toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: /cargar más/i }),
    ).not.toBeInTheDocument();
  });

  it("ofrece ajustes para otros staff y suspendidos, pero no permite autoajustes", async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === "/admin/users") return Promise.resolve({ data: page([
        userRow("staff-1", { name: "Yo", role: "staff" }),
        userRow("staff-2", { name: "Otro staff", role: "staff" }),
        userRow("suspended-1", { name: "Cuenta suspendida", status: "suspended" }),
      ]) });
      if (url.endsWith("/wallet/movements")) return Promise.resolve({ data: { data: [], nextCursor: null } });
      return Promise.resolve({ data: { data: { userId: url.split("/")[4], balance: "100", version: "1" } } });
    });
    render(<StaffUsersPage />);
    await screen.findByText("Otro staff");
    const row = (name: string) => within(screen.getByText(name).closest("tr")!);
    expect(row("Yo").queryByRole("button", { name: "Ajustar puntos" })).not.toBeInTheDocument();
    const ownAccount = row("Yo").getByText("Cuenta propia");
    expect(ownAccount).toHaveAttribute("tabindex", "0");
    expect(ownAccount).toHaveAccessibleDescription("No puedes suspender tu propia cuenta ni modificar tus propios puntos");
    expect(row("Yo").getAllByRole("cell")[5]).not.toHaveTextContent("—");
    expect(row("Yo").queryByRole("button")).not.toBeInTheDocument();
    expect(row("Otro staff").getByRole("button", { name: "Ajustar puntos" })).toBeEnabled();
    expect(row("Otro staff").getAllByRole("cell")[5]).not.toHaveTextContent("—");
    expect(row("Cuenta suspendida").getByRole("button", { name: "Reactivar" })).toBeEnabled();
    expect(row("Cuenta suspendida").getByRole("link", { name: "Cuenta suspendida" })).toHaveAttribute("href", "/staff/users/suspended-1/dossier");
    fireEvent.click(row("Cuenta suspendida").getByRole("button", { name: "Ajustar puntos" }));
    expect(await screen.findByRole("dialog", { name: "Ajustar puntos" })).toHaveTextContent("Cuenta suspendida");
    expect(await screen.findByText("100 puntos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actualizar ahora" })).toBeDisabled();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Ajustar puntos" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Actualizar ahora" })).toBeEnabled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  describe("suspensión de cuentas", () => {
    async function openModalFor(name: string) {
      await screen.findByText(name);
      const row = screen.getByText(name).closest("tr") as HTMLElement;
      fireEvent.click(within(row).getByRole("button", { name: "Suspender" }));
      return screen.getByRole("dialog");
    }

    it("muestra Suspender solo para usuarios activos no moderadores", async () => {
      mockGet.mockResolvedValue({
        data: page([
          userRow("1", { name: "Activo User", role: "user", status: "active" }),
          userRow("2", {
            name: "Staff Activo",
            role: "staff",
            status: "active",
          }),
          userRow("3", {
            name: "Ya Suspendido",
            role: "user",
            status: "suspended",
          }),
        ]),
      });

      render(<StaffUsersPage />);
      await screen.findByText("Activo User");

      expect(screen.getAllByRole("button", { name: "Suspender" })).toHaveLength(
        1,
      );
      expect(screen.getByText("Activo User").closest("tr")).toContainElement(
        screen.getByRole("button", { name: "Suspender" }),
      );
    });

    it("no permite suspender al propio moderador logueado", async () => {
      mockUseAuth.mockReturnValue(
        currentStaff({
          user: {
            id: "1",
            name: "Yo Mismo",
            email: "yo@test.com",
            rol: "staff",
          },
        }),
      );
      mockGet.mockResolvedValue({
        data: page([
          userRow("1", { name: "Yo Mismo", role: "user", status: "active" }),
        ]),
      });

      render(<StaffUsersPage />);
      await screen.findByText("Yo Mismo");

      expect(
        screen.queryByRole("button", { name: "Suspender" }),
      ).not.toBeInTheDocument();
    });

    it("no llama a la API si el motivo está vacío o son solo espacios", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "active" })]),
      });

      render(<StaffUsersPage />);
      const dialog = await openModalFor("Ana Perez");

      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "   " },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar suspensión" }),
      );

      expect(
        await within(dialog).findByText("El motivo es obligatorio."),
      ).toBeInTheDocument();
      expect(mockPost).not.toHaveBeenCalled();
    });

    it("suspende: envía el motivo y actualiza la fila", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "active" })]),
      });
      mockPost.mockResolvedValue({ data: {} });

      render(<StaffUsersPage />);
      const dialog = await openModalFor("Ana Perez");

      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "  Spam reiterado  " },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar suspensión" }),
      );

      await waitFor(() =>
        expect(mockPost).toHaveBeenCalledWith("/admin/users/1/suspend", {
          reason: "Spam reiterado",
        }),
      );
      expect(
        await screen.findByText("La cuenta de Ana Perez quedó suspendida."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Suspendido")).toBeInTheDocument();
    });

    it("muestra el error del backend al fallar con 403", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "active" })]),
      });
      mockPost.mockRejectedValue(axiosError(403));

      render(<StaffUsersPage />);
      const dialog = await openModalFor("Ana Perez");

      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "motivo" },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar suspensión" }),
      );

      expect(
        await within(dialog).findByText(
          "No tienes permiso para suspender cuentas.",
        ),
      ).toBeInTheDocument();
    });

    it("muestra el detalle cuando la cuenta ya estaba suspendida (409)", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "active" })]),
      });
      mockPost.mockRejectedValue(
        axiosError(409, "La cuenta ya está suspendida."),
      );

      render(<StaffUsersPage />);
      const dialog = await openModalFor("Ana Perez");

      fireEvent.change(within(dialog).getByRole("textbox"), {
        target: { value: "motivo" },
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar suspensión" }),
      );

      expect(
        await within(dialog).findByText("La cuenta ya está suspendida."),
      ).toBeInTheDocument();
    });
  });

  describe("reactivación de cuentas", () => {
    async function openReactivateFor(name: string) {
      await screen.findByText(name);
      const row = screen.getByText(name).closest("tr") as HTMLElement;
      fireEvent.click(within(row).getByRole("button", { name: "Reactivar" }));
      return screen.getByRole("dialog");
    }

    it("muestra Reactivar solo para cuentas suspendidas", async () => {
      mockGet.mockResolvedValue({
        data: page([
          userRow("1", { name: "Activo User", role: "user", status: "active" }),
          userRow("2", {
            name: "Suspendida User",
            role: "user",
            status: "suspended",
          }),
        ]),
      });

      render(<StaffUsersPage />);
      await screen.findByText("Suspendida User");

      expect(screen.getAllByRole("button", { name: "Reactivar" })).toHaveLength(
        1,
      );
      expect(
        screen.getByText("Suspendida User").closest("tr"),
      ).toContainElement(screen.getByRole("button", { name: "Reactivar" }));
      expect(screen.getAllByRole("button", { name: "Suspender" })).toHaveLength(
        1,
      );
    });

    it("reactiva: llama a la API y actualiza la fila sin motivo", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "suspended" })]),
      });
      mockPost.mockResolvedValue({ data: {} });

      render(<StaffUsersPage />);
      const dialog = await openReactivateFor("Ana Perez");

      expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar reactivación" }),
      );

      await waitFor(() =>
        expect(mockPost).toHaveBeenCalledWith(
          "/admin/users/1/reactivate",
          undefined,
        ),
      );
      expect(screen.getByText("Activo")).toBeInTheDocument();
      expect(
        screen.getByText("La cuenta de Ana Perez fue reactivada."),
      ).toBeInTheDocument();
    });

    it("muestra el detalle cuando la cuenta no estaba suspendida (409)", async () => {
      mockGet.mockResolvedValue({
        data: page([userRow("1", { name: "Ana Perez", status: "suspended" })]),
      });
      mockPost.mockRejectedValue(
        axiosError(409, "La cuenta no está suspendida."),
      );

      render(<StaffUsersPage />);
      const dialog = await openReactivateFor("Ana Perez");

      fireEvent.click(
        within(dialog).getByRole("button", { name: "Confirmar reactivación" }),
      );

      expect(
        await within(dialog).findByText("La cuenta no está suspendida."),
      ).toBeInTheDocument();
    });
  });
});
