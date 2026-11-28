import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffServerDossierPage } from "./StaffServerDossierPage";
import type {
  StaffServerDossier,
  ServerMessageActivity,
} from "../lib/staffServerDossierApi";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../lib/apiClient", () => ({ apiClient: { get } }));
vi.mock("../lib/authContext", () => ({ useAuth: () => ({ logout: vi.fn() }) }));
const people = [
  { id: "owner", name: "Ana Propietaria" },
  { id: "staff", name: "Sofía Staff" },
  { id: "reporter", name: "Lucía Reportante" },
  { id: "target", name: "Mateo Miembro" },
];
const dossier: StaffServerDossier = {
  server: {
    id: "server-1",
    name: "Comunidad",
    iconUrl: null,
    ownerId: "owner",
    memberCount: 3,
    createdAt: "2026-01-01T12:00:00Z",
    status: "active",
    suspension: null,
  },
  reports: [
    {
      id: "report-1",
      targetType: "MESSAGE",
      reporterId: "reporter",
      targetUserId: "target",
      reason: "Acoso en el canal",
      messageContent: "Texto reportado",
      messageId: "message",
      channelId: "channel",
      createdAt: "2026-11-20T12:00:00Z",
      status: "RESOLVED",
      resolvedAt: "2026-11-21T12:00:00Z",
      resolvedBy: "staff",
    },
  ],
  suspensions: [
    {
      id: "suspension-1",
      reason: "Abuso reiterado",
      suspendedBy: "staff",
      suspendedAt: "2026-11-22T12:00:00Z",
      reactivatedAt: "2026-11-23T12:00:00Z",
      reactivatedBy: "staff",
    },
  ],
  moderationActions: [
    {
      id: "ban",
      userId: "target",
      actorId: "owner",
      action: "SERVER_BANNED",
      reason: "Spam",
      occurredAt: "2026-11-21T12:00:00Z",
      until: null,
    },
  ],
};
const activity: ServerMessageActivity = {
  serverId: "server-1",
  period: "7d",
  from: "2026-11-19T12:00:00Z",
  to: "2026-11-26T12:00:00Z",
  messagesSent: 12,
  activeMembers: 2,
  daily: [{ date: "2026-11-25", messagesSent: 12 }],
};
const error = (status: number) =>
  Object.assign(new Error("request failed"), {
    isAxiosError: true,
    response: { status },
  });
