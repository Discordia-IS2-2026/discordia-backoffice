import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useManualRefresh } from "./useManualRefresh";

describe("actualización manual de staff", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("no consulta por tiempo, foco, visibilidad ni cambios en otras pestañas", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useManualRefresh(load));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "discordia.staff.updated",
          newValue: "changed",
        }),
      );
      window.dispatchEvent(new Event("discordia:staff-data-changed"));
    });
    expect(load).not.toHaveBeenCalled();
    await act(async () => result.current.refresh());
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.lastUpdated).toBeInstanceOf(Date);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("evita consultas superpuestas y cancela al salir", async () => {
    let finish!: () => void;
    const load = vi.fn<(signal: AbortSignal) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { result, unmount } = renderHook(() => useManualRefresh(load));
    act(() => {
      result.current.refresh();
      result.current.refresh();
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);
    await act(async () => finish());
    expect(result.current.refreshing).toBe(false);
    act(() => result.current.refresh());
    const signal = load.mock.calls[1][0];
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("solo reintenta un error cuando se solicita otra actualización", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const { result } = renderHook(() => useManualRefresh(load));
    await act(async () => result.current.refresh());
    expect(result.current.failed).toBe(true);
    expect(result.current.lastUpdated).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => result.current.refresh());
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.failed).toBe(false);
    expect(result.current.lastUpdated).toBeInstanceOf(Date);
  });

  it("no consulta mientras hay una operación ni al cerrarla", async () => {
    const load = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ paused }) => useManualRefresh(load, { paused }),
      {
        initialProps: { paused: true },
      },
    );
    act(() => result.current.refresh());
    rerender({ paused: false });
    expect(load).not.toHaveBeenCalled();
    await act(async () => result.current.refresh());
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("cancela una consulta bloqueada y permite reintentar manualmente", async () => {
    const load = vi.fn(
      (signal: AbortSignal) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        }),
    );
    const { result } = renderHook(() => useManualRefresh(load));
    act(() => result.current.refresh());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(load.mock.calls[0][0].aborted).toBe(true);
    expect(result.current.failed).toBe(true);
    expect(result.current.refreshing).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);
    act(() => result.current.refresh());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("bloquea la actualización sin conexión y no consulta al reconectar", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const load = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useManualRefresh(load));
    act(() => result.current.refresh());
    expect(load).not.toHaveBeenCalled();
    expect(result.current.offline).toBe(true);
    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current.offline).toBe(false);
    expect(load).not.toHaveBeenCalled();
    await act(async () => result.current.refresh());
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("cancela la consulta al cambiar filtros o abrir un formulario", () => {
    const load = vi.fn<(signal: AbortSignal) => Promise<void>>(
      () => new Promise<void>(() => {}),
    );
    const { result, rerender } = renderHook(
      ({ resetKey, paused }) => useManualRefresh(load, { resetKey, paused }),
      { initialProps: { resetKey: "first", paused: false } },
    );
    act(() => result.current.refresh());
    const first = load.mock.calls[0][0];
    rerender({ resetKey: "second", paused: false });
    expect(first.aborted).toBe(true);
    expect(result.current.lastUpdated).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    act(() => result.current.refresh());
    const second = load.mock.calls[1][0];
    rerender({ resetKey: "second", paused: true });
    expect(second.aborted).toBe(true);
  });
});
