import { Suspense } from "react"
import { querySnowflake } from "@/lib/snowflake"
import { getDashboardSession, isAuthConfigured } from "@/lib/auth"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"

export const dynamic = "force-dynamic"

interface TableFreshness {
  TABLE_NAME: string
  LATEST_TIMESTAMP: string | number | Date
  TIMESTAMP_COLUMN: string
}

async function getTableFreshness(): Promise<TableFreshness[]> {
  // Lakehouse Orb current-state tables (o2flow, loaded from Orb's S3 export).
  // Freshness is MAX(updated_at), the merge watermark o2flow and dbt source freshness use.
  // Cast to TIMESTAMP_TZ so the SDK returns the same type the old DWH_RAW (legacy) columns did.
  const query = `
    SELECT 'adjustment_current' AS TABLE_NAME, MAX("updated_at")::TIMESTAMP_TZ AS LATEST_TIMESTAMP, 'updated_at' AS TIMESTAMP_COLUMN FROM LAKEZERO_FINANCE."sources/orb"."adjustment_current"
    UNION ALL
    SELECT 'coupon_redemption_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."coupon_redemption_current"
    UNION ALL
    SELECT 'coupon_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."coupon_current"
    UNION ALL
    SELECT 'credit_ledger_entry_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."credit_ledger_entry_current"
    UNION ALL
    SELECT 'customer_balance_transaction_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."customer_balance_transaction_current"
    UNION ALL
    SELECT 'customer_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."customer_current"
    UNION ALL
    SELECT 'daily_line_item_revenue_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."daily_line_item_revenue_current"
    UNION ALL
    SELECT 'invoice_line_item_billing_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."invoice_line_item_billing_current"
    UNION ALL
    SELECT 'invoice_metadata_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."invoice_metadata_current"
    UNION ALL
    SELECT 'plan_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."plan_current"
    UNION ALL
    SELECT 'price_interval_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."price_interval_current"
    UNION ALL
    SELECT 'subscription_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."subscription_current"
    UNION ALL
    SELECT 'subscription_version_current', MAX("updated_at")::TIMESTAMP_TZ, 'updated_at' FROM LAKEZERO_FINANCE."sources/orb"."subscription_version_current"
    ORDER BY LATEST_TIMESTAMP DESC
  `
  return querySnowflake<TableFreshness>(query)
}

function parseSnowflakeTimestamp(timestamp: string | number | Date): Date {
  // Handle if it's already a Date
  if (timestamp instanceof Date) {
    return timestamp
  }
  
  // Handle if it's a number (epoch seconds or milliseconds)
  if (typeof timestamp === "number") {
    // If it's in seconds (less than year 3000 in ms), convert to ms
    if (timestamp < 100000000000) {
      return new Date(timestamp * 1000)
    }
    return new Date(timestamp)
  }
  
  // Handle string format "epoch.nanoseconds offset"
  if (typeof timestamp === "string") {
    const [epochPart] = timestamp.split(" ")
    const [seconds] = epochPart.split(".")
    return new Date(Number(seconds) * 1000)
  }
  
  return new Date()
}

function formatDate(date: Date): string {
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
}

function getRelativeTime(date: Date): string {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffHours / 24)

  if (diffHours < 1) {
    const diffMinutes = Math.floor(diffMs / (1000 * 60))
    return `${diffMinutes}m ago`
  }
  if (diffHours < 24) {
    return `${diffHours}h ago`
  }
  return `${diffDays}d ago`
}

function getFreshnessStatus(date: Date): { label: string; color: string } {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffHours = diffMs / (1000 * 60 * 60)

  if (diffHours < 24) {
    return { label: "Fresh", color: "bg-emerald-500/20 text-emerald-400" }
  }
  if (diffHours < 72) {
    return { label: "Stale", color: "bg-amber-500/20 text-amber-400" }
  }
  return { label: "Outdated", color: "bg-red-500/20 text-red-400" }
}

function StatusDot({ date }: { date: Date }) {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffHours = diffMs / (1000 * 60 * 60)

  let color = "bg-emerald-500"
  if (diffHours >= 72) {
    color = "bg-red-500"
  } else if (diffHours >= 24) {
    color = "bg-amber-500"
  }

  return (
    <span className={`inline-block h-2 w-2 rounded-full ${color}`} />
  )
}

function TableSkeleton() {
  return (
    <div className="space-y-1">
      {Array.from({ length: 13 }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-none" />
      ))}
    </div>
  )
}

async function FreshnessTable() {
  let data: TableFreshness[]
  
  try {
    data = await getTableFreshness()
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error"
    const isTokenMissing = errorMessage.includes("ENOENT") && errorMessage.includes("token")
    
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
        <div className="rounded-full bg-amber-500/10 p-3 mb-4">
          <svg className="h-6 w-6 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h3 className="text-foreground font-medium mb-1">
          {isTokenMissing ? "Snowflake Not Connected" : "Connection Error"}
        </h3>
        <p className="text-muted-foreground text-sm max-w-sm">
          {isTokenMissing 
            ? "The Snowflake session token is not available. This dashboard requires a valid Snowflake connection."
            : errorMessage}
        </p>
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow className="border-border/50 hover:bg-transparent">
          <TableHead className="text-muted-foreground font-normal text-xs uppercase tracking-wider">Table</TableHead>
          <TableHead className="text-muted-foreground font-normal text-xs uppercase tracking-wider">Latest Record</TableHead>
          <TableHead className="text-muted-foreground font-normal text-xs uppercase tracking-wider">Column</TableHead>
          <TableHead className="text-muted-foreground font-normal text-xs uppercase tracking-wider text-right">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((row) => {
          const date = parseSnowflakeTimestamp(row.LATEST_TIMESTAMP)
          const status = getFreshnessStatus(date)
          return (
            <TableRow key={row.TABLE_NAME} className="border-border/50">
              <TableCell>
                <div className="flex items-center gap-3">
                  <StatusDot date={date} />
                  <code className="font-mono text-sm text-foreground">
                    {row.TABLE_NAME}
                  </code>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-col">
                  <span className="text-foreground font-mono text-sm">
                    {formatDate(date)}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {getRelativeTime(date)}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                  {row.TIMESTAMP_COLUMN}
                </code>
              </TableCell>
              <TableCell className="text-right">
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${status.color}`}>
                  {status.label}
                </span>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

export default async function DashboardPage() {
  const session = await getDashboardSession()
  if (!session) {
    return (
      <main className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold text-foreground">Access restricted</h1>
        <p className="text-muted-foreground">Sign in with an authorized work account to continue.</p>
        {isAuthConfigured() && (
          <a className="underline text-foreground" href="/api/auth/signin?callbackUrl=%2F">
            Sign in
          </a>
        )}
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-6 py-16">
        <header className="mb-10">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Orb Lakehouse
          </h1>
          <p className="mt-2 text-muted-foreground">
            Data freshness for{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm text-foreground">
              LAKEZERO_FINANCE."sources/orb"
            </code>
          </p>
        </header>

        <div className="rounded-lg border border-border/50 overflow-hidden">
          <Suspense fallback={<TableSkeleton />}>
            <FreshnessTable />
          </Suspense>
        </div>
        
        <footer className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
          <span>13 tables</span>
          <span className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              Fresh (&lt;24h)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
              Stale (1-3d)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-red-500" />
              Outdated (&gt;3d)
            </span>
          </span>
        </footer>
      </div>
    </main>
  )
}
