import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffUserDossierPage } from "./StaffUserDossierPage";
import type { AccountDossier, ServerDossier } from "../lib/staffUserDossierApi";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/apiClient", () => ({ apiClient: { get } }));
vi.mock("../lib/authContext", () => ({ useAuth: () => ({ logout: vi.fn() }) }));

const account: AccountDossier = {
  user: {
    id: "user-1",
    name: "Ana",
    email: "ana@test.com",
    role: "user",
    status: "suspended",
    created_at: "2026-01-01T12:00:00Z",
  },
  recent_sessions: [{ id: "session-1", occurred_at: "2026-11-20T12:00:00Z" }],
  moderation_actions: [
    {
      id: "suspension",
      action: "ACCOUNT_SUSPENDED",
      actor_id: "staff-1",
      reason: "Abuso reiterado",
      occurred_at: "2026-11-21T12:00:00Z",
    },
  ],
};
const server = {
  id: "server-1",
  name: "Comunidad",
  ownerId: "other",
  suspendedAt: null,
};
const people = [
  { id: "staff-1", name: "Sofía Staff" },
  { id: "moderator-1", name: "Mateo Moderador" },
  { id: "reporter-1", name: "Lucía Reportante" },
];
const context: ServerDossier = {
  memberships: [
    { id: "membership-1", joinedAt: "2026-02-01T12:00:00Z", server },
  ],
  recentJoins: [
    { id: "join-1", joinedAt: "2026-02-01T12:00:00Z", leftAt: null, server },
  ],
  reports: [
    {
      id: "report-1",
      targetType: "MESSAGE",
      reporterId: "reporter-1",
      reason: "Acoso en el canal",
      status: "RESOLVED",
      messageId: "message-1",
      channelId: "channel-1",
      messageContent: "Texto reportado",
      createdAt: "2026-11-20T14:00:00Z",
      resolvedAt: "2026-11-21T10:00:00Z",
      resolvedBy: "moderator-1",
      server,
    },
  ],
  moderationActions: [
    {
      id: "ban-1",
      serverId: server.id,
      serverName: server.name,
      action: "SERVER_BANNED",
      actorId: "moderator-1",
      reason: "Acoso confirmado",
      occurredAt: "2026-11-21T10:00:00Z",
      until: null,
    },
  ],
};

