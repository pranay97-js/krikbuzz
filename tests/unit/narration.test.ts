import { afterEach, expect, it, vi } from "vitest";
import { narrate } from "../../apps/worker/ai";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function setup() {
  vi.stubEnv("AI_KEY", "test");
  vi.stubEnv("AI_PROVIDER", "gemini");
  const deadlines = vi.spyOn(AbortSignal, "timeout");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, deadlines };
}
const timeout = new DOMException("Deadline", "TimeoutError");
const response = (line: string) =>
  Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ line }) }] } }],
  });
it.each(["ask", "summary", "commentary"] as const)(
  "retries %s with a fresh deadline",
  async (kind) => {
    const { fetchMock, deadlines } = setup();
    fetchMock
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce(response("Four."));
    await expect(narrate({}, ["Four."], kind)).resolves.toBe("Four.");
    expect(deadlines.mock.calls.map(([ms]) => ms)).toEqual(
      kind !== "ask" ? [8000, 4000] : [3000, 2000],
    );
    expect(fetchMock.mock.calls[0][1].signal).not.toBe(
      fetchMock.mock.calls[1][1].signal,
    );
  },
);
it("never accepts invented summary text after a timeout", async () => {
  const { fetchMock } = setup();
  fetchMock
    .mockRejectedValueOnce(timeout)
    .mockResolvedValueOnce(response("999 runs."));
  await expect(narrate({}, ["Four."], "summary")).rejects.toThrow(
    "Invalid facts",
  );
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("bounds the number of summary attempts", async () => {
  const { fetchMock } = setup();
  fetchMock.mockRejectedValue(timeout);
  await expect(narrate({}, ["Four."], "summary")).rejects.toBe(timeout);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("does not spend a timeout retry on a quota response", async () => {
  const { fetchMock } = setup();
  fetchMock.mockResolvedValueOnce(new Response("", { status: 429 }));
  await expect(narrate({}, ["Four."], "ask")).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
