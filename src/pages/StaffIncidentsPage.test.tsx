import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import {
  deletePlatformIncident,
  listPlatformIncidents,
  publishPlatformIncident,
  resolvePlatformIncident,
} from "../lib/platformStatusApi";
import { StaffIncidentsPage } from "./StaffIncidentsPage";

vi.mock("../lib/authContext", () => ({
  useAuth: () => ({ user: { name: "Ana", rol: "staff" }, logout: vi.fn() }),
}));
vi.mock("../lib/platformStatusApi", () => ({
  listPlatformIncidents: vi.fn(),
  publishPlatformIncident: vi.fn(),
  resolvePlatformIncident: vi.fn(),
  deletePlatformIncident: vi.fn(),
}));

const incident = (id: string) => ({
  id,
  title: `Incidente ${id}`,
  description: "Descripción",
  affectedServices: ["voz"],
  status: "degraded" as const,
  createdAt: "2026-11-11T12:00:00Z",
  resolvedAt: null,
  resolvedBy: null,
});
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
const renderPage = () =>
  render(
    <MemoryRouter>
      <StaffIncidentsPage />
    </MemoryRouter>,
  );

it("actualiza incidentes sin borrar el borrador del formulario", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([incident("1")]);
  renderPage();
  await screen.findByText("Incidente 1");
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Borrador en curso" },
  });
  fireEvent.change(screen.getByLabelText("Descripción"), {
    target: { value: "Detalles pendientes" },
  });
  vi.mocked(listPlatformIncidents).mockResolvedValue([
    incident("1"),
    incident("2"),
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
  expect(await screen.findByText("Incidente 2")).toBeInTheDocument();
  expect(screen.getByLabelText("Título")).toHaveValue("Borrador en curso");
  expect(screen.getByLabelText("Descripción")).toHaveValue(
    "Detalles pendientes",
  );
});

it("lista varios incidentes y resuelve únicamente la fila elegida", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([
    incident("1"),
    incident("2"),
  ]);
  vi.mocked(resolvePlatformIncident).mockResolvedValue({
    ...incident("1"),
    resolvedAt: "2026-11-11T13:00:00Z",
    resolvedBy: "staff",
  });
  renderPage();
  const table = await screen.findByRole("table", { name: "Incidentes" });
  expect(within(table).getAllByRole("row")).toHaveLength(3);
  fireEvent.click(
    screen.getByRole("button", { name: "Resolver incidente: Incidente 1" }),
  );
  const dialog = screen.getByRole("dialog", { name: "Resolver incidente" });
  expect(within(dialog).getByText("Incidente 1")).toBeInTheDocument();
  expect(resolvePlatformIncident).not.toHaveBeenCalled();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Confirmar resolución" }),
  );
  await waitFor(() =>
    expect(within(table).getByText("Resuelto")).toBeInTheDocument(),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(within(table).getByText("Incidente 1")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Resolver incidente: Incidente 1" }),
  ).not.toBeInTheDocument();
  expect(resolvePlatformIncident).toHaveBeenCalledWith("1");
  expect(within(table).getByText("Incidente 2")).toBeInTheDocument();
  expect(screen.getByText("1 activos · 1 resueltos")).toBeInTheDocument();
});

it("recupera los incidentes resueltos al volver a abrir la página", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([
    {
      ...incident("1"),
      resolvedAt: "2026-11-11T13:00:00Z",
      resolvedBy: "staff",
    },
  ]);
  renderPage();
  expect(await screen.findByText("Resuelto")).toBeInTheDocument();
  expect(screen.getByText("Incidente 1")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Resolver incidente:/ }),
  ).not.toBeInTheDocument();
});

it("publica desde el formulario y agrega el incidente al listado", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([]);
  vi.mocked(publishPlatformIncident).mockResolvedValue(incident("3"));
  renderPage();
  await screen.findByText("No hay incidentes publicados.");
  fireEvent.change(screen.getByLabelText("Título"), {
    target: { value: "Incidente 3" },
  });
  fireEvent.change(screen.getByLabelText("Descripción"), {
    target: { value: "Descripción" },
  });
  fireEvent.change(screen.getByLabelText(/Servicios afectados/), {
    target: { value: "voz, mensajes" },
  });
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mantenimiento" }));
  fireEvent.click(screen.getByRole("button", { name: "Publicar incidente" }));
  expect(await screen.findByText("Incidente 3")).toBeInTheDocument();
  expect(publishPlatformIncident).toHaveBeenCalledWith({
    title: "Incidente 3",
    description: "Descripción",
    affectedServices: ["voz", "mensajes"],
    status: "maintenance",
  });
});

it.each([false, true])(
  "elimina un incidente, resuelto: %s",
  async (resolved) => {
    vi.mocked(listPlatformIncidents).mockResolvedValue([
      {
        ...incident("1"),
        resolvedAt: resolved ? "2026-11-11T13:00:00Z" : null,
      },
    ]);
    vi.mocked(deletePlatformIncident).mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Eliminar incidente: Incidente 1",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Eliminar incidente" });
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(deletePlatformIncident).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar eliminación" }),
    );
    await screen.findByText("No hay incidentes publicados.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deletePlatformIncident).toHaveBeenCalledWith("1");
  },
);

it("no elimina si se cancela y conserva el incidente si falla la petición", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([incident("1")]);
  renderPage();
  const button = await screen.findByRole("button", {
    name: "Eliminar incidente: Incidente 1",
  });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(deletePlatformIncident).not.toHaveBeenCalled();
  vi.mocked(deletePlatformIncident).mockRejectedValue(
    new Error("Sin conexión"),
  );
  fireEvent.click(button);
  fireEvent.click(
    screen.getByRole("button", { name: "Confirmar eliminación" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo eliminar el incidente.",
  );
  expect(
    within(screen.getByRole("table")).getByText("Incidente 1"),
  ).toBeInTheDocument();
});

it("conserva el incidente y muestra el error si falla la resolución", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([incident("1")]);
  vi.mocked(resolvePlatformIncident).mockRejectedValue(
    new Error("Sin conexión"),
  );
  renderPage();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Resolver incidente: Incidente 1",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Confirmar resolución" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo resolver el incidente.",
  );
  expect(
    screen.getByRole("dialog", { name: "Resolver incidente" }),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("table")).getByText("Incidente 1"),
  ).toBeInTheDocument();
});

it("no resuelve el incidente si se cancela la confirmación", async () => {
  vi.mocked(listPlatformIncidents).mockResolvedValue([incident("1")]);
  renderPage();
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Resolver incidente: Incidente 1",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(resolvePlatformIncident).not.toHaveBeenCalled();
  expect(
    screen.getByRole("button", { name: "Resolver incidente: Incidente 1" }),
  ).toBeInTheDocument();
});
