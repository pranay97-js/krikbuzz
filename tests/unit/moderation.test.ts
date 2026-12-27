import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { moderate } from "../../apps/worker/ai";

const fetchMock = vi.fn();
const timeout = new DOMException("Provider timed out", "TimeoutError");
beforeEach(() => {
  vi.stubEnv("AI_KEY", "test");
  vi.stubEnv("AI_PROVIDER", "gemini");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([true, false])(
  "uses the second moderation decision after a timeout (%s)",
  async (safe) => {
    fetchMock.mockRejectedValueOnce(timeout).mockResolvedValueOnce(
      Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ safe }) }] } },
        ],
      }),
    );
    await expect(moderate("A test message")).resolves.toBe(safe);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].signal).not.toBe(
      fetchMock.mock.calls[0][1].signal,
    );
  },
);
it("stops after one retry and propagates the second timeout", async () => {
  fetchMock.mockRejectedValue(timeout);
  await expect(moderate("A test message")).rejects.toBe(timeout);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it.each([429, 401, 200])(
  "never retries a rejected or malformed decision (%i)",
  async (status) => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status }));
    await expect(moderate("A test message")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  },
);
