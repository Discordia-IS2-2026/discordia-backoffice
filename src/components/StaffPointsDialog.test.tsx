import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StaffPointsDialog } from "./StaffPointsDialog";
import { attemptStorageKey } from "../lib/staffPointsApi";

const mocks = vi.hoisted(() => ({ wallet: vi.fn(), movements: vi.fn(), adjust: vi.fn() }));
vi.mock("../lib/staffPointsApi", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/staffPointsApi")>(),
  getStaffWallet: mocks.wallet, getStaffMovements: mocks.movements, adjustStaffPoints: mocks.adjust,
}));
const actorId = "00000000-0000-4000-8000-000000000001";
const user = { id: "00000000-0000-4000-8000-000000000002", name: "Persona", email: "persona@example.com" };
const key = "00000000-0000-4000-8000-000000000003";
const anotherKey = "00000000-0000-4000-8000-000000000004";
function httpError(status: number, code = "", retryAfter?: string) {
  return Object.assign(new Error("request failed"), { isAxiosError: true, response: { status, data: { code }, headers: { "retry-after": retryAfter } } });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function open() {
  const onClose = vi.fn();
  const view = render(<StaffPointsDialog actorId={actorId} user={user} onClose={onClose} />);
  await screen.findByText("100 puntos");
  await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  return { ...view, onClose };
}
function review(delta = "25", reason = "Corrección justificada") {
  fireEvent.click(screen.getByRole("button", { name: delta.startsWith("-") ? "Quitar puntos" : "Agregar puntos" }));
  fireEvent.change(screen.getByLabelText("Cantidad de puntos"), { target: { value: delta.replace(/^-/, "") } });
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: reason } });
  fireEvent.click(screen.getByRole("button", { name: "Revisar ajuste" }));
}
function confirm() { fireEvent.click(screen.getByRole("button", { name: "Confirmar ajuste" })); }

