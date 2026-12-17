import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Flame,
  Globe2,
  Home,
  Kanban,
  Layers,
  Leaf,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Snowflake,
  Table2,
  TrendingDown,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { exportShipmentsExcelApi, getShipmentsApi } from '../api/shipmentsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { ShipmentFormModal } from '../components/ShipmentFormModal'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { PageResponse, ShipmentResponse } from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  formatMoney,
} from '../utils/shipmentStyles'

const SHIPMENT_KANBAN_COLUMNS: {
  key: string
  title: string
  statuses: string[]
  headerCls: string
  badgeCls: string
  dotCls: string
}[] = [
  {
    key: 'pending',
    title: 'Gözləyir',
    statuses: ['PENDING'],
    headerCls: 'bg-amber-50/80 border-amber-200',
    badgeCls: 'bg-amber-100 text-amber-800',
    dotCls: 'bg-amber-500',
  },
  {
    key: 'scheduled',
    title: 'Planlandı',
    statuses: ['SCHEDULED'],
    headerCls: 'bg-blue-50/80 border-blue-200',
    badgeCls: 'bg-blue-100 text-blue-800',
    dotCls: 'bg-blue-500',
  },
  {
    key: 'in_transit',
    title: 'Yoldadır',
    statuses: ['ON_ROUTE', 'TRANSIT', 'SERVICING'],
    headerCls: 'bg-sky-50/80 border-sky-200',
    badgeCls: 'bg-sky-100 text-sky-800',
    dotCls: 'bg-sky-500',
  },
  {
    key: 'customs',
    title: 'Gömrükdə',
    statuses: ['AT_BORDER', 'CUSTOMS_CLEARANCE'],
    headerCls: 'bg-purple-50/80 border-purple-200',
    badgeCls: 'bg-purple-100 text-purple-800',
    dotCls: 'bg-purple-500',
  },
  {
    key: 'completed',
    title: 'Çatdırıldı',
    statuses: ['COMPLETED'],
    headerCls: 'bg-emerald-50/80 border-emerald-200',
    badgeCls: 'bg-emerald-100 text-emerald-800',
    dotCls: 'bg-emerald-500',
  },
  {
    key: 'failed',
    title: 'Uğursuz/Ləğv',
    statuses: ['FAILED', 'REJECTED', 'CANCELLED'],
    headerCls: 'bg-rose-50/80 border-rose-200',
    badgeCls: 'bg-rose-100 text-rose-800',
    dotCls: 'bg-rose-500',
  },
]

