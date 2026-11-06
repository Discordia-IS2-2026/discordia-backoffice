import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformMetrics, PlatformMetricsPeriod } from "../lib/staffMetricsApi";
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

const renderPage = () => render(<MemoryRouter><StaffMetricsPage /></MemoryRouter>);

describe("StaffMetricsPage", () => {
  beforeEach(() => { calls.length = 0; });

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
    response = async () => { throw new Error("unavailable"); };
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar las métricas");
    expect(screen.queryByText("Usuarios activos")).not.toBeInTheDocument();
  });
});
