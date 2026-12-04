import { afterEach, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { getDashboardSession } from "@/lib/auth"
import { querySnowflake } from "@/lib/snowflake"
import DashboardPage from "./page"

vi.mock("@/lib/auth", () => ({ getDashboardSession: vi.fn(), isAuthConfigured: vi.fn(() => true) }))
vi.mock("@/lib/snowflake", () => ({ querySnowflake: vi.fn() }))

afterEach(() => vi.unstubAllEnvs())

it("returns only a generic response without querying Snowflake for a denied visitor", async () => {
  vi.mocked(getDashboardSession).mockResolvedValue(null)
  const html = renderToStaticMarkup(await DashboardPage())

  expect(html).toContain("Access restricted")
  expect(html).toContain("/api/auth/signin")
  expect(html).not.toContain("ORB_DATA_CONNECT")
  expect(html).not.toContain("sources/orb")
  expect(html).not.toContain("TABLE_NAME")
  expect(querySnowflake).not.toHaveBeenCalled()
})

it("explains the daily batch lag and batch-aware status thresholds to an authorized viewer", async () => {
  vi.mocked(getDashboardSession).mockResolvedValue({ user: { email: "a@vercel.com" }, expires: "" })
  vi.mocked(querySnowflake).mockReturnValue(new Promise(() => {}))
  const html = renderToStaticMarkup(await DashboardPage())

  expect(html).toContain("LAKEZERO_FINANCE")
  expect(html).toContain("status by age of newest record")
  expect(html).toContain("Orb lakehouse tables load once daily (~23:45 UTC). Status is the age of the newest record in each table, not load health: records up to ~40h old are normal, and low-churn tables (coupons, plans) can be older with no missed load.")
  expect(html).toContain("Fresh (&lt;36h)")
  expect(html).toContain("Delayed (36–48h)")
  expect(html).toContain("Stale (&gt;48h)")
  expect(html).not.toContain("Outdated")
})