function open() {
  return render(
    <MemoryRouter initialEntries={["/staff/servers/server-1/dossier"]}>
      <Link to="/staff/servers/server-2/dossier">Otro servidor</Link>
      <Routes>
        <Route
          path="/staff/servers/:serverId/dossier"
          element={<StaffServerDossierPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Expediente de servidor (CA2)", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.endsWith("/dossier")
              ? dossier
              : activity,
      }),
    );
  });

  it("reúne creación, miembros, mensajería, reportes y medidas con responsables legibles", async () => {
    open();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando expediente");
    expect(
      await screen.findByRole("region", { name: "Comunidad" }),
    ).toHaveTextContent("Fecha de creación");
    const details = screen.getByRole("region", { name: "Comunidad" });
    expect(
      within(details).getByText("Cantidad de miembros").nextElementSibling,
    ).toHaveTextContent("3");
    expect(within(details).getByText("Ana Propietaria")).toBeInTheDocument();
    expect(
      details.querySelector('time[datetime="2026-01-01T12:00:00Z"]'),
    ).toBeInTheDocument();
    const messages = screen.getByRole("region", {
      name: "Actividad de mensajería reciente",
    });
    expect(
      within(messages).getByText("Mensajes enviados", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent("12");
    expect(
      within(messages).getByText("Participantes en mensajería")
        .nextElementSibling,
    ).toHaveTextContent("2");
    expect(
      within(messages).getByRole("img", { name: "Mensajes enviados por día" }),
    ).toBeInTheDocument();
    const reports = screen.getByRole("region", {
      name: "Reportes dentro del servidor (1)",
    });
    expect(reports).toHaveTextContent("Texto reportado");
    expect(reports).toHaveTextContent("Lucía Reportante");
    expect(reports).toHaveTextContent("Sofía Staff");
    expect(
      within(reports).getByRole("link", { name: "Mateo Miembro" }),
    ).toHaveAttribute("href", "/staff/users/target/dossier");
    const actions = screen.getByRole("region", {
      name: "Acciones de moderación (3)",
    });
    expect(actions).toHaveTextContent("Servidor suspendido");
    expect(actions).toHaveTextContent("Servidor reactivado");
    expect(actions).toHaveTextContent("Baneo de servidor");
    expect(within(actions).getAllByRole("row")[1]).toHaveTextContent(
      "Servidor reactivado",
    );
    expect(actions).not.toHaveTextContent("owner");
    expect(
      screen.getByRole("link", { name: "Volver a servidores" }),
    ).toHaveAttribute("href", "/staff/servers");
    expect(get).toHaveBeenCalledWith(
      "/staff/servers/server-1/activity-metrics",
      expect.objectContaining({ params: { period: "7d" } }),
    );
  });

  it("mantiene investigable un servidor suspendido", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.endsWith("/dossier")
              ? {
                  ...dossier,
                  server: { ...dossier.server, status: "suspended" },
                }
              : activity,
      }),
    );
    open();
    expect(
      await screen.findByText("Suspendido", { selector: "span.staff-status" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Texto reportado")).toBeInTheDocument();
  });

  it("distingue ausencia de mensajes, reportes y medidas de un fallo de carga", async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.endsWith("/dossier")
              ? {
                  ...dossier,
                  reports: [],
                  suspensions: [],
                  moderationActions: [],
                }
              : { ...activity, messagesSent: 0, activeMembers: 0, daily: [] },
      }),
    );
    open();
    expect(
      await screen.findByText("No hubo mensajes en este período."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No hay reportes registrados."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No hay acciones de moderación registradas."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("conserva el expediente si messaging falla y permite reintentar", async () => {
    get.mockImplementation((path: string) =>
      path.endsWith("/activity-metrics")
        ? Promise.reject(error(503))
        : Promise.resolve({
            data: path === "/admin/users/names" ? people : dossier,
          }),
    );
    open();
    expect(await screen.findByText("Texto reportado")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "actividad de mensajería",
    );
    expect(
      screen.queryByText("No hubo mensajes en este período."),
    ).not.toBeInTheDocument();
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.endsWith("/dossier")
              ? dossier
              : activity,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByRole("img", { name: "Mensajes enviados por día" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("permite investigar si falla la resolución de nombres, con aviso explícito", async () => {
    get.mockImplementation((path: string) =>
      path === "/admin/users/names"
        ? Promise.reject(error(503))
        : Promise.resolve({
            data: path.endsWith("/dossier") ? dossier : activity,
          }),
    );
    open();
    expect(await screen.findByText("Texto reportado")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("nombres");
    expect(screen.getAllByText("Usuario no disponible").length).toBeGreaterThan(
      0,
    );
  });

  it.each([
    [404, "El servidor no existe."],
    [403, "No tenés permiso para consultar este expediente."],
  ])(
    "muestra el error %s sin datos de otro expediente",
    async (status, message) => {
      get.mockRejectedValue(error(status as number));
      open();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        message as string,
      );
      expect(screen.queryByText("Texto reportado")).not.toBeInTheDocument();
      expect(
        get.mock.calls.some(([path]) => path === "/admin/users/names"),
      ).toBe(false);
    },
  );

  it("actualiza a pedido sin ocultar el expediente mientras espera", async () => {
    open();
    await screen.findByText("Texto reportado");
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    get.mockImplementation(async (path: string) => {
      if (path.endsWith("/dossier")) {
        await pending;
        return {
          data: { ...dossier, server: { ...dossier.server, memberCount: 8 } },
        };
      }
      return { data: path === "/admin/users/names" ? people : activity };
    });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
    expect(screen.getByText("Texto reportado")).toBeInTheDocument();
    expect(screen.queryByText("Cargando expediente…")).not.toBeInTheDocument();
    await act(async () => finish());
    const details = screen.getByRole("region", { name: "Comunidad" });
    expect(
      within(details).getByText("Cantidad de miembros").nextElementSibling,
    ).toHaveTextContent("8");
  });

  it.each([403, 404])(
    "retira los datos previos si el acceso o el servidor dejan de estar disponibles (%s)",
    async (status) => {
      open();
      await screen.findByText("Texto reportado");
      get.mockRejectedValue(error(status));
      fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
      await screen.findByText(
        status === 403
          ? "No tenés permiso para consultar este expediente."
          : "El servidor no existe.",
      );
      expect(screen.queryByText("Texto reportado")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "Comunidad" }),
      ).not.toBeInTheDocument();
    },
  );

  it("cancela consultas al cambiar de servidor y evita mezclar expedientes", async () => {
    get
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementationOnce(() => new Promise(() => {}));
    open();
    const signals = get.mock.calls
      .slice(0, 2)
      .map(([, config]) => config.signal as AbortSignal);
    get.mockImplementation((path: string) =>
      Promise.resolve({
        data:
          path === "/admin/users/names"
            ? people
            : path.endsWith("/dossier")
              ? {
                  ...dossier,
                  server: {
                    ...dossier.server,
                    id: "server-2",
                    name: "Otra comunidad",
                  },
                }
              : { ...activity, serverId: "server-2" },
      }),
    );
    fireEvent.click(screen.getByRole("link", { name: "Otro servidor" }));
    expect(
      await screen.findByRole("region", { name: "Otra comunidad" }),
    ).toBeInTheDocument();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(
      screen.queryByRole("region", { name: "Comunidad" }),
    ).not.toBeInTheDocument();
  });
});
