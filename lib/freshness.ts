// Status thresholds for the age of a table's newest record.
// Lakehouse Orb tables load once daily (~23:45 UTC), so a healthy table can be
// 16-40h old. Thresholds match dbt source freshness for these tables
// (warn_after 36h is "Delayed", past 48h is "Stale"). This measures record age, not load
// health: a low-churn table (coupons, plans) can be older than 48h with no missed load.
export const FRESH_MAX_HOURS = 36
export const DELAYED_MAX_HOURS = 48

export type FreshnessLevel = "fresh" | "delayed" | "stale"

export interface FreshnessStatus {
  level: FreshnessLevel
  label: string
  badgeColor: string
  dotColor: string
}

const STATUSES: Record<FreshnessLevel, FreshnessStatus> = {
  fresh: {
    level: "fresh",
    label: "Fresh",
    badgeColor: "bg-emerald-500/20 text-emerald-400",
    dotColor: "bg-emerald-500",
  },
  delayed: {
    level: "delayed",
    label: "Delayed",
    badgeColor: "bg-amber-500/20 text-amber-400",
    dotColor: "bg-amber-500",
  },
  stale: {
    level: "stale",
    label: "Stale",
    badgeColor: "bg-red-500/20 text-red-400",
    dotColor: "bg-red-500",
  },
}

export function getFreshnessStatus(date: Date, now: Date = new Date()): FreshnessStatus {
  const ageHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60)
  if (ageHours < FRESH_MAX_HOURS) return STATUSES.fresh
  if (ageHours <= DELAYED_MAX_HOURS) return STATUSES.delayed
  return STATUSES.stale
}