export function ShipmentsPage() {
  const { role, enums, getStatusLabel } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const [searchParams, setSearchParams] = useSearchParams()

  const customerIdParam = searchParams.get('customerId')
  const parsedCustomerId =
    customerIdParam && Number.isFinite(Number(customerIdParam)) && Number(customerIdParam) > 0
      ? Number(customerIdParam)
      : undefined
  const customerNameParam = searchParams.get('customerName') || undefined

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table')
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [intlFilter, setIntlFilter] = useState<'all' | 'domestic' | 'international'>('all')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(15)

  const [pageData, setPageData] = useState<PageResponse<ShipmentResponse> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)

  const [exporting, setExporting] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingShipment, setEditingShipment] = useState<ShipmentResponse | null>(null)

  // Axtarış inputu üçün debounce
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(keywordInput.trim())
      setPage(0)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [keywordInput])

  const fetchShipments = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const isInternational =
        intlFilter === 'all' ? undefined : intlFilter === 'international'
      const result = await getShipmentsApi({
        page: viewMode === 'kanban' ? 0 : page,
        size: viewMode === 'kanban' ? 100 : size,
        sort: 'id,desc',
        status: statusFilter || undefined,
        isInternational,
        customerId: parsedCustomerId,
        keyword: keyword || undefined,
      })
      setPageData(result)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, viewMode, page, size, statusFilter, intlFilter, parsedCustomerId, keyword])

  useEffect(() => {
    void fetchShipments()
  }, [fetchShipments])

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => setToastMessage(null), 3500)
  }

  const handleExportExcel = async () => {
    setExporting(true)
    setError(null)
    try {
      const isInternational =
        intlFilter === 'all' ? undefined : intlFilter === 'international'
      const filename = await exportShipmentsExcelApi({
        status: statusFilter || undefined,
        isInternational,
      })
      showToast(`Excel faylı endirildi: ${filename}`)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setExporting(false)
    }
  }

  const handleResetFilters = () => {
    setKeywordInput('')
    setKeyword('')
    setStatusFilter('')
    setIntlFilter('all')
    if (parsedCustomerId !== undefined) {
      setSearchParams({})
    }
    setPage(0)
  }

  const clearCustomerFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('customerId')
    next.delete('customerName')
    setSearchParams(next)
    setPage(0)
  }

  const openCreateModal = () => {
    setEditingShipment(null)
    setModalOpen(true)
  }

  const openEditModal = (shipment: ShipmentResponse) => {
    setEditingShipment(shipment)
    setModalOpen(true)
  }

  const handleSaved = (saved: ShipmentResponse) => {
    setModalOpen(false)
    showToast(
      editingShipment
        ? `Yük yeniləndi: ${saved.trackingNumber}`
        : `Yeni yük yaradıldı: ${saved.trackingNumber}`,
    )
    void fetchShipments()
  }

  const shipments = useMemo(() => pageData?.content ?? [], [pageData])
  const totalPages = pageData?.totalPages ?? 0
  const totalElements = pageData?.totalElements ?? 0
  const hasFilters = Boolean(
    keywordInput || statusFilter || intlFilter !== 'all' || parsedCustomerId !== undefined,
  )

  const kanbanBuckets = useMemo(() => {
    const map: Record<string, ShipmentResponse[]> = {}
    for (const col of SHIPMENT_KANBAN_COLUMNS) {
      map[col.key] = []
    }
    for (const s of shipments) {
      const targetCol = SHIPMENT_KANBAN_COLUMNS.find((col) => col.statuses.includes(s.status))
      if (targetCol) {
        map[targetCol.key].push(s)
      }
    }
    return map
  }, [shipments])

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            Bu bölmə yalnız Admin və Dispetçer üçündür
          </h2>
          <Link
            to={getDefaultRouteForRole(role)}
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Öz bölməmə keç
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Başlıq və əməliyyat düymələri */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Yüklərin İdarəedilməsi</h2>
          <p className="text-xs text-slate-500">
            Cəmi <span className="font-semibold text-slate-700">{totalElements}</span> yük qeydi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Cədvəl / Lövhə (Kanban) keçidi */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Cədvəl
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'kanban'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Lövhə (Kanban)
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 text-emerald-600" />
            )}
            Excel Export (.xlsx)
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Yeni Yük
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toastMessage}
        </div>
      )}

      {/* Filtr paneli */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative min-w-[230px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="İzləmə №, çıxış və ya təyinat üzrə axtar..."
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(0)
          }}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          <option value="">Bütün statuslar</option>
          {(enums?.statuses ?? []).map((st) => (
            <option key={st.code} value={st.code}>
              {st.displayName}
            </option>
          ))}
        </select>

        <select
          value={intlFilter}
          onChange={(e) => {
            setIntlFilter(e.target.value as 'all' | 'domestic' | 'international')
            setPage(0)
          }}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          <option value="all">Daxili + Beynəlxalq</option>
          <option value="domestic">Yalnız Daxili</option>
          <option value="international">Yalnız Beynəlxalq</option>
        </select>

        {parsedCustomerId !== undefined && (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800">
            Müştəri: {customerNameParam || `#${parsedCustomerId}`}
            <button
              type="button"
              onClick={clearCustomerFilter}
              className="rounded-md p-0.5 text-violet-600 hover:bg-violet-100"
              aria-label="Müştəri filtrini təmizlə"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            <RotateCcw className="h-4 w-4" />
            Təmizlə
          </button>
        )}

        <button
          type="button"
          onClick={() => void fetchShipments()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      <ErrorAlert error={error} />

      {/* Cədvəl və ya Lövhə (Kanban) */}
      {viewMode === 'kanban' ? (
        loading && !pageData ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
            <p className="text-sm text-slate-500">Yüklər yüklənir...</p>
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="grid min-w-[1280px] grid-cols-6 gap-3.5">
              {SHIPMENT_KANBAN_COLUMNS.map((col) => {
                const items = kanbanBuckets[col.key] ?? []
                return (
                  <div
                    key={col.key}
                    className="flex min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-slate-100/70"
                  >
                    <div
                      className={`flex items-center justify-between rounded-t-2xl border-b px-3 py-2.5 ${col.headerCls}`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${col.dotCls}`} />
                        <h3 className="text-xs font-bold text-slate-900">{col.title}</h3>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${col.badgeCls}`}
                      >
                        {items.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2.5 p-2.5">
                      {items.length === 0 ? (
                        <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-300/80 text-xs text-slate-400">
                          Yük yoxdur
                        </div>
                      ) : (
                        items.map((s) => {
                          const priorityCode = s.priority || 'NORMAL'
                          const priorityStyle =
                            PRIORITY_BADGE_STYLES[priorityCode] ??
                            'bg-slate-100 text-slate-700 ring-slate-200'

                          return (
                            <Link
                              key={s.id}
                              to={`/shipments/${s.id}`}
                              className={`block rounded-xl border bg-white p-3 shadow-xs transition hover:border-blue-300 hover:shadow-md ${
                                s.lossMaking
                                  ? 'border-l-4 border-l-rose-500 border-rose-200'
                                  : 'border-slate-200'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1.5">
                                <span className="text-xs font-bold text-blue-700">
                                  {s.trackingNumber}
                                </span>
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                                >
                                  {s.priorityDisplayName || priorityCode}
                                </span>
                              </div>

                              <p className="mt-1.5 text-xs font-semibold text-slate-900">
                                {s.origin} → {s.destination}
                              </p>

                              <p className="mt-1 truncate text-[11px] text-slate-500">
                                {s.customerCompanyName || '—'}
                              </p>

                              {s.driver && (
                                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                                  Sürücü: {s.driver.firstName} {s.driver.lastName}
                                </p>
                              )}

                              <div className="mt-2 flex flex-wrap items-center gap-1">
                                {s.isInternational ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    <Globe2 className="h-2.5 w-2.5" />
                                    Beynəl.
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                    <Home className="h-2.5 w-2.5" />
                                    Daxili
                                  </span>
                                )}
                                {s.isLate && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    Gecikir
                                  </span>
                                )}
                                {s.lossMaking && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                    <TrendingDown className="h-2.5 w-2.5" />
                                    Zərər
                                  </span>
                                )}
                                {s.requiresRefrigeration && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200">
                                    <Snowflake className="h-2.5 w-2.5" />
                                    Reefer
                                  </span>
                                )}
                                {s.isHazmat && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200">
                                    <Flame className="h-2.5 w-2.5" />
                                    ADR
                                  </span>
                                )}
                                {s.isFoodGrade && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                    <Leaf className="h-2.5 w-2.5" />
                                    Qida
                                  </span>
                                )}
                                {s.tripNumber && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 ring-1 ring-violet-200">
                                    <Layers className="h-2.5 w-2.5" />
                                    {s.tripNumber}
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] tabular-nums">
                                <span className="font-bold text-slate-900">
                                  {formatMoney(s.totalCost, s.currency)}
                                </span>
                                {s.netProfit != null && (
                                  <span
                                    className={`font-bold ${
                                      s.lossMaking ? 'text-rose-600' : 'text-emerald-700'
                                    }`}
                                  >
                                    {s.marginPercent != null
                                      ? `${Number(s.marginPercent).toFixed(1)}%`
                                      : formatMoney(s.netProfit, s.currency)}
                                  </span>
                                )}
                              </div>
                            </Link>
                          )
                        })
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading && !pageData ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
              <p className="text-sm text-slate-500">Yüklər yüklənir...</p>
            </div>
          ) : shipments.length === 0 ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
              <Package className="h-11 w-11 text-slate-300" />
              <h3 className="mt-3 text-base font-bold text-slate-800">Yük tapılmadı</h3>
              <p className="mt-1 text-xs text-slate-500">
                {hasFilters
                  ? 'Seçilmiş filtrlərə uyğun yük yoxdur. Filtrləri təmizləyib yenidən yoxlayın.'
                  : 'İlk yük sifarişini yaratmaq üçün "Yeni Yük" düyməsini sıxın.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    <th className="px-4 py-3.5">İzləmə №</th>
                    <th className="px-4 py-3.5">Marşrut / Çəki</th>
                    <th className="px-4 py-3.5">Müştəri</th>
                    <th className="px-4 py-3.5">Sürücü</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Prioritet</th>
                    <th className="px-4 py-3.5 text-right">Yekun Qiymət</th>
                    <th className="px-4 py-3.5 text-right">Xalis Mənfəət / Marja</th>
                    <th className="px-4 py-3.5 text-right">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipments.map((s) => {
                    const statusStyle =
                      STATUS_BADGE_STYLES[s.status] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    const priorityCode = s.priority || 'NORMAL'
                    const priorityStyle =
                      PRIORITY_BADGE_STYLES[priorityCode] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    const canEdit = s.status === 'PENDING' || s.status === 'SCHEDULED'

                    return (
                      <tr
                        key={s.id}
                        className={`transition hover:bg-slate-50/80 ${
                          s.lossMaking ? 'bg-rose-50/35' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <Link
                            to={`/shipments/${s.id}`}
                            className="font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                          >
                            {s.trackingNumber}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {s.isInternational ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                                <Globe2 className="h-3 w-3" />
                                Beynəlxalq
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                <Home className="h-3 w-3" />
                                Daxili
                              </span>
                            )}
                            {s.isLate && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                                <AlertTriangle className="h-3 w-3" />
                                Gecikir
                              </span>
                            )}
                            {s.lossMaking && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                                <TrendingDown className="h-3 w-3" />
                                Zərər
                              </span>
                            )}
                            {s.requiresRefrigeration && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-700 ring-1 ring-cyan-200">
                                <Snowflake className="h-3 w-3" />
                                Reefer
                              </span>
                            )}
                            {s.isHazmat && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700 ring-1 ring-orange-200">
                                <Flame className="h-3 w-3" />
                                ADR
                              </span>
                            )}
                            {s.isFoodGrade && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                <Leaf className="h-3 w-3" />
                                Qida
                              </span>
                            )}
                            {s.tripId && s.tripNumber && (
                              <Link
                                to={`/trips/${s.tripId}`}
                                className="inline-flex items-center gap-0.5 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100"
                              >
                                <Layers className="h-3 w-3" />
                                {s.tripNumber}
                              </Link>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-slate-900">
                            {s.origin} → {s.destination}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {s.weight} kq
                            {s.volumeM3 != null ? ` · ${s.volumeM3} m³` : ''}
                            {s.palletCount != null ? ` · ${s.palletCount} palet` : ''}
                            {s.distanceKm != null ? ` · ${s.distanceKm} km` : ''}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-slate-800">
                            {s.customerCompanyName || '—'}
                          </p>
                          {s.customerFullName && (
                            <p className="text-xs text-slate-500">{s.customerFullName}</p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {s.driver ? (
                            <div>
                              <p className="font-medium text-slate-800">
                                {s.driver.firstName} {s.driver.lastName}
                              </p>
                              <p className="text-xs text-slate-500">{s.driver.vehiclePlate}</p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Təyin edilməyib</span>
                          )}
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

                        <td className="px-4 py-3.5 text-right align-top font-bold text-slate-900 tabular-nums">
                          {formatMoney(s.totalCost, s.currency)}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top tabular-nums">
                          <p
                            className={`font-bold ${
                              s.lossMaking ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {formatMoney(s.netProfit, s.currency)}
                          </p>
                          <p
                            className={`mt-0.5 text-xs font-semibold ${
                              s.lossMaking ? 'text-rose-500' : 'text-slate-500'
                            }`}
                          >
                            Marja: {Number(s.marginPercent ?? 0).toFixed(1)}%
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/shipments/${s.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Detal
                            </Link>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:border-blue-200 hover:bg-blue-50"
                                title="Redaktə et"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Səhifələmə */}
          {totalElements > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>Səhifədə:</span>
                <select
                  value={size}
                  onChange={(e) => {
                    setSize(Number(e.target.value))
                    setPage(0)
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none"
                >
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span className="tabular-nums">
                  · Cəmi <strong>{totalElements}</strong> yük (Səhifə {page + 1} /{' '}
                  {Math.max(1, totalPages)})
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Əvvəlki
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Növbəti
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Yaratma / Redaktə Modalı */}
      <ShipmentFormModal
        open={modalOpen}
        initialShipment={editingShipment}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  )
}
