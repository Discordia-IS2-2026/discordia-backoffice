import { beforeEach, describe, expect, it, vi } from "vitest";
import { adjustStaffPoints, clearAttempt, getStaffMovements, getStaffWallet, pointsFailure, readAttempt, saveAttempt } from "./staffPointsApi";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("./apiClient", () => ({ apiClient: mocks }));
const id = "00000000-0000-4000-8000-000000000002";
const attempt = { key: "00000000-0000-4000-8000-000000000003", delta: "-100", reason: "Corrección" };
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });
describe("staff points HTTP contract", () => {
  it("fences saved attempts against late responses and other in-flight operations", () => {
    saveAttempt("pending", attempt);
    const next = { ...attempt, key: "00000000-0000-4000-8000-000000000004" };
    expect(() => saveAttempt("pending", next)).toThrow();
    clearAttempt("pending", attempt.key);
    saveAttempt("pending", next);
    clearAttempt("pending", attempt.key);
    expect(readAttempt("pending")).toEqual(next);
    expect(() => saveAttempt("pending", attempt)).toThrow();
  });
  it("uses the authenticated client without accepting an actor or balance in the payload", async () => {
    mocks.post.mockResolvedValue({ data: { data: { userId: id, delta: "-100", type: "COMPENSATION", operationId: "operation", balanceKind: "AFTER_MOVEMENT", balanceAfter: "0" } } });
    await adjustStaffPoints(id, attempt);
    expect(mocks.post).toHaveBeenCalledWith(`/billing/staff/users/${id}/point-adjustments`,
      { delta: "-100", reason: "Corrección" }, { headers: { "Idempotency-Key": attempt.key }, timeout: 15000 });
  });
  it("reads bigint strings without losing precision", async () => {
    mocks.get.mockResolvedValue({ data: { data: { userId: id, balance: "9007199254740993", version: "2" } } });
    expect((await getStaffWallet(id)).balance).toBe("9007199254740993");
  });
  it("sends only supported cursor and limit query parameters", async () => {
    mocks.get.mockResolvedValue({ data: { data: [], nextCursor: null } });
    await getStaffMovements(id, "50");
    expect(mocks.get).toHaveBeenCalledWith(`/billing/staff/users/${id}/wallet/movements`, { params: { cursor: "50", limit: 50 }, signal: undefined });
  });
  it("does not interpret unexpected responses as confirmed operations or empty wallets", async () => {
    mocks.post.mockResolvedValue({ data: {} });
    await expect(adjustStaffPoints(id, attempt)).rejects.toThrow();
    mocks.get.mockResolvedValue({ data: {} });
    await expect(getStaffWallet(id)).rejects.toThrow();
    await expect(getStaffMovements(id)).rejects.toThrow();
  });
  it("parses HTTP-date Retry-After and distinguishes definitive rejection from uncertainty", () => {
    const failure = pointsFailure({ isAxiosError: true, response: { status: 429, headers: { "retry-after": new Date(Date.now() + 60000).toUTCString() }, data: {} } });
    expect(failure.retryAt).toBeGreaterThan(Date.now());
    expect(failure.definitive).toBe(false);
    expect(pointsFailure({ isAxiosError: true, response: { status: 409, data: { code: "WALLET_INSUFFICIENT_FUNDS" } } }).definitive).toBe(true);
  });
});
