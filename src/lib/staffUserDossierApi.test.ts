import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDossierUserNames } from "./staffUserDossierApi";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("./apiClient", () => ({ apiClient: { get } }));

describe("nombres del expediente", () => {
  beforeEach(() => { get.mockReset(); });

  it("resuelve una vez cada usuario y respeta el límite de 100 por consulta", async () => {
    get.mockImplementation((_path, config) =>
      Promise.resolve({
        data: config.params.ids.map((id: string) => ({
          id,
          name: `Nombre ${id}`,
        })),
      }),
    );
    const ids = Array.from({ length: 205 }, (_, index) => `id-${index}`);
    const signal = new AbortController().signal;
    const names = await getDossierUserNames([...ids, ...ids], signal);
    expect(Object.keys(names)).toHaveLength(205);
    expect(names["id-204"]).toBe("Nombre id-204");
    expect(get).toHaveBeenCalledTimes(3);
    expect(
      get.mock.calls.map(([, config]) => config.params.ids.length),
    ).toEqual([100, 100, 5]);
    for (const [url, config] of get.mock.calls) {
      expect(url).toBe("/admin/users/names");
      expect(config.signal).toBe(signal);
      expect(config.paramsSerializer).toEqual({ indexes: null });
    }
  });

  it("no consulta usuarios si no hay responsables ni reportantes", async () => {
    expect(await getDossierUserNames([], new AbortController().signal)).toEqual(
      {},
    );
    expect(get).not.toHaveBeenCalled();
  });
});
