import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Coffee,
  FileDown,
  FileText,
  Globe2,
  History,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Package,
  PackagePlus,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  createPortalOrderApi,
  downloadPortalInvoiceApi,
  getPortalShipmentByIdApi,
  getPortalShipmentHistoryApi,
  getPortalShipmentsApi,
} from '../api/portalApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { LocationPickerMap } from '../components/LocationPickerMap'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  CustomerOrderRequest,
  PageResponse,
  ShipmentHistoryItem,
  ShipmentResponse,
} from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  STATUS_DOT_STYLES,
  formatDateTime,
  formatMoney,
  formatTimeShort,
} from '../utils/shipmentStyles'

const TERMINAL_PORTAL_STATUSES = new Set([
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
  'FAILED',
  'REJECTED',
])

function formatTimeForApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed.slice(0, 8)
}

export function CustomerPortalPage() {
  const { role, enums, getStatusLabel } = useAuth()
  const isCustomer = role === 'CUSTOMER'

  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(10)

  const [pageData, setPageData] = useState<PageResponse<ShipmentResponse> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)

  // Detal və Tarixçə modalı
  const [detailModalOpen, setDetailModalOpen] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [selectedShipment, setSelectedShipment] = useState<ShipmentResponse | null>(null)
  const [selectedHistory, setSelectedHistory] = useState<ShipmentHistoryItem[]>([])
  const [detailError, setDetailError] = useState<ParsedApiError | null>(null)

  // Yeni sifariş modalı
  const [orderModalOpen, setOrderModalOpen] = useState(false)
  const [isInternational, setIsInternational] = useState(false)
  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [weight, setWeight] = useState('')
  const [priority, setPriority] = useState('NORMAL')
  const [type, setType] = useState('DELIVERY')
  const [timeWindowStart, setTimeWindowStart] = useState('')
  const [timeWindowEnd, setTimeWindowEnd] = useState('')
  const [customsDeclarationNumber, setCustomsDeclarationNumber] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')

  const [orderSubmitting, setOrderSubmitting] = useState(false)
  const [orderError, setOrderError] = useState<ParsedApiError | null>(null)
  const [orderFieldErrors, setOrderFieldErrors] = useState<Record<string, string>>({})

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const fetchShipments = useCallback(async () => {
    if (!isCustomer) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await getPortalShipmentsApi({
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
  }, [isCustomer, page, size, statusFilter])

  useEffect(() => {
    void fetchShipments()
  }, [fetchShipments])

  const handleDownloadInvoice = async (shipmentId: number) => {
    setDownloadingId(shipmentId)
    setError(null)
    try {
      const filename = await downloadPortalInvoiceApi(shipmentId)
      showToast(`PDF faktura endirildi: ${filename}`)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setDownloadingId(null)
    }
  }

  const openDetailModal = async (shipment: ShipmentResponse) => {
    setSelectedShipment(shipment)
    setSelectedHistory([])
    setDetailError(null)
    setDetailModalOpen(true)
    setDetailLoading(true)
    try {
      const [fresh, hist] = await Promise.all([
        getPortalShipmentByIdApi(shipment.id),
        getPortalShipmentHistoryApi(shipment.id),
      ])
      setSelectedShipment(fresh)
      setSelectedHistory(hist)
    } catch (err) {
      setDetailError(parseApiError(err))
    } finally {
      setDetailLoading(false)
    }
  }

  const resetOrderForm = () => {
    setIsInternational(false)
    setOrigin('')
    setDestination('')
    setWeight('')
    setPriority('NORMAL')
    setType('DELIVERY')
    setTimeWindowStart('')
    setTimeWindowEnd('')
    setCustomsDeclarationNumber('')
    setShowMap(false)
    setLatitude('')
    setLongitude('')
    setOrderError(null)
    setOrderFieldErrors({})
  }

  const openOrderModal = () => {
    resetOrderForm()
    setOrderModalOpen(true)
  }

  const clearOrderFieldError = (key: string) => {
    if (orderFieldErrors[key]) {
      setOrderFieldErrors((prev) => ({ ...prev, [key]: '' }))
    }
  }

  const handleCreateOrder = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setOrderError(null)

    const errors: Record<string, string> = {}
    if (!origin.trim()) errors.origin = 'Göndərmə nöqtəsi boş ola bilməz!'
    if (!destination.trim()) errors.destination = 'Təyinat nöqtəsi boş ola bilməz!'

    const parsedWeight = Number(weight)
    if (!weight.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0) {
      errors.weight = 'Çəki sıfırdan böyük olmalıdır!'
    }

    const hasLat = latitude.trim() !== ''
    const hasLng = longitude.trim() !== ''
    if (hasLat !== hasLng) {
      errors.latitude = 'Koordinat üçün həm enlik, həm də uzunluq seçilməlidir.'
    }

    if (Object.keys(errors).length > 0) {
      setOrderFieldErrors(errors)
      return
    }

    setOrderFieldErrors({})
    setOrderSubmitting(true)

    const payload: CustomerOrderRequest = {
      isInternational,
      origin: origin.trim(),
      destination: destination.trim(),
      weight: parsedWeight,
      latitude: hasLat ? Number(latitude) : null,
      longitude: hasLng ? Number(longitude) : null,
      timeWindowStart: formatTimeForApi(timeWindowStart),
      timeWindowEnd: formatTimeForApi(timeWindowEnd),
      priority,
      type,
      customsDeclarationNumber: isInternational ? customsDeclarationNumber.trim() || null : null,
    }

    try {
      const created = await createPortalOrderApi(payload)
      setOrderModalOpen(false)
      showToast(`Yeni yük sifarişiniz qəbul edildi! İzləmə №: ${created.trackingNumber}`)
      setPage(0)
      await fetchShipments()
    } catch (err) {
      const parsed = parseApiError(err)
      setOrderError(parsed)
      setOrderFieldErrors(parsed.fieldErrors)
    } finally {
      setOrderSubmitting(false)
    }
  }

  if (!isCustomer) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Bu bölmə yalnız Müştəri (CUSTOMER) hesabları üçündür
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

  const parsedLat =
    latitude.trim() !== '' && !Number.isNaN(Number(latitude)) ? Number(latitude) : null
  const parsedLng =
    longitude.trim() !== '' && !Number.isNaN(Number(longitude)) ? Number(longitude) : null

  const inputCls = (err?: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      err
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="space-y-5">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Müştəri Portalı — Sifarişlərim</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Yüklərinizin canlı statusunu izləyin, PDF fakturaları endirin və yeni sifariş göndərin
          </p>
        </div>

        <button
          type="button"
          onClick={openOrderModal}
          className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Yeni Yük Sifarişi
        </button>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Filtr paneli */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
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

          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Cəmi <strong className="text-slate-800 dark:text-slate-200">{totalElements}</strong> sifariş
          </span>
        </div>

        <button
          type="button"
          onClick={() => void fetchShipments()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      <ErrorAlert error={error} />

      {/* Sifarişlər Cədvəli */}
      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && !pageData ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Sifarişləriniz yüklənir...</p>
          </div>
        ) : shipments.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
            <Package className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">Hələ sifarişiniz yoxdur</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Yeni göndəriş yaratmaq üçün yuxarıdakı &quot;Yeni Yük Sifarişi&quot; düyməsini sıxın.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">İzləmə №</th>
                  <th className="px-4 py-3.5">Marşrut / Çəki</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Prioritet</th>
                  <th className="px-4 py-3.5">Çatdırılma Tarixi</th>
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
                        <button
                          type="button"
                          onClick={() => void openDetailModal(s)}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 hover:underline"
                        >
                          {s.trackingNumber}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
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

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle}`}
                          >
                            {s.statusDisplayName || getStatusLabel(s.status)}
                          </span>
                          {s.driverResting && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80">
                              <Coffee className="h-2.5 w-2.5" />
                              AETR Fasiləsində
                            </span>
                          )}
                          {s.arrivedAtDestinationAt && !TERMINAL_PORTAL_STATUSES.has(s.status) && (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                              <MapPin className="h-2.5 w-2.5" />
                              Ünvanda (Boşaltma)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${priorityStyle}`}
                        >
                          {s.priorityDisplayName || priorityCode}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-top text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {s.deliveredAt ? (
                          <div>
                            <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatDateTime(s.deliveredAt)}
                            </p>
                            <p className="text-[11px] text-slate-400">Təhvil verilib</p>
                          </div>
                        ) : s.scheduledAt ? (
                          <div>
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {formatDateTime(s.scheduledAt)}
                            </p>
                            <p className="text-[11px] text-slate-400">Planlanan tarix</p>
                          </div>
                        ) : (
                          <div>
                            <p className="text-slate-600 dark:text-slate-400">{formatDateTime(s.createdAt)}</p>
                            <p className="text-[11px] text-slate-400">Yaradılma tarixi</p>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatMoney(s.totalCost, s.currency)}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openDetailModal(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <History className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            İzləmə
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDownloadInvoice(s.id)}
                            disabled={downloadingId === s.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 disabled:opacity-60"
                            title="PDF Faktura endir"
                          >
                            {downloadingId === s.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileDown className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                            )}
                            Faktura
                          </button>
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
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span>Səhifədə:</span>
              <select
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value))
                  setPage(0)
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
              <span className="tabular-nums">
                · Cəmi <strong>{totalElements}</strong> sifariş (Səhifə {page + 1} /{' '}
                {Math.max(1, totalPages)})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" />
                Əvvəlki
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Növbəti
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Yük İzləmə və Tarixçə Modalı */}
      {detailModalOpen && selectedShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Sifariş İzləmə — {selectedShipment.trackingNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedShipment.origin} → {selectedShipment.destination}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto p-6">
              <ErrorAlert error={detailError} />

              <div className="grid gap-3 rounded bg-slate-50 dark:bg-[#0B1120] p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Cari Status</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                        STATUS_BADGE_STYLES[selectedShipment.status] ??
                        'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 ring-slate-200 dark:ring-slate-700'
                      }`}
                    >
                      {selectedShipment.statusDisplayName ||
                        getStatusLabel(selectedShipment.status)}
                    </span>
                    {selectedShipment.driverResting && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80">
                        <Coffee className="h-2.5 w-2.5" />
                        AETR Fasiləsində
                      </span>
                    )}
                    {selectedShipment.arrivedAtDestinationAt &&
                      !TERMINAL_PORTAL_STATUSES.has(selectedShipment.status) && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                          <MapPin className="h-2.5 w-2.5" />
                          Ünvanda (Boşaltma)
                        </span>
                      )}
                  </div>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Yekun Məbləğ</p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(selectedShipment.totalCost, selectedShipment.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Çəki / Məsafə</p>
                  <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                    {selectedShipment.weight} kq
                    {selectedShipment.distanceKm != null
                      ? ` · ${selectedShipment.distanceKm} km`
                      : ''}
                  </p>
                </div>
                {(selectedShipment.timeWindowStart || selectedShipment.timeWindowEnd) && (
                  <div>
                    <p className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Clock className="h-3 w-3" />
                      Çatdırılma aralığı
                    </p>
                    <p className="mt-1 font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatTimeShort(selectedShipment.timeWindowStart)} –{' '}
                      {formatTimeShort(selectedShipment.timeWindowEnd)}
                    </p>
                  </div>
                )}
                {selectedShipment.deliveredAt && (
                  <div>
                    <p className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Calendar className="h-3 w-3" />
                      Təhvil tarixi
                    </p>
                    <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatDateTime(selectedShipment.deliveredAt)}
                    </p>
                  </div>
                )}
                {selectedShipment.customsDeclarationNumber && (
                  <div>
                    <p className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <FileText className="h-3 w-3" />
                      CMR / Bəyannamə
                    </p>
                    <p className="mt-1 font-semibold text-indigo-700 dark:text-indigo-300">
                      {selectedShipment.customsDeclarationNumber}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <History className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Marşrut Tarixçəsi
                </h4>

                {detailLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
                  </div>
                ) : selectedHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tarixçə qeydi hələ yoxdur.</p>
                ) : (
                  <ol className="relative ml-2 space-y-4 border-l-2 border-slate-200 dark:border-[#1F2937] pl-5">
                    {selectedHistory.map((item) => {
                      const desc = item.description ?? ''
                      const isAetrEvent = desc.includes('AETR istirahət')
                      const isArrivalEvent =
                        desc.includes('təyinat məntəqəsinə çatdı') ||
                        desc.includes('boşaltma gözlənilir')
                      const isAutoDepartEvent = desc.includes('avtomatik yola çıxış')

                      const dotColor = isAetrEvent
                        ? 'bg-amber-500'
                        : isArrivalEvent
                          ? 'bg-emerald-500'
                          : isAutoDepartEvent
                            ? 'bg-blue-600'
                            : STATUS_DOT_STYLES[item.status] ?? 'bg-blue-500'
                      const badgeStyle =
                        STATUS_BADGE_STYLES[item.status] ??
                        'bg-slate-100 text-slate-700 ring-slate-200'
                      return (
                        <li key={item.id} className="relative">
                          <span
                            className={`absolute top-1.5 -left-[27px] h-3 w-3 rounded-full ring-4 ring-white dark:ring-[#111827] ${dotColor}`}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeStyle}`}
                              >
                                {getStatusLabel(item.status)}
                              </span>
                              {isAetrEvent && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950/75 dark:text-amber-300">
                                  <Coffee className="h-2.5 w-2.5" />
                                  AETR
                                </span>
                              )}
                              {isArrivalEvent && (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/75 dark:text-emerald-300">
                                  <MapPin className="h-2.5 w-2.5" />
                                  Ünvanda
                                </span>
                              )}
                              {isAutoDepartEvent && (
                                <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:bg-blue-950/75 dark:text-blue-300">
                                  <Navigation className="h-2.5 w-2.5" />
                                  Telematika
                                </span>
                              )}
                            </div>
                            <time className="text-[11px] text-slate-400 tabular-nums">
                              {formatDateTime(item.timestamp)}
                            </time>
                          </div>
                          {item.description && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.description}</p>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-6 py-3.5">
              <button
                type="button"
                onClick={() => void handleDownloadInvoice(selectedShipment.id)}
                disabled={downloadingId === selectedShipment.id}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {downloadingId === selectedShipment.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                )}
                PDF Faktura Endir
              </button>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                className="rounded bg-slate-900 dark:bg-slate-700 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-600"
              >
                Bağla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Yeni Yük Sifarişi Modalı */}
      {orderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
                  <PackagePlus className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Yeni Yük Sifarişi Göndər</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sifarişiniz dərhal sistemə düşəcək və izləmə nömrəsi təyin olunacaq
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOrderModalOpen(false)}
                disabled={orderSubmitting}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4 overflow-y-auto p-6" noValidate>
              <ErrorAlert error={orderError} />

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Göndərmə nöqtəsi (Origin) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Bakı, Yasamal"
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value)
                      clearOrderFieldError('origin')
                    }}
                    className={inputCls(orderFieldErrors.origin)}
                  />
                  {orderFieldErrors.origin && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {orderFieldErrors.origin}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Təyinat nöqtəsi (Destination) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Sumqayıt, Mərkəz"
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value)
                      clearOrderFieldError('destination')
                    }}
                    className={inputCls(orderFieldErrors.destination)}
                  />
                  {orderFieldErrors.destination && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {orderFieldErrors.destination}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Çəki (kq) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder="15.0"
                    value={weight}
                    onChange={(e) => {
                      setWeight(e.target.value)
                      clearOrderFieldError('weight')
                    }}
                    className={inputCls(orderFieldErrors.weight)}
                  />
                  {orderFieldErrors.weight && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {orderFieldErrors.weight}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Daşıma növü
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] p-1">
                    <button
                      type="button"
                      onClick={() => setIsInternational(false)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                        !isInternational
                          ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                      }`}
                    >
                      <Home className="h-3.5 w-3.5" />
                      Daxili
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInternational(true)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                        isInternational
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                      }`}
                    >
                      <Globe2 className="h-3.5 w-3.5" />
                      Beynəlxalq
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Prioritet
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className={inputCls(orderFieldErrors.priority)}
                  >
                    {(
                      enums?.priorities ?? [
                        { code: 'LOW', displayName: 'Aşağı' },
                        { code: 'NORMAL', displayName: 'Normal' },
                        { code: 'HIGH', displayName: 'Yüksək' },
                        { code: 'URGENT', displayName: 'Təcili' },
                      ]
                    ).map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sifariş növü
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className={inputCls(orderFieldErrors.type)}
                  >
                    {(
                      enums?.shipmentTypes ?? [
                        { code: 'DELIVERY', displayName: 'Çatdırılma' },
                        { code: 'PICKUP', displayName: 'Götürülmə' },
                        { code: 'TASK', displayName: 'Tapşırıq' },
                      ]
                    ).map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.displayName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Çatdırılma saatı (başlanğıc)
                  </label>
                  <input
                    type="time"
                    value={timeWindowStart}
                    onChange={(e) => setTimeWindowStart(e.target.value)}
                    className={inputCls(orderFieldErrors.timeWindowStart)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Çatdırılma saatı (son)
                  </label>
                  <input
                    type="time"
                    value={timeWindowEnd}
                    onChange={(e) => setTimeWindowEnd(e.target.value)}
                    className={inputCls(orderFieldErrors.timeWindowEnd)}
                  />
                </div>

                {isInternational && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      CMR / Gömrük bəyannaməsi nömrəsi (opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="CMR-2026-00999"
                      value={customsDeclarationNumber}
                      onChange={(e) => setCustomsDeclarationNumber(e.target.value)}
                      className={inputCls(orderFieldErrors.customsDeclarationNumber)}
                    />
                  </div>
                )}
              </div>

              {/* Opsional Xəritə Seçimi */}
              <div className="rounded-md border border-slate-200 dark:border-[#1F2937]">
                <button
                  type="button"
                  onClick={() => setShowMap((prev) => !prev)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-rose-500" />
                    Xəritədən təyinat ünvanı seçin (opsional)
                    {parsedLat != null && parsedLng != null && (
                      <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/45 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {parsedLat.toFixed(4)}, {parsedLng.toFixed(4)}
                      </span>
                    )}
                  </span>
                  {showMap ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </button>
                {showMap && (
                  <div className="border-t border-slate-100 dark:border-slate-800 p-4">
                    <LocationPickerMap
                      latitude={parsedLat}
                      longitude={parsedLng}
                      showWarehouseReference={false}
                      heightClass="h-52"
                      onChange={(lat, lng) => {
                        setLatitude(String(lat))
                        setLongitude(String(lng))
                        clearOrderFieldError('latitude')
                      }}
                      onClear={() => {
                        setLatitude('')
                        setLongitude('')
                      }}
                      onPlaceSelected={(place) => {
                        if (!destination.trim()) {
                          setDestination(place)
                        }
                      }}
                    />
                    {orderFieldErrors.latitude && (
                      <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {orderFieldErrors.latitude}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(false)}
                  disabled={orderSubmitting}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={orderSubmitting}
                  className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                >
                  {orderSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Sifarişi Göndər
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
