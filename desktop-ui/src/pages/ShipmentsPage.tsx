import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Download,
  Edit3,
  Eye,
  FileDown,
  Flame,
  Globe2,
  Home,
  Kanban,
  Layers,
  Leaf,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Snowflake,
  Table2,
  TrendingDown,
  Truck,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  downloadShipmentInvoiceApi,
  exportShipmentsExcelApi,
  getShipmentEtaPredictionApi,
  getShipmentsApi,
} from '../api/shipmentsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { ShipmentFormModal } from '../components/ShipmentFormModal'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { DelayRiskLevel, EtaPrediction, PageResponse, ShipmentResponse } from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  formatDateTime,
  formatMoney,
} from '../utils/shipmentStyles'

const ACTIVE_ETA_STATUSES = new Set([
  'SCHEDULED',
  'ON_ROUTE',
  'TRANSIT',
  'AT_BORDER',
  'CUSTOMS_CLEARANCE',
  'SERVICING',
])

const TERMINAL_SHIPMENT_STATUSES = new Set([
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
  'FAILED',
  'REJECTED',
])

const ETA_RISK_BADGES: Record<DelayRiskLevel, string> = {
  WILL_BE_LATE: 'bg-rose-600 text-white',
  AT_RISK: 'bg-amber-500 text-white',
  ON_TRACK: 'bg-emerald-600 text-white',
  NO_DEADLINE: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
}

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
    headerCls:
      'bg-amber-50/80 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900/60',
    badgeCls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200',
    dotCls: 'bg-amber-500',
  },
  {
    key: 'scheduled',
    title: 'Planlandı',
    statuses: ['SCHEDULED'],
    headerCls: 'bg-blue-50/80 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900/60',
    badgeCls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-200',
    dotCls: 'bg-blue-500',
  },
  {
    key: 'in_transit',
    title: 'Yoldadır',
    statuses: ['ON_ROUTE', 'TRANSIT', 'SERVICING'],
    headerCls: 'bg-sky-50/80 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900/60',
    badgeCls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/70 dark:text-sky-200',
    dotCls: 'bg-sky-500',
  },
  {
    key: 'customs',
    title: 'Gömrükdə',
    statuses: ['AT_BORDER', 'CUSTOMS_CLEARANCE'],
    headerCls:
      'bg-purple-50/80 border-purple-200 dark:bg-purple-950/40 dark:border-purple-900/60',
    badgeCls: 'bg-purple-100 text-purple-800 dark:bg-purple-900/70 dark:text-purple-200',
    dotCls: 'bg-purple-500',
  },
  {
    key: 'completed',
    title: 'Çatdırıldı',
    statuses: ['COMPLETED'],
    headerCls:
      'bg-emerald-50/80 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900/60',
    badgeCls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200',
    dotCls: 'bg-emerald-500',
  },
  {
    key: 'failed',
    title: 'Uğursuz/Ləğv',
    statuses: ['FAILED', 'REJECTED', 'CANCELLED'],
    headerCls: 'bg-rose-50/80 border-rose-200 dark:bg-rose-950/40 dark:border-rose-900/60',
    badgeCls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/70 dark:text-rose-200',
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

  // Sağ Quick View Slide-Over Drawer
  const [drawerShipment, setDrawerShipment] = useState<ShipmentResponse | null>(null)
  const [drawerEta, setDrawerEta] = useState<EtaPrediction | null>(null)
  const [drawerEtaLoading, setDrawerEtaLoading] = useState(false)
  const [drawerPdfLoading, setDrawerPdfLoading] = useState(false)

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

  // Drawer açıq olduqda aktiv yük üçün canlı ETA riskini yüklə
  useEffect(() => {
    if (!drawerShipment) {
      setDrawerEta(null)
      setDrawerEtaLoading(false)
      return
    }
    if (!ACTIVE_ETA_STATUSES.has(drawerShipment.status)) {
      setDrawerEta(null)
      setDrawerEtaLoading(false)
      return
    }

    let cancelled = false
    setDrawerEtaLoading(true)
    setDrawerEta(null)

    getShipmentEtaPredictionApi(drawerShipment.id)
      .then((pred) => {
        if (!cancelled) setDrawerEta(pred)
      })
      .catch(() => {
        if (!cancelled) setDrawerEta(null)
      })
      .finally(() => {
        if (!cancelled) setDrawerEtaLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [drawerShipment])

  // Escape ilə Quick View Drawer-i bağla
  useEffect(() => {
    if (!drawerShipment) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerShipment(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerShipment])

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

  const handleDownloadDrawerInvoice = async (shipmentId: number) => {
    setDrawerPdfLoading(true)
    setError(null)
    try {
      const filename = await downloadShipmentInvoiceApi(shipmentId)
      showToast(`PDF faktura endirildi: ${filename}`)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setDrawerPdfLoading(false)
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
    if (drawerShipment?.id === saved.id) {
      setDrawerShipment(saved)
    }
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
        <div className="max-w-md rounded-md border border-slate-200 bg-white p-6 text-center dark:border-[#1F2937] dark:bg-[#111827]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            Bu bölmə yalnız Admin və Dispetçer üçündür
          </h2>
          <Link
            to={getDefaultRouteForRole(role)}
            className="mt-4 inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            Öz bölməmə keç
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Başlıq və əməliyyat düymələri */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Yüklərin İdarəedilməsi
          </h2>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            Cəmi{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {totalElements}
            </span>{' '}
            yük qeydi · Cədvəldə sürətli baxış üçün istənilən sətrə klikləyin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Cədvəl / Lövhə (Kanban) keçidi */}
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-[#0B1120]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Cədvəl
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition ${
                viewMode === 'kanban'
                  ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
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
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Yeni Yük
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200">
          {toastMessage}
        </div>
      )}

      {/* Filtr paneli */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-slate-200 bg-white p-3 dark:border-[#1F2937] dark:bg-[#111827]">
        <div className="relative min-w-[230px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="İzləmə №, çıxış və ya təyinat üzrə axtar..."
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setPage(0)
          }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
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
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
        >
          <option value="all">Daxili + Beynəlxalq</option>
          <option value="domestic">Yalnız Daxili</option>
          <option value="international">Yalnız Beynəlxalq</option>
        </select>

        {parsedCustomerId !== undefined && (
          <span className="inline-flex items-center gap-1.5 rounded border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
            Müştəri: {customerNameParam || `#${parsedCustomerId}`}
            <button
              type="button"
              onClick={clearCustomerFilter}
              className="rounded p-0.5 text-violet-600 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-900"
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
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Təmizlə
          </button>
        )}

        <button
          type="button"
          onClick={() => void fetchShipments()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      <ErrorAlert error={error} />

      {/* Cədvəl və ya Lövhə (Kanban) */}
      {viewMode === 'kanban' ? (
        loading && !pageData ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 bg-white dark:border-[#1F2937] dark:bg-[#111827]">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Yüklər yüklənir...</p>
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="grid min-w-[1280px] grid-cols-6 gap-2.5">
              {SHIPMENT_KANBAN_COLUMNS.map((col) => {
                const items = kanbanBuckets[col.key] ?? []
                return (
                  <div
                    key={col.key}
                    className="flex min-h-[420px] flex-col rounded-md border border-slate-200 bg-slate-100/70 dark:border-[#1F2937] dark:bg-[#0D1424]"
                  >
                    <div
                      className={`flex items-center justify-between rounded-t-md border-b px-2.5 py-2 ${col.headerCls}`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${col.dotCls}`} />
                        <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {col.title}
                        </h3>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${col.badgeCls}`}
                      >
                        {items.length}
                      </span>
                    </div>

                    <div className="flex-1 space-y-2 p-2">
                      {items.length === 0 ? (
                        <div className="flex h-24 items-center justify-center rounded border border-dashed border-slate-300/80 text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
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
                              className={`block rounded border bg-white p-2.5 transition hover:border-blue-400 dark:bg-[#111827] dark:hover:border-blue-500 ${
                                s.lossMaking
                                  ? 'border-l-4 border-rose-200 border-l-rose-500 dark:border-rose-900/70 dark:border-l-rose-500'
                                  : 'border-slate-200 dark:border-slate-800'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1.5">
                                <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                                  {s.trackingNumber}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                                >
                                  {s.priorityDisplayName || priorityCode}
                                </span>
                              </div>

                              <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {s.origin} → {s.destination}
                              </p>

                              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {s.customerCompanyName || '—'}
                              </p>

                              {s.driver && (
                                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  Sürücü: {s.driver.firstName} {s.driver.lastName}
                                </p>
                              )}

                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {s.isInternational ? (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                    <Globe2 className="h-2.5 w-2.5" />
                                    Beynəl.
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    <Home className="h-2.5 w-2.5" />
                                    Daxili
                                  </span>
                                )}
                                {s.driverResting && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80">
                                    <Coffee className="h-2.5 w-2.5" />
                                    AETR Fasiləsində
                                  </span>
                                )}
                                {s.arrivedAtDestinationAt && !TERMINAL_SHIPMENT_STATUSES.has(s.status) && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                                    <MapPin className="h-2.5 w-2.5" />
                                    Ünvanda (Boşaltma)
                                  </span>
                                )}
                                {s.isLate && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    Gecikir
                                  </span>
                                )}
                                {s.lossMaking && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                    <TrendingDown className="h-2.5 w-2.5" />
                                    Zərər
                                  </span>
                                )}
                                {s.requiresRefrigeration && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70">
                                    <Snowflake className="h-2.5 w-2.5" />
                                    Reefer
                                  </span>
                                )}
                                {s.isHazmat && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800/70">
                                    <Flame className="h-2.5 w-2.5" />
                                    ADR
                                  </span>
                                )}
                                {s.isFoodGrade && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                                    <Leaf className="h-2.5 w-2.5" />
                                    Qida
                                  </span>
                                )}
                                {s.tripNumber && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800/70">
                                    <Layers className="h-2.5 w-2.5" />
                                    {s.tripNumber}
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[11px] tabular-nums dark:border-slate-800">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {formatMoney(s.totalCost, s.currency)}
                                </span>
                                {s.netProfit != null && (
                                  <span
                                    className={`font-bold ${
                                      s.lossMaking
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-emerald-700 dark:text-emerald-400'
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
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[#1F2937] dark:bg-[#111827]">
          {loading && !pageData ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
              <p className="text-xs text-slate-500 dark:text-slate-400">Yüklər yüklənir...</p>
            </div>
          ) : shipments.length === 0 ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
              <Package className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
                Yük tapılmadı
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {hasFilters
                  ? 'Seçilmiş filtrlərə uyğun yük yoxdur. Filtrləri təmizləyib yenidən yoxlayın.'
                  : 'İlk yük sifarişini yaratmaq üçün "Yeni Yük" düyməsini sıxın.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:border-[#1F2937] dark:bg-[#0F172A] dark:text-slate-400">
                    <th className="px-3.5 py-2.5">İzləmə №</th>
                    <th className="px-3.5 py-2.5">Marşrut / Çəki</th>
                    <th className="px-3.5 py-2.5">Müştəri</th>
                    <th className="px-3.5 py-2.5">Sürücü</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Prioritet</th>
                    <th className="px-3.5 py-2.5 text-right">Yekun Qiymət</th>
                    <th className="px-3.5 py-2.5 text-right">Xalis Mənfəət / Marja</th>
                    <th className="px-3.5 py-2.5 text-right">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {shipments.map((s) => {
                    const statusStyle =
                      STATUS_BADGE_STYLES[s.status] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    const priorityCode = s.priority || 'NORMAL'
                    const priorityStyle =
                      PRIORITY_BADGE_STYLES[priorityCode] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    const canEdit = s.status === 'PENDING' || s.status === 'SCHEDULED'
                    const isDrawerSelected = drawerShipment?.id === s.id

                    return (
                      <tr
                        key={s.id}
                        onClick={() => setDrawerShipment(s)}
                        className={`cursor-pointer transition ${
                          isDrawerSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                            : s.lossMaking
                              ? 'bg-rose-50/35 hover:bg-rose-50/60 dark:bg-rose-950/20 dark:hover:bg-rose-950/35'
                              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-3.5 py-2.5 align-top">
                          <Link
                            to={`/shipments/${s.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono font-bold text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {s.trackingNumber}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {s.isInternational ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                <Globe2 className="h-2.5 w-2.5" />
                                Beynəlxalq
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                <Home className="h-2.5 w-2.5" />
                                Daxili
                              </span>
                            )}
                            {s.isLate && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Gecikir
                              </span>
                            )}
                            {s.lossMaking && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                <TrendingDown className="h-2.5 w-2.5" />
                                Zərər
                              </span>
                            )}
                            {s.requiresRefrigeration && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70">
                                <Snowflake className="h-2.5 w-2.5" />
                                Reefer
                              </span>
                            )}
                            {s.isHazmat && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800/70">
                                <Flame className="h-2.5 w-2.5" />
                                ADR
                              </span>
                            )}
                            {s.isFoodGrade && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                                <Leaf className="h-2.5 w-2.5" />
                                Qida
                              </span>
                            )}
                            {s.tripId && s.tripNumber && (
                              <Link
                                to={`/trips/${s.tripId}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800/70"
                              >
                                <Layers className="h-2.5 w-2.5" />
                                {s.tripNumber}
                              </Link>
                            )}
                          </div>
                        </td>

                        <td className="px-3.5 py-2.5 align-top">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.origin} → {s.destination}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {s.weight} kq
                            {s.volumeM3 != null ? ` · ${s.volumeM3} m³` : ''}
                            {s.palletCount != null ? ` · ${s.palletCount} palet` : ''}
                            {s.distanceKm != null ? ` · ${s.distanceKm} km` : ''}
                          </p>
                        </td>

                        <td className="px-3.5 py-2.5 align-top">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {s.customerCompanyName || '—'}
                          </p>
                          {s.customerFullName && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {s.customerFullName}
                            </p>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 align-top">
                          {s.driver ? (
                            <div>
                              <p className="font-medium text-slate-800 dark:text-slate-200">
                                {s.driver.firstName} {s.driver.lastName}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {s.driver.vehiclePlate}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic dark:text-slate-500">
                              Təyin edilməyib
                            </span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 align-top">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${statusStyle}`}
                            >
                              {s.statusDisplayName || getStatusLabel(s.status)}
                            </span>
                            {s.driverResting && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80">
                                <Coffee className="h-2.5 w-2.5" />
                                AETR Fasiləsində
                              </span>
                            )}
                            {s.arrivedAtDestinationAt && !TERMINAL_SHIPMENT_STATUSES.has(s.status) && (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                                <MapPin className="h-2.5 w-2.5" />
                                Ünvanda (Boşaltma)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3.5 py-2.5 align-top">
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                          >
                            {s.priorityDisplayName || priorityCode}
                          </span>
                        </td>

                        <td className="px-3.5 py-2.5 text-right align-top font-bold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(s.totalCost, s.currency)}
                        </td>

                        <td className="px-3.5 py-2.5 text-right align-top tabular-nums">
                          <p
                            className={`font-bold ${
                              s.lossMaking
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatMoney(s.netProfit, s.currency)}
                          </p>
                          <p
                            className={`mt-0.5 text-[11px] font-semibold ${
                              s.lossMaking
                                ? 'text-rose-500 dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Marja: {Number(s.marginPercent ?? 0).toFixed(1)}%
                          </p>
                        </td>

                        <td className="px-3.5 py-2.5 text-right align-top">
                          <div
                            className="inline-flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Link
                              to={`/shipments/${s.id}`}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <Eye className="h-3 w-3" />
                              Detal
                            </Link>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700"
                                title="Redaktə et"
                              >
                                <Edit3 className="h-3 w-3" />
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-[#1F2937] dark:bg-[#0F172A] dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span>Səhifədə:</span>
                <select
                  value={size}
                  onChange={(e) => {
                    setSize(Number(e.target.value))
                    setPage(0)
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span className="tabular-nums">
                  · Cəmi <strong className="text-slate-900 dark:text-slate-100">{totalElements}</strong> yük (Səhifə{' '}
                  {page + 1} / {Math.max(1, totalPages)})
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 0 || loading}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Əvvəlki
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Növbəti
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sağ Detal Çəkməcəsi (Quick View Slide-Over Drawer) */}
      {drawerShipment && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerShipment(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Yük Sürətli Baxış"
        >
          <aside className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-[#1F2937] dark:bg-[#111827]">
            {/* Başlıq */}
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#1F2937] dark:bg-[#0F172A]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
                    {drawerShipment.trackingNumber}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                      STATUS_BADGE_STYLES[drawerShipment.status] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    }`}
                  >
                    {drawerShipment.statusDisplayName || getStatusLabel(drawerShipment.status)}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                      PRIORITY_BADGE_STYLES[drawerShipment.priority || 'NORMAL'] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    }`}
                  >
                    {drawerShipment.priorityDisplayName || drawerShipment.priority || 'NORMAL'}
                  </span>
                  {drawerShipment.driverResting && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80">
                      <Coffee className="h-3 w-3" />
                      AETR Fasiləsində
                    </span>
                  )}
                  {drawerShipment.arrivedAtDestinationAt &&
                    !TERMINAL_SHIPMENT_STATUSES.has(drawerShipment.status) && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                        <MapPin className="h-3 w-3" />
                        Ünvanda (Boşaltma)
                      </span>
                    )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  Yaradılıb: {formatDateTime(drawerShipment.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerShipment(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Çəkməcəni bağla"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Məzmun */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {/* Marşrut */}
              <div className="rounded border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0B1120]">
                <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Marşrut və Yük Parametrləri
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {drawerShipment.origin} → {drawerShipment.destination}
                </p>
                <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  <strong>{drawerShipment.weight} kq</strong>
                  {drawerShipment.volumeM3 != null ? ` · ${drawerShipment.volumeM3} m³` : ''}
                  {drawerShipment.palletCount != null ? ` · ${drawerShipment.palletCount} palet` : ''}
                  {drawerShipment.distanceKm != null ? ` · ${drawerShipment.distanceKm} km` : ''}
                </p>

                {/* Avadanlıq və xüsusi nişanlar */}
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {drawerShipment.isInternational ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      <Globe2 className="h-3 w-3" />
                      Beynəlxalq
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <Home className="h-3 w-3" />
                      Daxili
                    </span>
                  )}
                  {drawerShipment.requiresRefrigeration && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70">
                      <Snowflake className="h-3 w-3" />
                      Reefer
                    </span>
                  )}
                  {drawerShipment.isHazmat && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800/70">
                      <Flame className="h-3 w-3" />
                      ADR
                    </span>
                  )}
                  {drawerShipment.isFoodGrade && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                      <Leaf className="h-3 w-3" />
                      Qida
                    </span>
                  )}
                  {drawerShipment.isLate && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                      <AlertTriangle className="h-3 w-3" />
                      Gecikir
                    </span>
                  )}
                  {drawerShipment.tripId && drawerShipment.tripNumber && (
                    <Link
                      to={`/trips/${drawerShipment.tripId}`}
                      className="inline-flex items-center gap-0.5 rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800/70"
                    >
                      <Layers className="h-3 w-3" />
                      {drawerShipment.tripNumber}
                    </Link>
                  )}
                </div>
              </div>

              {/* Müştəri və Sürücü */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
                  <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    Müştəri
                  </p>
                  <p className="mt-1 truncate font-semibold text-slate-900 dark:text-slate-100">
                    {drawerShipment.customerCompanyName || '—'}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {drawerShipment.customerFullName || '—'}
                  </p>
                </div>

                <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
                  <p className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    <Truck className="h-3 w-3" />
                    Sürücü
                  </p>
                  {drawerShipment.driver ? (
                    <>
                      <p className="mt-1 truncate font-semibold text-slate-900 dark:text-slate-100">
                        {drawerShipment.driver.firstName} {drawerShipment.driver.lastName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {drawerShipment.driver.vehiclePlate}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-400 italic">Təyin edilməyib</p>
                  )}
                </div>
              </div>

              {/* Maliyyə Xülasəsi (Gəlir / Daxili Xərc / Xalis Mənfəət) */}
              <div
                className={`rounded border p-3 ${
                  drawerShipment.lossMaking
                    ? 'border-rose-300 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F172A]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    Maliyyə Xülasəsi
                  </p>
                  {drawerShipment.lossMaking && (
                    <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Zərərli Daşıma
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
                  <div className="rounded bg-slate-50 p-2 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Gəlir</p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      {formatMoney(drawerShipment.totalCost, drawerShipment.currency)}
                    </p>
                  </div>
                  <div className="rounded bg-slate-50 p-2 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Daxili Xərc</p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      {formatMoney(drawerShipment.totalInternalCost, drawerShipment.currency)}
                    </p>
                  </div>
                  <div
                    className={`rounded p-2 ${
                      drawerShipment.lossMaking
                        ? 'bg-rose-100/70 dark:bg-rose-950/70'
                        : 'bg-emerald-50 dark:bg-emerald-950/50'
                    }`}
                  >
                    <p
                      className={`text-[10px] ${
                        drawerShipment.lossMaking
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      Xalis Mənfəət
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-bold ${
                        drawerShipment.lossMaking
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {formatMoney(drawerShipment.netProfit, drawerShipment.currency)}
                    </p>
                    <p className="text-[10px] opacity-80">
                      Marja: {Number(drawerShipment.marginPercent ?? 0).toFixed(1)}%
                    </p>
                  </div>
                </div>
              </div>

              {/* Aktiv yükdürsə: Canlı ETA Riski */}
              {ACTIVE_ETA_STATUSES.has(drawerShipment.status) && (
                <div className="rounded border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0B1120]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      <Radar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      Canlı ETA & Gecikmə Riski
                    </p>
                    {drawerEta && (
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          ETA_RISK_BADGES[drawerEta.riskLevel] ?? ETA_RISK_BADGES.NO_DEADLINE
                        }`}
                      >
                        {drawerEta.riskLevelDisplayName}
                      </span>
                    )}
                  </div>

                  {drawerEtaLoading ? (
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                      ETA proqnozu hesablanır...
                    </div>
                  ) : drawerEta ? (
                    <div className="mt-2 space-y-2">
                      <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                        {drawerEta.explanation}
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                        <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#111827]">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            Təxmini Çatma
                          </span>
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {formatDateTime(drawerEta.predictedArrivalAt)}
                          </p>
                        </div>
                        <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#111827]">
                          <span className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <Navigation className="h-2.5 w-2.5 text-blue-500" />
                            Qalan Məsafə
                          </span>
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {drawerEta.remainingDistanceKm} km · +{drawerEta.mandatoryBreakMinutes}{' '}
                            dəq fasilə
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                      Bu yük üçün ETA məlumatı əldə edilə bilmədi (koordinat çatışmaya bilər).
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Alt düymələr: 1 kliklə PDF Faktura + Tam Detallara Keç */}
            <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#1F2937] dark:bg-[#0F172A]">
              <button
                type="button"
                disabled={drawerPdfLoading}
                onClick={() => void handleDownloadDrawerInvoice(drawerShipment.id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {drawerPdfLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                )}
                PDF Faktura Endir
              </button>

              <Link
                to={`/shipments/${drawerShipment.id}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Tam Detallara Keç
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </aside>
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
