import { describe, expect, it, vi } from "vitest";
import { createSeoRefresher } from "./seo";
import type { DataStatus } from "./station-store";

const status: DataStatus = {
  source: "daily",
  sourceDate: "2026-12-17T23:00:00.000Z",
  fetchedAt: "2026-12-19T10:00:00.000Z",
  stale: true,
  upstreamError: null,
};

describe("createSeoRefresher", () => {
  it("revalidates the SEO pages once per new data and again when the data or its state changes", () => {
    const revalidate = vi.fn();
    const refresh = createSeoRefresher(revalidate);

    refresh(status);
    refresh({ ...status, fetchedAt: "2026-12-19T10:05:00.000Z" });
    expect(revalidate).toHaveBeenCalledTimes(1);

    refresh({ ...status, source: "official", sourceDate: "2026-12-19T10:30:00.000Z", stale: false });
    refresh({ ...status, source: "official", sourceDate: "2026-12-19T10:30:00.000Z", stale: true });
    expect(revalidate).toHaveBeenCalledTimes(3);
  });
});
