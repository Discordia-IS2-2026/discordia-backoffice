import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  fireEvent.change(screen.getByLabelText("Cantidad de puntos"), { target: { value: delta } });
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
    expect(screen.getByRole("group", { name: "Confirmar ajuste" })).toHaveTextContent("Quitar 25 puntos");
    expect(screen.getByRole("group")).toHaveTextContent("Persona");
    expect(screen.getByRole("group")).toHaveTextContent("Corrección justificada");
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
    expect(screen.getByLabelText("Cantidad de puntos")).toHaveValue(delta);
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
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeDisabled();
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
    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveFocus();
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
