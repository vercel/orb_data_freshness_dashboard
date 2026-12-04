import { expect, it } from "vitest"
import { DELAYED_MAX_HOURS, FRESH_MAX_HOURS, getFreshnessStatus } from "./freshness"

const now = new Date("2026-12-04T15:00:00Z")
const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000)

it("uses dbt source freshness thresholds for a once-daily load", () => {
  expect(FRESH_MAX_HOURS).toBe(36)
  expect(DELAYED_MAX_HOURS).toBe(48)
})

it("treats normal daily batch lag (up to ~40h before a load lands) as not stale", () => {
  expect(getFreshnessStatus(hoursAgo(1), now).label).toBe("Fresh")
  expect(getFreshnessStatus(hoursAgo(16), now).label).toBe("Fresh")
  expect(getFreshnessStatus(hoursAgo(35.9), now).label).toBe("Fresh")
  expect(getFreshnessStatus(hoursAgo(40), now).label).toBe("Delayed")
})

it("marks 36-48h as Delayed and anything older as Stale", () => {
  expect(getFreshnessStatus(hoursAgo(36), now).level).toBe("delayed")
  expect(getFreshnessStatus(hoursAgo(48), now).level).toBe("delayed")
  expect(getFreshnessStatus(hoursAgo(48.1), now).level).toBe("stale")
  expect(getFreshnessStatus(hoursAgo(24 * 7), now).level).toBe("stale")
})