function open() {
  return render(
    <MemoryRouter initialEntries={["/staff/users/user-1/dossier"]}>
      <Routes>
        <Route
          path="/staff/users/:userId/dossier"
          element={<StaffUserDossierPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Expediente de usuario", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.startsWith("/admin")
              ? account
              : context,
      }),
    );
  });

  it("CA 1: reúne cuenta, registro, membresías, actividad, reportes y medidas", async () => {
    open();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando expediente");
    expect(await screen.findByText("ana@test.com")).toBeInTheDocument();
    const details = screen.getByRole("region", { name: "Estado de cuenta" });
    expect(within(details).getByText("Suspendido")).toBeInTheDocument();
    expect(within(details).getByText("Fecha de registro")).toBeInTheDocument();
    expect(
      screen.getByRole("region", {
        name: "Servidores a los que pertenece (1)",
      }),
    ).toHaveTextContent("Comunidad");
    expect(
      screen.getByRole("region", { name: "Actividad reciente" }),
    ).toHaveTextContent("Sesión emitida o renovada");
    const reports = screen.getByRole("region", {
      name: "Reportes recibidos (1)",
    });
    expect(reports).toHaveTextContent("Resuelto");
    expect(reports).toHaveTextContent("Acoso en el canal");
    expect(reports).toHaveTextContent("Texto reportado");
    const actions = screen.getByRole("region", {
      name: "Acciones de moderación aplicadas (2)",
    });
    expect(actions).toHaveTextContent("Cuenta suspendida");
    expect(actions).toHaveTextContent("Baneo de servidor");
    expect(actions).toHaveTextContent("Abuso reiterado");
    expect(actions).toHaveTextContent("Sofía Staff");
    expect(actions).toHaveTextContent("Mateo Moderador");
    expect(actions).not.toHaveTextContent("moderator-1");
    expect(actions).not.toHaveTextContent("staff-1");
    expect(reports).toHaveTextContent("Lucía Reportante");
    expect(reports).toHaveTextContent("Mateo Moderador");
    expect(reports).not.toHaveTextContent("reporter-1");
    expect(get).toHaveBeenCalledWith(
      "/admin/users/user-1/dossier",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(get).toHaveBeenCalledWith(
      "/staff/users/user-1/dossier",
      expect.anything(),
    );
  });

  it("distingue un historial vacío de un fallo", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data: path.startsWith("/admin")
          ? { ...account, recent_sessions: [], moderation_actions: [] }
          : {
              memberships: [],
              recentJoins: [],
              reports: [],
              moderationActions: [],
            },
      }),
    );
    open();
    expect(
      await screen.findByText("No pertenece a ningún servidor."),
    ).toBeInTheDocument();
    expect(screen.getByText("No hay reportes recibidos.")).toBeInTheDocument();
    expect(
      screen.getByText("No hay acciones de moderación registradas."),
    ).toBeInTheDocument();
  });

  it.each([
    [404, "El usuario no existe."],
    [403, "No tenés permiso para consultar este expediente."],
  ])(
    "explica un error %s sin mostrar datos del otro servicio",
    async (status, message) => {
      get.mockImplementation((path: string) =>
        path.startsWith("/admin")
          ? Promise.reject({ isAxiosError: true, response: { status } })
          : Promise.resolve({ data: context }),
      );
      open();
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(screen.queryByText("Comunidad")).not.toBeInTheDocument();
    },
  );

  it("conserva la cuenta e indica datos incompletos si falla servers; permite reintentar", async () => {
    get.mockImplementation((path: string) =>
      path === "/admin/users/names"
        ? Promise.resolve({ data: people })
        : path.startsWith("/admin")
          ? Promise.resolve({ data: account })
          : Promise.reject(new Error("unavailable")),
    );
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El expediente está incompleto",
    );
    expect(screen.getByText("ana@test.com")).toBeInTheDocument();
    expect(
      screen.queryByText("No hay reportes recibidos."),
    ).not.toBeInTheDocument();
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.startsWith("/admin")
              ? account
              : context,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Acoso en el canal")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cancela ambas consultas al salir del expediente", () => {
    get.mockImplementation(() => new Promise(() => {}));
    const view = open();
    const signal = get.mock.calls[0][1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });

  it("actualiza cuenta y medidas en segundo plano conservando el expediente visible", async () => {
    open();
    await screen.findByText("ana@test.com");
    let finish!: () => void;
    const updated = new Promise<void>((resolve) => {
      finish = resolve;
    });
    get.mockImplementation(async (path: string) => {
      if (path === "/admin/users/names") return { data: people };
      if (path.startsWith("/admin")) {
        await updated;
        return {
          data: { ...account, user: { ...account.user, status: "active" } },
        };
      }
      return {
        data: {
          ...context,
          moderationActions: [
            ...context.moderationActions,
            {
              ...context.moderationActions[0],
              id: "unban",
              action: "SERVER_UNBANNED",
            },
          ],
        },
      };
    });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
    expect(screen.getByText("ana@test.com")).toBeInTheDocument();
    expect(
      screen.queryByText(/Cargando expediente/),
    ).not.toBeInTheDocument();
    finish();
    expect(await screen.findByText("Activo")).toBeInTheDocument();
    expect(await screen.findByText("Baneo levantado")).toBeInTheDocument();
  });

  it("identifica una cuenta eliminada sin mostrar su UUID", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? []
            : path.startsWith("/admin")
              ? account
              : context,
      }),
    );
    open();
    const actions = await screen.findByRole("region", {
      name: "Acciones de moderación aplicadas (2)",
    });
    expect(actions).toHaveTextContent("Usuario no disponible");
    expect(actions).not.toHaveTextContent("staff-1");
    expect(actions).not.toHaveTextContent("moderator-1");
  });

  it("conserva el expediente y permite reintentar si falla la consulta de nombres", async () => {
    get.mockImplementation((path: string) =>
      path === "/admin/users/names"
        ? Promise.reject(new Error("unavailable"))
        : Promise.resolve({
            data: path.startsWith("/admin") ? account : context,
          }),
    );
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudieron cargar los nombres",
    );
    expect(screen.getByText("ana@test.com")).toBeInTheDocument();
    expect(
      screen.getByRole("region", {
        name: "Acciones de moderación aplicadas (2)",
      }),
    ).not.toHaveTextContent("staff-1");
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.startsWith("/admin")
              ? account
              : context,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Sofía Staff")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
