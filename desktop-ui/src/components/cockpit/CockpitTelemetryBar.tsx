import {
  AlertTriangle,
  Coffee,
  Navigation,
  Package,
  Radar,
  RefreshCw,
  X,
} from 'lucide-react'
import { formatClockShort } from './cockpitUtils'
import type { TelemetryFilter } from './cockpitUtils'

interface CockpitTelemetryBarProps {
  pendingCount: number
  onRouteCount: number
  restingCount: number
  delayRiskCount: number
  activeFilter: TelemetryFilter
  onFilterChange: (next: TelemetryFilter) => void
  lastUpdatedAt: Date | null
  refreshing: boolean
  onRefresh: () => void
}

export function CockpitTelemetryBar({
  pendingCount,
  onRouteCount,
  restingCount,
  delayRiskCount,
  activeFilter,
  onFilterChange,
  lastUpdatedAt,
  refreshing,
  onRefresh,
}: CockpitTelemetryBarProps) {
  const toggleFilter = (key: TelemetryFilter) => {
    onFilterChange(activeFilter === key ? 'ALL' : key)
  }

  return (
    <div className="flex min-h-[38px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1 dark:border-[#1F2937] dark:bg-[#111827]">
      {/* Sol: Canlı Telemetriya & Gecikmə Radarı Filtr Çipləri */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 hidden items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase sm:inline-flex dark:text-slate-400">
          <Radar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          Komanda Zolağı
        </span>

        <button
          type="button"
          onClick={() => toggleFilter('PENDING')}
          className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
            activeFilter === 'PENDING'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80'
          }`}
        >
          <Package className="h-3 w-3" />
          Gözləyən ({pendingCount})
        </button>

        <button
          type="button"
          onClick={() => toggleFilter('ON_ROUTE')}
          className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
            activeFilter === 'ON_ROUTE'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80'
          }`}
        >
          <Navigation className="h-3 w-3" />
          Yoldadır ({onRouteCount})
        </button>

        <button
          type="button"
          onClick={() => toggleFilter('RESTING')}
          className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
            activeFilter === 'RESTING'
              ? 'bg-amber-700 text-white shadow-xs'
              : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Coffee className="h-3 w-3 text-amber-600 dark:text-amber-400" />
          İstirahətdə ({restingCount})
        </button>

        <button
          type="button"
          onClick={() => toggleFilter('DELAY_RISK')}
          className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-bold tabular-nums transition ${
            activeFilter === 'DELAY_RISK'
              ? 'bg-rose-600 text-white shadow-xs'
              : delayRiskCount > 0
                ? 'border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-950/90'
                : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <AlertTriangle
            className={`h-3 w-3 ${
              activeFilter === 'DELAY_RISK'
                ? 'text-white'
                : delayRiskCount > 0
                  ? 'animate-pulse text-rose-600 dark:text-rose-400'
                  : 'text-slate-400'
            }`}
          />
          Gecikmə Riski ({delayRiskCount})
        </button>

        {activeFilter !== 'ALL' && (
          <button
            type="button"
            onClick={() => onFilterChange('ALL')}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-3 w-3" />
            Sıfırla
          </button>
        )}
      </div>

      {/* Sağ: Son yenilənmə vaxtı və əllə Yenilə düyməsi */}
      <div className="flex items-center gap-2.5">
        <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          Son yenilənmə:{' '}
          <strong className="font-mono text-slate-700 dark:text-slate-200">
            {formatClockShort(lastUpdatedAt)}
          </strong>
        </span>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>
    </div>
  )
}
