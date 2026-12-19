import { describe, expect, it } from "vitest";
import { openStatus, parseSchedule } from "./schedule";

const at = (iso: string) => new Date(iso);

describe("parseSchedule", () => {
  it("parses 24h every day", () => {
    expect(parseSchedule("L-D: 24H")).toEqual(Array.from({ length: 7 }, () => [[0, 1440]]));
  });

  it("parses multiple day groups and split shifts", () => {
    const week = parseSchedule("L-J: 00:00-02:00 y 06:00-23:59; V-S: 00:00-23:59; D: 00:00-02:00 y 06:00-23:59")!;
    expect(week[0]).toEqual([
      [0, 120],
      [360, 1440],
    ]);
    expect(week[4]).toEqual([[0, 1440]]);
    expect(week[6]).toEqual([
      [0, 120],
      [360, 1440],
    ]);
  });

  it("accepts single-digit hours and stray spaces seen in real data", () => {
    expect(parseSchedule("L-S: 8:00 -21:00; D: 08:00-14:00 y 16:00-21:00")![0]).toEqual([[480, 1260]]);
  });

  it("leaves days not listed as closed", () => {
    expect(parseSchedule("L-S: 07:00-22:00")![6]).toEqual([]);
  });

  it("returns null for formats it cannot read reliably", () => {
    expect(parseSchedule("")).toBeNull();
    expect(parseSchedule("Consultar")).toBeNull();
    expect(parseSchedule("L-D: 06:00-06:00")).toBeNull();
  });
});

describe("openStatus", () => {
  it("uses peninsular time", () => {
    expect(openStatus("L-D: 07:00-22:00", "02", at("2026-12-16T05:30:00Z"))).toBe("closed");
    expect(openStatus("L-D: 07:00-22:00", "02", at("2026-12-16T06:30:00Z"))).toBe("open");
  });

  it("uses Canary time for Las Palmas and Santa Cruz de Tenerife", () => {
    expect(openStatus("L-D: 07:00-22:00", "35", at("2026-12-16T06:30:00Z"))).toBe("closed");
    expect(openStatus("L-D: 07:00-22:00", "38", at("2026-12-16T07:30:00Z"))).toBe("open");
  });

  it("handles closed days", () => {
    expect(openStatus("L-S: 07:00-22:00", "28", at("2026-12-20T12:00:00Z"))).toBe("closed");
  });

  it("handles overnight intervals that cross midnight", () => {
    expect(openStatus("L-D: 22:00-06:00", "28", at("2026-12-16T03:00:00Z"))).toBe("open");
    expect(openStatus("L-D: 22:00-06:00", "28", at("2026-12-16T12:00:00Z"))).toBe("closed");
  });

  it("is unknown when the schedule cannot be parsed", () => {
    expect(openStatus("Consultar", "28", at("2026-12-16T12:00:00Z"))).toBe("unknown");
  });
});
