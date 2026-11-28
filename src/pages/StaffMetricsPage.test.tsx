import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PlatformMetrics,
  PlatformMetricsPeriod,
} from "../lib/staffMetricsApi";
import { StaffMetricsPage } from "./StaffMetricsPage";

const calls: unknown[][] = [];
let response: (period: PlatformMetricsPeriod) => Promise<PlatformMetrics>;
vi.mock("../lib/staffMetricsApi", () => ({
  getPlatformMetrics: (...args: unknown[]) => {
    calls.push(args);
    return response(args[0] as PlatformMetricsPeriod);
  },
}));
vi.mock("../lib/authContext", () => ({
  useAuth: () => ({ user: { name: "Ana", rol: "staff" }, logout: vi.fn() }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <StaffMetricsPage />
    </MemoryRouter>,
  );

describe("StaffMetricsPage", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("actualiza los valores sin cambiar el período seleccionado", async () => {
    let count = 3;
    response = async (period) => ({
      period,
      from: "2026-11-01",
      to: "2026-11-30",
      activeUsers: count,
      serversCreated: 1,
      messagesSent: 2,
    });
    renderPage();
    await screen.findByText("3");
    fireEvent.click(screen.getByRole("button", { name: "30 días" }));
    await screen.findByText("3");
    count = 12;
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ahora" }));
    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "30 días" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(calls[calls.length - 1][0]).toBe("30d");
  });

  it("muestra los tres indicadores para el período seleccionado", async () => {
    response = async (period: PlatformMetricsPeriod) => ({
      period,
      from: "2026-10-23T00:00:00.000Z",
      to: "2026-10-30T00:00:00.000Z",
      activeUsers: period === "7d" ? 3 : 9,
      serversCreated: 2,
      messagesSent: 14,
    });
    renderPage();

    expect(await screen.findByText("Usuarios activos")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "30 días" }));
    expect(await screen.findByText("9")).toBeInTheDocument();
    expect(calls[calls.length - 1]).toEqual(["30d", expect.any(AbortSignal)]);
  });

  it("muestra un error sin inventar valores si la API falla", async () => {
    response = async () => {
      throw new Error("unavailable");
    };
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar las métricas",
    );
    expect(screen.queryByText("Usuarios activos")).not.toBeInTheDocument();
  });

  it("muestra los tres gráficos diarios y sus valores al pasar el cursor o enfocar", async () => {
    response = async (period) => ({
      period,
      from: "2026-11-10",
      to: "2026-11-12",
      activeUsers: 2,
      serversCreated: 1,
      messagesSent: 8,
      daily: [
        {
          date: "2026-11-10",
          activeUsers: 0,
          serversCreated: 0,
          messagesSent: 0,
        },
        {
          date: "2026-11-11",
          activeUsers: 2,
          serversCreated: 1,
          messagesSent: period === "7d" ? 8 : 15,
        },
      ],
    });
    renderPage();
    await screen.findByRole("img", { name: "Usuarios activos por día" });
    expect(screen.getAllByRole("img")).toHaveLength(3);
    const chart = screen.getByRole("region", { name: "Mensajes enviados" });
    fireEvent.mouseEnter(within(chart).getByLabelText("11/11/2026: 8"));
    expect(within(chart).getByRole("tooltip")).toHaveTextContent(
      "Mensajes enviados: 8",
    );
    fireEvent.mouseLeave(within(chart).getByRole("img"));
    expect(within(chart).queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.focus(within(chart).getByLabelText("10/11/2026: 0"));
    expect(within(chart).getByRole("tooltip")).toHaveTextContent(
      "Mensajes enviados: 0",
    );
    fireEvent.keyDown(within(chart).getByLabelText("10/11/2026: 0"), {
      key: "Escape",
    });
    expect(within(chart).queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "90 días" }));
    expect(await screen.findByLabelText("11/11/2026: 15")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /CSV/ }),
    ).not.toBeInTheDocument();
  });

  it("mantiene una escala válida para días sin actividad", async () => {
    response = async (period) => ({
      period,
      from: "2026-11-10",
      to: "2026-11-11",
      activeUsers: 0,
      serversCreated: 0,
      messagesSent: 0,
      daily: [
        {
          date: "2026-11-10",
          activeUsers: 0,
          serversCreated: 0,
          messagesSent: 0,
        },
      ],
    });
    renderPage();
    const chart = await screen.findByRole("img", {
      name: "Usuarios activos por día",
    });
    expect(chart.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(within(chart).getByText("1")).toBeInTheDocument();
  });
});
