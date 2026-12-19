import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe2,
  Home,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { getMyShipmentsApi } from '../api/shipmentsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { PageResponse, ShipmentResponse } from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  formatDateTime,
  formatMoney,
} from '../utils/shipmentStyles'

export function MyShipmentsPage() {
  const { role, enums, getStatusLabel } = useAuth()
  const isDriver = role === 'DRIVER'

  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(0)
  const [size] = useState(15)

  const [pageData, setPageData] = useState<PageResponse<ShipmentResponse> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)

  const fetchMyShipments = useCallback(async () => {
    if (!isDriver) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await getMyShipmentsApi({
        page,
        size,
        sort: 'id,desc',
        status: statusFilter || undefined,
      })
      setPageData(result)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [isDriver, page, size, statusFilter])

  useEffect(() => {
    void fetchMyShipments()
  }, [fetchMyShipments])

  if (!isDriver) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Bu səhifə yalnız Sürücü hesabı üçündür
          </h2>
          <Link
            to={getDefaultRouteForRole(role)}
            className="mt-5 inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Öz bölməmə keç
          </Link>
        </div>
      </div>
    )
  }

  const shipments = pageData?.content ?? []
  const totalPages = pageData?.totalPages ?? 0
  const totalElements = pageData?.totalElements ?? 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Mənim Yüklərim</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sizə təyin olunmuş daşımalar · Cəmi{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">{totalElements}</span> yük
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(0)
            }}
            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">Bütün statuslar</option>
            {(enums?.statuses ?? []).map((st) => (
              <option key={st.code} value={st.code}>
                {st.displayName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void fetchMyShipments()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>
        </div>
      </div>

      <ErrorAlert error={error} />

      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && !pageData ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Yükləriniz yüklənir...</p>
          </div>
        ) : shipments.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <Package className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">
              Təyin olunmuş yük tapılmadı
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Dispetçer sizə yeni yük təyin etdikdə burada görünəcək.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">İzləmə №</th>
                  <th className="px-4 py-3.5">Marşrut / Çəki</th>
                  <th className="px-4 py-3.5">Planlaşdırılan vaxt</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Prioritet</th>
                  <th className="px-4 py-3.5 text-right">Məbləğ</th>
                  <th className="px-4 py-3.5 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shipments.map((s) => {
                  const statusStyle =
                    STATUS_BADGE_STYLES[s.status] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'
                  const priorityCode = s.priority || 'NORMAL'
                  const priorityStyle =
                    PRIORITY_BADGE_STYLES[priorityCode] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'

                  return (
                    <tr key={s.id} className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/70">
                      <td className="px-4 py-3.5 align-top">
                        <Link
                          to={`/shipments/${s.id}`}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 hover:underline"
                        >
                          {s.trackingNumber}
                        </Link>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {s.isInternational ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 dark:bg-indigo-950/45 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                              <Globe2 className="h-3 w-3" />
                              Beynəlxalq
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              <Home className="h-3 w-3" />
                              Daxili
                            </span>
                          )}
                          {s.isLate && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 dark:bg-rose-900/60 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              Gecikir
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {s.origin} → {s.destination}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {s.weight} kq
                          {s.distanceKm != null ? ` · ${s.distanceKm} km` : ''}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                        {formatDateTime(s.scheduledAt)}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle}`}
                        >
                          {s.statusDisplayName || getStatusLabel(s.status)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${priorityStyle}`}
                        >
                          {s.priorityDisplayName || priorityCode}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right align-top font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatMoney(s.totalCost, s.currency)}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top">
                        <Link
                          to={`/shipments/${s.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/45 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 transition hover:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          İdarə et
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalElements > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              Cəmi <strong>{totalElements}</strong> yük (Səhifə {page + 1} /{' '}
              {Math.max(1, totalPages)})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" />
                Əvvəlki
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45"
              >
                Növbəti
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