beforeEach(() => {
  sessionStorage.clear(); vi.clearAllMocks();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(key);
  mocks.wallet.mockResolvedValue({ userId: user.id, balance: "100", version: "1" });
  mocks.movements.mockResolvedValue({ data: [], nextCursor: null });
  mocks.adjust.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("StaffPointsDialog", () => {
  it("uses Cerrar in the history while keeping the form mounted but hidden", async () => {
    const { onClose } = await open();
    const form = screen.getByLabelText("Cantidad de puntos").closest("form")!;
    fireEvent.click(screen.getByRole("tab", { name: "Historial de movimientos" }));
    expect(form).toBeInTheDocument();
    expect(form).not.toBeVisible();
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Historial de movimientos");
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["25", "+25", "125 puntos", "primary-button"],
    ["-25", "−25", "75 puntos", "danger-button"],
  ])("replaces the form with a compact confirmation for %s and restores the draft on return", async (delta, signed, result, buttonClass) => {
    await open();
    expect(screen.getByRole("button", { name: "Cancelar" }).querySelector(".staff-points-button-size")).toHaveTextContent("Volver a editar");
    expect(screen.getByRole("button", { name: "Revisar ajuste" }).querySelector(".staff-points-button-size")).toHaveTextContent("Confirmar ajuste");
    review(delta, "Premio o corrección");
    const confirmation = screen.getByRole("group", { name: "Confirmar ajuste" });
    expect(confirmation).toHaveFocus();
    expect(confirmation.closest(".staff-points-stage")).not.toHaveAttribute("style");
    expect(screen.queryByLabelText("Cantidad de puntos")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Motivo")).not.toBeInTheDocument();
    expect(confirmation).toHaveTextContent(user.name);
    expect(confirmation).toHaveTextContent(user.email);
    expect(confirmation).toHaveTextContent("Saldo actual (puntos)100");
    expect(confirmation).toHaveTextContent(`Ajuste (puntos)${signed}`);
    expect(confirmation).toHaveTextContent(result);
    expect(confirmation).toHaveTextContent("Premio o corrección");
    const confirmButton = screen.getByRole("button", { name: "Confirmar ajuste" });
    expect(confirmButton).toHaveClass(buttonClass);
    expect(confirmButton.querySelector(".staff-points-button-size")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Volver a editar" }).querySelector(".staff-points-button-size")).toHaveTextContent("Volver a editar");
    const footer = within(confirmButton.parentElement!);
    expect(footer.getAllByRole("button").map(button => button.querySelector(".staff-points-button-label")?.textContent)).toEqual(["Volver a editar", "Confirmar ajuste"]);
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    expect(mocks.adjust).not.toHaveBeenCalled();
    fireEvent.click(footer.getByRole("button", { name: "Volver a editar" }));
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue("25");
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveFocus();
    expect(screen.getByLabelText("Motivo")).toHaveValue("Premio o corrección");
    expect(screen.getByRole("button", { name: delta.startsWith("-") ? "Quitar puntos" : "Agregar puntos" })).toHaveAttribute("aria-pressed", "true");
  });

  it("refreshes in place using only the busy icon and preserves the tab, scroll and draft", async () => {
    const row = { id: "movement1", type: "COMPENSATION", delta: "100", balanceAfter: "100", version: "1", reason: "Anterior", actorId, createdAt: "2026-11-25T12:00:00Z" };
    mocks.movements.mockResolvedValue({ data: [row], nextCursor: null });
    await open();
    fireEvent.change(screen.getByLabelText("Cantidad de puntos"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Borrador" } });
    fireEvent.click(screen.getByRole("tab", { name: "Historial de movimientos" }));
    const table = screen.getByRole("table");
    const scroll = table.parentElement!;
    scroll.scrollTop = 80;
    scroll.scrollLeft = 30;
    const dialog = screen.getByRole("dialog");
    dialog.scrollTop = 20;
    const pending = deferred<{ userId: string; balance: string; version: string }>();
    mocks.wallet.mockReturnValueOnce(pending.promise);
    const refresh = screen.getByRole("button", { name: "Actualizar saldo e historial" });
    fireEvent.click(refresh);
    fireEvent.click(refresh);
    expect(refresh).toBeDisabled();
    expect(refresh).toHaveAttribute("aria-busy", "true");
    expect(refresh.querySelector("svg")).toHaveClass("staff-points-refresh-spinning");
    expect(screen.queryByText("Consultando Billing…")).not.toBeInTheDocument();
    expect(screen.getByText("100 puntos")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBe(table);
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Historial de movimientos");
    expect(mocks.wallet).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve({ userId: user.id, balance: "125", version: "2" }));
    expect(refresh).toBeEnabled();
    expect(refresh).toHaveAttribute("aria-busy", "false");
    expect(screen.getByText("125 puntos")).toBeInTheDocument();
    expect(scroll.scrollTop).toBe(80);
    expect(scroll.scrollLeft).toBe(30);
    expect(dialog.scrollTop).toBe(20);
    fireEvent.click(screen.getByRole("tab", { name: "Ajustar puntos" }));
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue("25");
    expect(screen.getByLabelText("Motivo")).toHaveValue("Borrador");
  });

  it("keeps existing data on a failed refresh, displays a compact warning and allows retry", async () => {
    await open();
    const notice = document.querySelector(".staff-points-refresh-notice");
    mocks.wallet.mockRejectedValueOnce(new Error("offline"));
    const refresh = screen.getByRole("button", { name: "Actualizar saldo e historial" });
    fireEvent.click(refresh);
    expect(await screen.findByRole("alert")).toBe(notice);
    expect(notice).toHaveTextContent("No pudimos actualizar saldo e historial");
    expect(notice).toHaveClass("staff-points-refresh-notice");
    expect(screen.getByText("100 puntos")).toBeInTheDocument();
    expect(screen.queryByText("Consultando Billing…")).not.toBeInTheDocument();
    await waitFor(() => expect(refresh).toBeEnabled());
    fireEvent.click(refresh);
    await waitFor(() => expect(refresh).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelector(".staff-points-refresh-notice")).toBe(notice);
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("refreshes all loaded history pages instead of collapsing the scrollable history", async () => {
    const row = { id: "movement1", type: "COMPENSATION", delta: "100", balanceAfter: "100", version: "1", reason: "Primero", actorId, createdAt: "2026-11-25T12:00:00Z" };
    const first = { data: [row], nextCursor: "1" };
    const second = { data: [{ ...row, id: "movement2", version: "2", reason: "Segundo" }], nextCursor: null };
    mocks.movements.mockResolvedValueOnce(first).mockResolvedValueOnce(second).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    await open();
    fireEvent.click(screen.getByRole("tab", { name: "Historial de movimientos" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar más movimientos" }));
    await screen.findByText("Segundo");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar saldo e historial" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Actualizar saldo e historial" })).toBeEnabled());
    expect(screen.getByText("Primero")).toBeInTheDocument();
    expect(screen.getByText("Segundo")).toBeInTheDocument();
    expect(mocks.movements).toHaveBeenCalledTimes(4);
    expect(mocks.movements.mock.calls[3][1]).toBe("1");
  });

  it("defaults to adjustment, previews both directions and preserves the draft and review between keyboard-accessible tabs", async () => {
    await open();
    const adjustmentTab = screen.getByRole("tab", { name: "Ajustar puntos" });
    const historyTab = screen.getByRole("tab", { name: "Historial de movimientos" });
    expect(adjustmentTab).toHaveAttribute("aria-selected", "true");
    fireEvent.change(screen.getByLabelText("Cantidad de puntos"), { target: { value: "25" } });
    expect(screen.getByText("125 puntos")).toBeInTheDocument();
    const summary = within(screen.getByRole("group", { name: "Resumen del ajuste" }));
    expect(summary.getByText("Saldo actual (puntos)").nextElementSibling).toHaveTextContent(/^100$/);
    expect(summary.getByText("Ajuste (puntos)").nextElementSibling).toHaveTextContent(/^\+25$/);
    expect(summary.getByText("Saldo resultante estimado").nextElementSibling).toHaveTextContent(/^125 puntos$/);
    expect(screen.getByRole("button", { name: "Agregar puntos" })).toHaveTextContent("+ Agregar puntos");
    fireEvent.click(screen.getByRole("button", { name: "Quitar puntos" }));
    expect(screen.getByText("75 puntos")).toBeInTheDocument();
    expect(summary.getByText("Ajuste (puntos)").nextElementSibling).toHaveTextContent(/^−25$/);
    expect(screen.getByRole("button", { name: "Quitar puntos" })).toHaveTextContent("− Quitar puntos");
    expect(screen.getByRole("button", { name: "Cancelar" }).parentElement).toBe(screen.getByRole("button", { name: "Revisar ajuste" }).parentElement);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Corrección" } });
    fireEvent.keyDown(adjustmentTab, { key: "ArrowRight" });
    expect(historyTab).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Historial de movimientos");
    expect(screen.queryByRole("button", { name: "Revisar ajuste" })).not.toBeInTheDocument();
    fireEvent.keyDown(historyTab, { key: "Home" });
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue("25");
    expect(screen.getByLabelText("Motivo")).toHaveValue("Corrección");
    expect(screen.getByRole("button", { name: "Quitar puntos" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Revisar ajuste" }));
    fireEvent.click(historyTab);
    fireEvent.click(adjustmentTab);
    expect(screen.getByRole("group", { name: "Confirmar ajuste" })).toHaveTextContent("Ajuste (puntos)−25");
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("rejects signed quantities and warns when the estimated balance is negative without treating the preview as authoritative", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Cantidad de puntos"), { target: { value: "-25" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Corrección" } });
    fireEvent.click(screen.getByRole("button", { name: "Revisar ajuste" }));
    expect(screen.getByRole("alert")).toHaveTextContent("entero distinto de cero");
    expect(screen.queryByRole("button", { name: "Confirmar ajuste" })).not.toBeInTheDocument();
    review("-200");
    expect(screen.getByText("-100 puntos")).toBeInTheDocument();
    expect(screen.getByText("No puedes quitar más puntos de los disponibles.")).toBeInTheDocument();
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("keeps the ledger order and shows human-readable actors with UUIDs only in audit tooltips", async () => {
    const row = { id: "movement1", type: "COMPENSATION", delta: "100", balanceAfter: "100", version: "1", reason: "Primero", actorId, createdAt: "2026-11-25T12:00:00Z" };
    mocks.movements.mockResolvedValue({ data: [row, { ...row, id: "movement2", delta: "-25", balanceAfter: "75", version: "2", reason: "Segundo", actorId: anotherKey, createdAt: "2026-11-25T13:00:00Z" }], nextCursor: null });
    render(<StaffPointsDialog actorId={actorId} actorName="Moderador" user={user} onClose={vi.fn()} />);
    await screen.findByText("100 puntos");
    fireEvent.click(screen.getByRole("tab", { name: "Historial de movimientos" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Primero");
    expect(rows[2]).toHaveTextContent("Segundo");
    expect(within(rows[1]).getByText("+100")).toHaveClass("staff-points-positive", "staff-points-number");
    expect(within(rows[2]).getByText("-25")).toHaveClass("staff-points-negative", "staff-points-number");
    expect(rows[1]).toHaveTextContent("por Moderador");
    expect(rows[1]).not.toHaveTextContent(actorId);
    expect(rows[2]).not.toHaveTextContent(anotherKey);
    expect(within(rows[1]).getByText("por Moderador")).toHaveAttribute("title", `Responsable: ${actorId}`);
    expect(within(rows[2]).getByText("Responsable no disponible")).toHaveAttribute("title", `Responsable: ${anotherKey}`);
    expect(within(rows[1]).getByText("Ajuste admin.")).toBeInTheDocument();
    expect(rows[1].querySelector("time")).toHaveAttribute("datetime", row.createdAt);
    expect(mocks.movements).toHaveBeenCalledTimes(1);
  });

  it("distinguishes initial network failure from a zero balance and allows read-only recovery", async () => {
    const pending = deferred<{ userId: string; balance: string; version: string }>();
    mocks.wallet.mockReturnValueOnce(pending.promise);
    render(<StaffPointsDialog actorId={actorId} user={user} onClose={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Consultando Billing");
    expect(screen.getByRole("button", { name: "Revisar ajuste" })).toBeDisabled();
    await act(async () => pending.reject(new Error("offline")));
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos actualizar");
    expect(screen.getByText("Sin consultar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar saldo e historial" }));
    await screen.findByText("100 puntos");
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("loads the wallet, requires explicit confirmation and refreshes authoritative data after success", async () => {
    await open();
    review("-25");
    expect(mocks.adjust).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Confirmar ajuste" })).toHaveTextContent("Ajuste (puntos)−25");
    expect(screen.getByRole("group", { name: "Confirmar ajuste" })).toHaveTextContent("Persona");
    expect(screen.getByRole("group", { name: "Confirmar ajuste" })).toHaveTextContent("Corrección justificada");
    mocks.wallet.mockResolvedValue({ userId: user.id, balance: "80", version: "3" });
    confirm();
    await screen.findByText("80 puntos");
    expect(mocks.adjust).toHaveBeenCalledWith(user.id, { key, delta: "-25", reason: "Corrección justificada" });
    expect(mocks.movements).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(attemptStorageKey(actorId, user.id))).toBeNull();
  });

  it.each(["0", "50001", "-50001", "1.5", "+10", "01", "abc"])("rejects invalid delta %s without dispatch", async delta => {
    await open(); review(delta);
    expect(screen.getByRole("alert")).toHaveTextContent("entero distinto de cero");
    expect(screen.queryByRole("button", { name: "Confirmar ajuste" })).not.toBeInTheDocument();
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("requires a nonempty reason and enforces the reason length", async () => {
    await open(); review("25", "   ");
    expect(screen.getByRole("alert")).toHaveTextContent("motivo");
    review("25", "a".repeat(501));
    expect(screen.getByRole("alert")).toHaveTextContent("500 caracteres");
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it.each(["50000", "-50000"])("accepts boundary %s and supports cancellation before dispatch", async delta => {
    await open(); review(delta);
    fireEvent.click(screen.getByRole("button", { name: "Volver a editar" }));
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue(delta.replace(/^-/, ""));
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("prevents self adjustment independently of row visibility", async () => {
    render(<StaffPointsDialog actorId={user.id.toUpperCase()} user={user} onClose={vi.fn()} />);
    await screen.findByText("100 puntos");
    expect(screen.getByLabelText("Cantidad de puntos")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Revisar ajuste" })).toBeDisabled();
  });

  it("blocks duplicate confirmation and closing while POST is pending; backdrop never dismisses", async () => {
    const pending = deferred<void>(); mocks.adjust.mockReturnValue(pending.promise);
    const { onClose } = await open(); review(); confirm();
    fireEvent.click(screen.getByRole("button", { name: /Procesando/ }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("presentation"));
    expect(mocks.adjust).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a editar" })).toBeDisabled();
    await act(async () => pending.resolve());
  });

  it("retains an uncertain operation across remounts, disables edits and retries with the same key", async () => {
    mocks.adjust.mockRejectedValueOnce(new Error("timeout"));
    const view = await open(); review(); confirm();
    await screen.findByText(/No pudimos confirmar el resultado/);
    expect(screen.getByLabelText("Cantidad de puntos")).toBeDisabled();
    view.unmount();
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar saldo e historial" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reintentar misma operación" })).toBeEnabled());
    expect(mocks.adjust).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar misma operación" }));
    await screen.findByText(/Ajuste confirmado/);
    expect(mocks.adjust.mock.calls[1]).toEqual(mocks.adjust.mock.calls[0]);
    expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
  });

  it("closes a definitive insufficient funds attempt and uses a new key after a new confirmation", async () => {
    mocks.adjust.mockRejectedValueOnce(httpError(409, "WALLET_INSUFFICIENT_FUNDS"));
    await open(); review("-200"); confirm();
    await screen.findByText(/no tiene puntos suficientes/);
    expect(sessionStorage.getItem(attemptStorageKey(actorId, user.id))).toBeNull();
    vi.mocked(crypto.randomUUID).mockReturnValue(anotherKey);
    review("-25"); confirm();
    await screen.findByText(/Ajuste confirmado/);
    expect(mocks.adjust.mock.calls[1][1].key).toBe(anotherKey);
  });

  it.each([400, 401, 403, 404, 409, 429, 503])("shows HTTP %s errors without asserting success", async status => {
    mocks.adjust.mockRejectedValue(httpError(status));
    await open(); review(); confirm();
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.queryByText(/Ajuste confirmado/)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(attemptStorageKey(actorId, user.id))).not.toBeNull();
  });

  it("honors Retry-After and keeps the key during cooldown", async () => {
    mocks.adjust.mockRejectedValueOnce(httpError(429, "STAFF_POINT_ADJUSTMENT_RATE_LIMITED", "2"));
    await open(); review(); confirm();
    await screen.findByText(/Alcanzaste el límite/);
    expect(screen.getByRole("button", { name: /Reintentar en/ })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Reintentar misma operación" })).toBeEnabled(), { timeout: 3500 });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar misma operación" }));
    await screen.findByText(/Ajuste confirmado/);
    expect(mocks.adjust.mock.calls[1][1].key).toBe(key);
  });

  it("keeps confirmed success separate from a failed subsequent refresh", async () => {
    await open();
    mocks.wallet.mockRejectedValue(new Error("offline"));
    review(); confirm();
    await screen.findByText(/Ajuste confirmado/);
    await screen.findByText(/No pudimos actualizar saldo e historial/);
    expect(screen.getByText("100 puntos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar misma operación" })).not.toBeInTheDocument();
  });

  it("paginates without losing existing movements", async () => {
    const row = { id: "movement1", type: "COMPENSATION", delta: "100", balanceAfter: "100", version: "1", reason: "Corrección", actorId, createdAt: "2026-11-25T12:00:00Z" };
    mocks.movements.mockResolvedValueOnce({ data: [row], nextCursor: "1" }).mockResolvedValueOnce({ data: [{ ...row, id: "movement2", reason: "Segundo", version: "2" }], nextCursor: null });
    await open();
    fireEvent.click(screen.getByRole("tab", { name: "Historial de movimientos" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar más movimientos" }));
    await screen.findByText("Segundo");
    expect(screen.getByText("Corrección")).toBeInTheDocument();
    expect(mocks.movements).toHaveBeenLastCalledWith(user.id, "1");
    expect(screen.queryByRole("button", { name: "Cargar más movimientos" })).not.toBeInTheDocument();
  });

  it("does not dispatch if pending-operation persistence fails", async () => {
    await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    review(); confirm();
    await screen.findByText(/No se envió el ajuste/);
    expect(mocks.adjust).not.toHaveBeenCalled();
  });

  it("does not show another actor's pending operation", async () => {
    sessionStorage.setItem(attemptStorageKey("another-actor", user.id), JSON.stringify({ key, delta: "300", reason: "Ajeno" }));
    await open();
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue("");
    expect(screen.queryByText(/Ajeno/)).not.toBeInTheDocument();
  });

  it("contains keyboard focus, does not dismiss by backdrop and supports Escape when idle", async () => {
    const { onClose } = await open();
    const dialog = screen.getByRole("dialog");
    dialog.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Actualizar saldo e historial" })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Revisar ajuste" })).toHaveFocus();
    fireEvent.click(screen.getByRole("presentation"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("loads under StrictMode and ignores stale responses from an unmounted recipient", async () => {
    const old = deferred<{ userId: string; balance: string; version: string }>();
    mocks.wallet.mockReturnValueOnce(old.promise);
    const view = render(<StrictMode><StaffPointsDialog actorId={actorId} user={user} onClose={vi.fn()} /></StrictMode>);
    await screen.findByText("100 puntos");
    view.unmount();
    const other = { ...user, id: anotherKey, name: "Otra persona" };
    mocks.wallet.mockResolvedValue({ userId: other.id, balance: "250", version: "2" });
    render(<StaffPointsDialog actorId={actorId} user={other} onClose={vi.fn()} />);
    await screen.findByText("250 puntos");
    await act(async () => old.resolve({ userId: user.id, balance: "999", version: "1" }));
    expect(screen.queryByText("999 puntos")).not.toBeInTheDocument();
  });
});
