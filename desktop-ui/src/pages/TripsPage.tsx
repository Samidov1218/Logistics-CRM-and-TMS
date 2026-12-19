import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Box,
  Calculator,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  Flame,
  Layers,
  Leaf,
  Loader2,
  Package,
  PackagePlus,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Snowflake,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Unlink,
  Weight,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getDriversApi } from '../api/driversApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { getShipmentsApi } from '../api/shipmentsApi'
import {
  addShipmentsToTripApi,
  createTripApi,
  deleteTripApi,
  distributeTripCostsApi,
  getTripByIdApi,
  getTripsApi,
  removeShipmentFromTripApi,
  updateTripApi,
  updateTripStatusApi,
} from '../api/tripsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  CostAllocationMethod,
  DriverResponse,
  ShipmentResponse,
  TripRequest,
  TripResponse,
  TripStatus,
} from '../types/api'
import {
  STATUS_BADGE_STYLES,
  formatDateTime,
  formatMoney,
} from '../utils/shipmentStyles'

const TRIP_STATUS_STYLES: Record<TripStatus, string> = {
  PLANNED: 'bg-blue-50 text-blue-700 ring-blue-200',
  IN_TRANSIT: 'bg-sky-50 text-sky-700 ring-sky-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CANCELLED: 'bg-slate-100 text-slate-600 ring-slate-200',
}

const ALLOCATION_OPTIONS: { code: CostAllocationMethod; label: string }[] = [
  { code: 'BY_WEIGHT', label: 'Çəkiyə görə (kq)' },
  { code: 'BY_VOLUME', label: 'Həcmə görə (m³)' },
  { code: 'EQUAL', label: 'Bərabər bölgü' },
]

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.length >= 16 ? iso.slice(0, 16) : iso
}

function formatLocalDateTimeForApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed.slice(0, 19)
}

function getUtilBarColor(pct: number): string {
  if (pct > 100) return 'bg-rose-600'
  if (pct >= 85) return 'bg-amber-500'
  if (pct >= 50) return 'bg-emerald-500'
  return 'bg-blue-500'
}

export function TripsPage() {
  const { id: tripIdParam } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const { role, getStatusLabel } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const isAdmin = role === 'ADMIN'

  const [trips, setTrips] = useState<TripResponse[]>([])
  const [drivers, setDrivers] = useState<DriverResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [statusFilter, setStatusFilter] = useState<'' | TripStatus>('')
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  // Seçilmiş reys detalı
  const [selectedTrip, setSelectedTrip] = useState<TripResponse | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<ParsedApiError | null>(null)
  const [actionBusy, setActionBusy] = useState<string | null>(null)

  // Reysə yük əlavə etmə (konsolidasiya)
  const [availableShipments, setAvailableShipments] = useState<ShipmentResponse[]>([])
  const [availableLoading, setAvailableLoading] = useState(false)
  const [checkedShipmentIds, setCheckedShipmentIds] = useState<number[]>([])
  const [showAddShipmentsPanel, setShowAddShipmentsPanel] = useState(false)

  // Xərc bölüşdürmə üsulu
  const [distributeMethod, setDistributeMethod] = useState<CostAllocationMethod>('BY_WEIGHT')

  // Yeni Reys / Redaktə Modalı
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingTrip, setEditingTrip] = useState<TripResponse | null>(null)
  const [titleInput, setTitleInput] = useState('')
  const [corridorInput, setCorridorInput] = useState('')
  const [driverIdInput, setDriverIdInput] = useState('')
  const [plannedDepartureInput, setPlannedDepartureInput] = useState('')
  const [allocationInput, setAllocationInput] = useState<CostAllocationMethod>('BY_WEIGHT')
  const [carrierCostInput, setCarrierCostInput] = useState('0')
  const [fuelCostInput, setFuelCostInput] = useState('0')
  const [tollCostInput, setTollCostInput] = useState('0')
  const [notesInput, setNotesInput] = useState('')
  const [formSaving, setFormSaving] = useState(false)
  const [formError, setFormError] = useState<ParsedApiError | null>(null)
  const [formFieldErrors, setFormFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const fetchTrips = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const list = await getTripsApi({
        status: statusFilter || undefined,
        search: searchQuery || undefined,
      })
      setTrips(list)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, statusFilter, searchQuery])

  useEffect(() => {
    void fetchTrips()
  }, [fetchTrips])

  // Sürücü siyahısını modal üçün çək
  useEffect(() => {
    if (!canAccess) return
    getDriversApi({ page: 0, size: 100 })
      .then((res) => setDrivers(res.content))
      .catch(() => setDrivers([]))
  }, [canAccess])

  const loadTripDetail = useCallback(
    async (id: number) => {
      if (!canAccess) return
      setDetailLoading(true)
      setDetailError(null)
      try {
        const detail = await getTripByIdApi(id)
        setSelectedTrip(detail)
        setDistributeMethod(detail.allocationMethod || 'BY_WEIGHT')
      } catch (err) {
        setDetailError(parseApiError(err))
        setSelectedTrip(null)
      } finally {
        setDetailLoading(false)
      }
    },
    [canAccess],
  )

  useEffect(() => {
    if (tripIdParam) {
      const parsed = Number(tripIdParam)
      if (Number.isFinite(parsed) && parsed > 0) {
        void loadTripDetail(parsed)
      }
    } else {
      setSelectedTrip(null)
      setShowAddShipmentsPanel(false)
    }
  }, [tripIdParam, loadTripDetail])

  const loadAvailableShipments = async () => {
    setAvailableLoading(true)
    try {
      const page = await getShipmentsApi({ page: 0, size: 100, sort: 'id,desc' })
      const eligible = page.content.filter(
        (s) =>
          s.tripId == null &&
          s.status !== 'COMPLETED' &&
          s.status !== 'CANCELLED' &&
          s.status !== 'REJECTED',
      )
      setAvailableShipments(eligible)
    } catch {
      setAvailableShipments([])
    } finally {
      setAvailableLoading(false)
    }
  }

  const openCreateModal = () => {
    setEditingTrip(null)
    setTitleInput('')
    setCorridorInput('')
    setDriverIdInput('')
    setPlannedDepartureInput('')
    setAllocationInput('BY_WEIGHT')
    setCarrierCostInput('0')
    setFuelCostInput('0')
    setTollCostInput('0')
    setNotesInput('')
    setFormError(null)
    setFormFieldErrors({})
    setFormModalOpen(true)
  }

  const openEditModal = (trip: TripResponse) => {
    setEditingTrip(trip)
    setTitleInput(trip.title || '')
    setCorridorInput(trip.corridorName || '')
    setDriverIdInput(trip.driverId != null ? String(trip.driverId) : '')
    setPlannedDepartureInput(toDatetimeLocal(trip.plannedDepartureAt))
    setAllocationInput(trip.allocationMethod || 'BY_WEIGHT')
    setCarrierCostInput(String(trip.tripCarrierCost ?? 0))
    setFuelCostInput(String(trip.tripFuelCost ?? 0))
    setTollCostInput(String(trip.tripTollAndOtherCost ?? 0))
    setNotesInput(trip.notes || '')
    setFormError(null)
    setFormFieldErrors({})
    setFormModalOpen(true)
  }

  const handleSaveTrip = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFormError(null)

    const errors: Record<string, string> = {}
    if (!titleInput.trim() && !corridorInput.trim()) {
      errors.title = 'Reys başlığı və ya koridor adı mütləq doldurulmalıdır!'
    }
    const cCost = Number(carrierCostInput || 0)
    const fCost = Number(fuelCostInput || 0)
    const tCost = Number(tollCostInput || 0)
    if (Number.isNaN(cCost) || cCost < 0) errors.tripCarrierCost = 'Daşıyıcı xərci mənfi ola bilməz!'
    if (Number.isNaN(fCost) || fCost < 0) errors.tripFuelCost = 'Yanacaq xərci mənfi ola bilməz!'
    if (Number.isNaN(tCost) || tCost < 0) errors.tripTollAndOtherCost = 'Yol/gömrük xərci mənfi ola bilməz!'

    if (Object.keys(errors).length > 0) {
      setFormFieldErrors(errors)
      return
    }

    setFormFieldErrors({})
    setFormSaving(true)

    const payload: TripRequest = {
      title: titleInput.trim() || corridorInput.trim(),
      corridorName: corridorInput.trim() || titleInput.trim(),
      driverId: driverIdInput ? Number(driverIdInput) : null,
      plannedDepartureAt: formatLocalDateTimeForApi(plannedDepartureInput),
      allocationMethod: allocationInput,
      tripCarrierCost: cCost,
      tripFuelCost: fCost,
      tripTollAndOtherCost: tCost,
      notes: notesInput.trim() || null,
    }

    try {
      const saved = editingTrip
        ? await updateTripApi(editingTrip.id, payload)
        : await createTripApi(payload)
      setFormModalOpen(false)
      showToast(
        editingTrip
          ? `Reys yeniləndi: ${saved.tripNumber}`
          : `Yeni LTL reys yaradıldı: ${saved.tripNumber}`,
      )
      await fetchTrips()
      if (selectedTrip && selectedTrip.id === saved.id) {
        setSelectedTrip(saved)
        setDistributeMethod(saved.allocationMethod)
      }
    } catch (err) {
      const parsed = parseApiError(err)
      setFormError(parsed)
      setFormFieldErrors(parsed.fieldErrors)
    } finally {
      setFormSaving(false)
    }
  }

  const handleDeleteTrip = async (trip: TripResponse) => {
    if (!isAdmin) return
    const ok = window.confirm(
      `${trip.tripNumber} reysini silmək istəyirsiniz? Bağlı yüklər silinməyəcək, sadəcə reysdən ayrılacaq.`,
    )
    if (!ok) return

    setActionBusy(`delete-${trip.id}`)
    setError(null)
    try {
      await deleteTripApi(trip.id)
      showToast(`${trip.tripNumber} reysi silindi.`)
      if (selectedTrip?.id === trip.id) {
        navigate('/trips', { replace: true })
      }
      await fetchTrips()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleAddShipments = async () => {
    if (!selectedTrip || checkedShipmentIds.length === 0) return
    setActionBusy('add-shipments')
    setDetailError(null)
    try {
      const updated = await addShipmentsToTripApi(selectedTrip.id, checkedShipmentIds)
      setSelectedTrip(updated)
      setCheckedShipmentIds([])
      setShowAddShipmentsPanel(false)
      showToast(`${checkedShipmentIds.length} yük reysə uğurla konsolidasiya edildi!`)
      await fetchTrips()
    } catch (err) {
      setDetailError(parseApiError(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleRemoveShipment = async (shipmentId: number, tracking: string) => {
    if (!selectedTrip) return
    setActionBusy(`remove-${shipmentId}`)
    setDetailError(null)
    try {
      const updated = await removeShipmentFromTripApi(selectedTrip.id, shipmentId)
      setSelectedTrip(updated)
      showToast(`${tracking} reysdən ayrıldı.`)
      await fetchTrips()
    } catch (err) {
      setDetailError(parseApiError(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleDistributeCosts = async () => {
    if (!selectedTrip) return
    setActionBusy('distribute')
    setDetailError(null)
    try {
      const updated = await distributeTripCostsApi(selectedTrip.id, distributeMethod)
      setSelectedTrip(updated)
      showToast('SAP TM Xərc Bölüşdürülməsi tamamlandı! Bütün bağlı yüklərin mənfəəti yeniləndi.')
      await fetchTrips()
    } catch (err) {
      setDetailError(parseApiError(err))
    } finally {
      setActionBusy(null)
    }
  }

  const handleStatusChange = async (newStatus: TripStatus) => {
    if (!selectedTrip) return
    setActionBusy(`status-${newStatus}`)
    setDetailError(null)
    try {
      const updated = await updateTripStatusApi(selectedTrip.id, newStatus)
      setSelectedTrip(updated)
      showToast(`Reys statusu yeniləndi: ${updated.statusDisplayName}`)
      await fetchTrips()
    } catch (err) {
      setDetailError(parseApiError(err))
    } finally {
      setActionBusy(null)
    }
  }

  const toggleShipmentCheck = (id: number) => {
    setCheckedShipmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const summaryStats = useMemo(() => {
    const active = trips.filter((t) => t.status === 'PLANNED' || t.status === 'IN_TRANSIT').length
    const totalRev = trips.reduce((acc, t) => acc + Number(t.totalRevenue ?? 0), 0)
    const totalCost = trips.reduce((acc, t) => acc + Number(t.totalTripCost ?? 0), 0)
    return { active, totalRev, totalCost, net: totalRev - totalCost }
  }, [trips])

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            LTL Reyslər bölməsi yalnız Admin və Dispetçer üçündür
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

  const currency = selectedTrip?.currency || trips[0]?.currency || 'EUR'

  const inputCls = (err?: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      err
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  // =========================================================================
  // REYS DETAL GÖRÜNÜŞÜ (/trips/:id)
  // =========================================================================
  if (tripIdParam) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/trips"
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
            >
              <ArrowLeft className="h-4 w-4" />
              Reyslərə qayıt
            </Link>
            {selectedTrip && (
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100">{selectedTrip.tripNumber}</h2>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                      TRIP_STATUS_STYLES[selectedTrip.status]
                    }`}
                  >
                    {selectedTrip.statusDisplayName}
                  </span>
                  {selectedTrip.lossMaking && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                      <TrendingDown className="h-3.5 w-3.5" />
                      Zərərli Reys
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {selectedTrip.title}
                  {selectedTrip.corridorName && selectedTrip.corridorName !== selectedTrip.title
                    ? ` · ${selectedTrip.corridorName}`
                    : ''}
                </p>
              </div>
            )}
          </div>

          {selectedTrip && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditModal(selectedTrip)}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <Edit3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                Redaktə et
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTrip(selectedTrip)}
                  disabled={actionBusy !== null}
                  className="inline-flex items-center gap-1.5 rounded border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  Sil
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadTripDetail(selectedTrip.id)}
                disabled={detailLoading}
                className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <RefreshCw className={`h-4 w-4 ${detailLoading ? 'animate-spin' : ''}`} />
                Yenilə
              </button>
            </div>
          )}
        </div>

        {toast && (
          <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
            {toast}
          </div>
        )}

        <ErrorAlert error={detailError} />

        {detailLoading && !selectedTrip ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Reys detalları yüklənir...</p>
          </div>
        ) : selectedTrip ? (
          <>
            {/* Status keçidləri və Sürücü xülasəsi */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs lg:col-span-7">
                <p className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">
                  Reys Statusu və Vaxtlar
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedTrip.status === 'PLANNED' && (
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleStatusChange('IN_TRANSIT')}
                      className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {actionBusy === 'status-IN_TRANSIT' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      Yola Sal (IN_TRANSIT)
                    </button>
                  )}
                  {(selectedTrip.status === 'PLANNED' || selectedTrip.status === 'IN_TRANSIT') && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => void handleStatusChange('COMPLETED')}
                        className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {actionBusy === 'status-COMPLETED' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Reys Tamamlandı
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => void handleStatusChange('CANCELLED')}
                        className="inline-flex items-center gap-1.5 rounded border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Ləğv et
                      </button>
                    </>
                  )}
                </div>

                <div className="mt-4 grid gap-3 border-t border-slate-100 dark:border-slate-800 pt-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Planlanan çıxış</p>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateTime(selectedTrip.plannedDepartureAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Faktiki başlanğıc</p>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateTime(selectedTrip.startedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Tamamlanma</p>
                    <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {formatDateTime(selectedTrip.completedAt)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs lg:col-span-5">
                <p className="mb-2.5 text-xs font-bold tracking-wider text-slate-400 uppercase">
                  Təyin Olunmuş Nəqliyyat / Sürücü
                </p>
                {selectedTrip.driverId ? (
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {selectedTrip.driverFullName}
                      </p>
                      <span className="rounded bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                        {selectedTrip.driverVehiclePlate}
                      </span>
                      {selectedTrip.driverHasRefrigeration && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-200 dark:ring-cyan-800/70">
                          <Snowflake className="h-3 w-3" />
                          Reefer
                        </span>
                      )}
                      {selectedTrip.driverAdrCertified && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 ring-1 ring-orange-200 dark:ring-orange-800/70">
                          <Flame className="h-3 w-3" />
                          ADR
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Limitlər: {selectedTrip.driverMaxCapacity ?? '—'} kq ·{' '}
                      {selectedTrip.driverMaxVolumeM3 ?? '—'} m³ ·{' '}
                      {selectedTrip.driverMaxPalletCount ?? '—'} palet
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Hələ sürücü təyin edilməyib. &quot;Redaktə et&quot; ilə sürücü seçə bilərsiniz.
                  </p>
                )}
                {selectedTrip.notes && (
                  <p className="mt-3 rounded bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                    {selectedTrip.notes}
                  </p>
                )}
              </div>
            </div>

            {/* 3 Rəngli Doluluq Progress Bar-ı (Çəki %, Həcm %, Palet %) */}
            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  label: 'Çəki Doluluğu',
                  icon: Weight,
                  used: `${selectedTrip.totalWeight} kq`,
                  max:
                    selectedTrip.driverMaxCapacity != null
                      ? `${selectedTrip.driverMaxCapacity} kq`
                      : 'Limitsiz',
                  pct: selectedTrip.weightUtilizationPercent,
                },
                {
                  label: 'Həcm Doluluğu (m³)',
                  icon: Box,
                  used: `${selectedTrip.totalVolumeM3} m³`,
                  max:
                    selectedTrip.driverMaxVolumeM3 != null
                      ? `${selectedTrip.driverMaxVolumeM3} m³`
                      : 'Limitsiz',
                  pct: selectedTrip.volumeUtilizationPercent,
                },
                {
                  label: 'Palet Doluluğu (Avropalet)',
                  icon: Layers,
                  used: `${selectedTrip.totalPallets} palet`,
                  max:
                    selectedTrip.driverMaxPalletCount != null
                      ? `${selectedTrip.driverMaxPalletCount} palet`
                      : 'Limitsiz',
                  pct: selectedTrip.palletUtilizationPercent,
                },
              ].map((metric) => {
                const Icon = metric.icon
                const pctNum = metric.pct != null ? Number(metric.pct) : 0
                return (
                  <div
                    key={metric.label}
                    className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
                      <span className="flex items-center gap-1.5">
                        <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        {metric.label}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {metric.pct != null ? `${pctNum.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${getUtilBarColor(
                          pctNum,
                        )}`}
                        style={{ width: `${Math.min(100, Math.max(0, pctNum))}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <strong className="text-slate-800 dark:text-slate-200">{metric.used}</strong> / {metric.max}
                    </p>
                  </div>
                )
              })}
            </div>

            {/* SAP TM Maliyyə & Xərc Bölüşdürülməsi Paneli */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    <Calculator className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                    SAP TM Reys Maliyyəsi və Xərc Bölüşdürülməsi (Cost Distribution)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Reysin ümumi daşıyıcı, yanacaq və yol xərclərini içindəki yüklər arasında
                    qəpiyinə qədər proporsional bölüşdürün
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={distributeMethod}
                    onChange={(e) => setDistributeMethod(e.target.value as CostAllocationMethod)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500"
                  >
                    {ALLOCATION_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={actionBusy !== null || selectedTrip.shipmentCount === 0}
                    onClick={() => void handleDistributeCosts()}
                    className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {actionBusy === 'distribute' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Banknote className="h-4 w-4" />
                    )}
                    Xərcləri Yüklərə Bölüşdür
                  </button>
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Cəmi Müştəri Gəliri</p>
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(selectedTrip.totalRevenue, currency)}
                  </p>
                </div>
                <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Cəmi Reys Xərci</p>
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(selectedTrip.totalTripCost, currency)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    D: {selectedTrip.tripCarrierCost} · Y: {selectedTrip.tripFuelCost} · Digər:{' '}
                    {selectedTrip.tripTollAndOtherCost}
                  </p>
                </div>
                <div
                  className={`rounded p-3.5 ${
                    selectedTrip.lossMaking ? 'bg-rose-50 dark:bg-rose-950/45' : 'bg-emerald-50 dark:bg-emerald-950/45'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium ${
                      selectedTrip.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    Reys Xalis Mənfəəti
                  </p>
                  <p
                    className={`mt-1 text-base font-bold tabular-nums ${
                      selectedTrip.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {formatMoney(selectedTrip.tripNetProfit, currency)}
                  </p>
                </div>
                <div className="rounded bg-blue-50 dark:bg-blue-950/45 p-3.5">
                  <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400">Reys Marjası (%)</p>
                  <p className="mt-1 text-base font-bold text-blue-900 dark:text-blue-200 tabular-nums">
                    {Number(selectedTrip.tripMarginPercent ?? 0).toFixed(2)}%
                  </p>
                </div>
                <div className="rounded bg-indigo-50/70 p-3.5">
                  <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">Aktiv Bölgü Üsulu</p>
                  <p className="mt-1 text-sm font-bold text-indigo-900 dark:text-indigo-200">
                    {selectedTrip.allocationMethodDisplayName}
                  </p>
                </div>
              </div>
            </div>

            {/* Konsolidasiya Olunmuş Yüklər + Yük Əlavə Etmə Paneli */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                    Reysdəki Yüklər ({selectedTrip.shipmentCount})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hər yükün tutum payı, bölüşdürülmüş daxili xərci və xalis mənfəəti
                  </p>
                </div>

                {selectedTrip.status !== 'COMPLETED' && selectedTrip.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showAddShipmentsPanel
                      setShowAddShipmentsPanel(next)
                      setCheckedShipmentIds([])
                      if (next) void loadAvailableShipments()
                    }}
                    className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
                  >
                    <PackagePlus className="h-4 w-4" />
                    Yük Əlavə Et (Konsolidasiya)
                  </button>
                )}
              </div>

              {/* Çoxlu seçimlə yük əlavə etmə qutusu */}
              {showAddShipmentsPanel && (
                <div className="mb-5 rounded-md border border-blue-200 dark:border-blue-800/70 bg-blue-50/40 dark:bg-blue-950/40 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                      Reyssiz uyğun yükləri seçin (ADR+Qida, Reefer və tutum avtomatik yoxlanılır)
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddShipmentsPanel(false)}
                      className="rounded-lg p-1 text-slate-500 dark:text-slate-400 hover:bg-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {availableLoading ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                      Reyssiz yüklər yüklənir...
                    </div>
                  ) : availableShipments.length === 0 ? (
                    <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                      Hazırda reysə əlavə edilə bilən boş yük yoxdur.
                    </p>
                  ) : (
                    <>
                      <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                        {availableShipments.map((s) => {
                          const checked = checkedShipmentIds.includes(s.id)
                          return (
                            <label
                              key={s.id}
                              className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded border px-3.5 py-2.5 text-xs transition ${
                                checked
                                  ? 'border-blue-400 bg-white dark:bg-[#111827] ring-1 ring-blue-300'
                                  : 'border-slate-200 bg-white/80 hover:bg-white'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleShipmentCheck(s.id)}
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 dark:text-blue-400"
                                />
                                <div>
                                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                    {s.trackingNumber}
                                  </span>{' '}
                                  <span className="text-slate-600 dark:text-slate-400">
                                    · {s.origin} → {s.destination}
                                  </span>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    <span>{s.weight} kq</span>
                                    {s.volumeM3 != null && <span>· {s.volumeM3} m³</span>}
                                    {s.palletCount != null && <span>· {s.palletCount} palet</span>}
                                    {s.requiresRefrigeration && (
                                      <span className="rounded bg-cyan-50 dark:bg-cyan-950/45 px-1.5 font-semibold text-cyan-700 dark:text-cyan-300">
                                        Reefer
                                      </span>
                                    )}
                                    {s.isHazmat && (
                                      <span className="rounded bg-orange-50 dark:bg-orange-950/45 px-1.5 font-semibold text-orange-700 dark:text-orange-300">
                                        ADR
                                      </span>
                                    )}
                                    {s.isFoodGrade && (
                                      <span className="rounded bg-emerald-50 dark:bg-emerald-950/45 px-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                        Qida
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                                {formatMoney(s.totalCost, s.currency)}
                              </span>
                            </label>
                          )
                        })}
                      </div>

                      <div className="mt-3 flex items-center justify-end gap-2">
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          Seçilib: <strong>{checkedShipmentIds.length}</strong> yük
                        </span>
                        <button
                          type="button"
                          disabled={checkedShipmentIds.length === 0 || actionBusy !== null}
                          onClick={() => void handleAddShipments()}
                          className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          {actionBusy === 'add-shipments' && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Seçilmişləri Reysə Əlavə Et
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {selectedTrip.shipments.length === 0 ? (
                <div className="rounded border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0F172A] py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Bu reysə hələ yük əlavə edilməyib. Yuxarıdakı &quot;Yük Əlavə Et&quot; düyməsi ilə
                  yükləri konsolidasiya edin.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                        <th className="px-3 py-3">İzləmə № / Nişanlar</th>
                        <th className="px-3 py-3">Marşrut</th>
                        <th className="px-3 py-3">Tutum</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3 text-right">Gəlir</th>
                        <th className="px-3 py-3 text-right">Bölüşdürülmüş Xərc</th>
                        <th className="px-3 py-3 text-right">Xalis Mənfəət</th>
                        <th className="px-3 py-3 text-right">Ayır</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedTrip.shipments.map((s) => (
                        <tr
                          key={s.id}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/70 ${s.lossMaking ? 'bg-rose-50/35 dark:bg-rose-950/30' : ''}`}
                        >
                          <td className="px-3 py-3 align-top">
                            <Link
                              to={`/shipments/${s.id}`}
                              className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {s.trackingNumber}
                            </Link>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {s.requiresRefrigeration && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                  <Snowflake className="h-2.5 w-2.5" />
                                  Reefer
                                </span>
                              )}
                              {s.isHazmat && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:text-orange-300">
                                  <Flame className="h-2.5 w-2.5" />
                                  ADR
                                </span>
                              )}
                              {s.isFoodGrade && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 dark:bg-emerald-950/45 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <Leaf className="h-2.5 w-2.5" />
                                  Qida
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3 align-top font-medium text-slate-800 dark:text-slate-200">
                            {s.origin} → {s.destination}
                          </td>

                          <td className="px-3 py-3 align-top text-slate-600 dark:text-slate-400 tabular-nums">
                            {s.weight ?? 0} kq
                            {s.volumeM3 != null ? ` · ${s.volumeM3} m³` : ''}
                            {s.palletCount != null ? ` · ${s.palletCount} palet` : ''}
                          </td>

                          <td className="px-3 py-3 align-top">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                                STATUS_BADGE_STYLES[s.status ?? ''] ??
                                'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 ring-slate-200 dark:ring-slate-700'
                              }`}
                            >
                              {s.statusDisplayName || getStatusLabel(s.status ?? '')}
                            </span>
                          </td>

                          <td className="px-3 py-3 text-right align-top font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatMoney(s.totalCost, currency)}
                          </td>

                          <td className="px-3 py-3 text-right align-top tabular-nums">
                            <p className="font-bold text-indigo-800 dark:text-indigo-300">
                              {formatMoney(s.totalInternalCost, currency)}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              D:{s.carrierCost} · Y:{s.actualFuelCost} · G:{s.tollAndOtherCost}
                            </p>
                          </td>

                          <td className="px-3 py-3 text-right align-top tabular-nums">
                            <p
                              className={`font-bold ${
                                s.lossMaking ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {formatMoney(s.netProfit, currency)}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {Number(s.marginPercent ?? 0).toFixed(1)}%
                            </p>
                          </td>

                          <td className="px-3 py-3 text-right align-top">
                            <button
                              type="button"
                              disabled={actionBusy !== null}
                              onClick={() => void handleRemoveShipment(s.id, s.trackingNumber)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-50"
                              title="Yükü reysdən ayır"
                            >
                              {actionBusy === `remove-${s.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Unlink className="h-3 w-3" />
                              )}
                              Ayır
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}

        {/* Modalı burada da render edirik ki, detal səhifəsindən redaktə işləsin */}
        {formModalOpen && renderFormModal()}
      </div>
    )
  }

  function renderFormModal() {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
        <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingTrip ? `Reys Redaktəsi (${editingTrip.tripNumber})` : 'Yeni LTL Reys Yarat'}
            </h3>
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              disabled={formSaving}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSaveTrip} className="space-y-4 overflow-y-auto p-6" noValidate>
            <ErrorAlert error={formError} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Reys başlığı <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Bakı – Tbilisi LTL Reys #1"
                  value={titleInput}
                  onChange={(e) => {
                    setTitleInput(e.target.value)
                    if (formFieldErrors.title) {
                      setFormFieldErrors((p) => ({ ...p, title: '' }))
                    }
                  }}
                  className={inputCls(formFieldErrors.title)}
                />
                {formFieldErrors.title && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{formFieldErrors.title}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Koridor / Marşrut adı
                </label>
                <input
                  type="text"
                  placeholder="Bakı → Gəncə → Tbilisi"
                  value={corridorInput}
                  onChange={(e) => setCorridorInput(e.target.value)}
                  className={inputCls(formFieldErrors.corridorName)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Sürücü / Nəqliyyat vasitəsi
                </label>
                <select
                  value={driverIdInput}
                  onChange={(e) => setDriverIdInput(e.target.value)}
                  className={inputCls(formFieldErrors.driverId)}
                >
                  <option value="">— Sürücü sonradan seçiləcək —</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.firstName} {d.lastName} ({d.vehiclePlate}) · {d.maxCapacity ?? '∞'} kq
                      {d.hasRefrigeration ? ' [Reefer]' : ''}
                      {d.adrCertified ? ' [ADR]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Planlaşdırılan çıxış tarixi
                </label>
                <input
                  type="datetime-local"
                  value={plannedDepartureInput}
                  onChange={(e) => setPlannedDepartureInput(e.target.value)}
                  className={inputCls(formFieldErrors.plannedDepartureAt)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="sm:col-span-4 lg:col-span-1">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Xərc Bölgü Üsulu
                </label>
                <select
                  value={allocationInput}
                  onChange={(e) => setAllocationInput(e.target.value as CostAllocationMethod)}
                  className={inputCls()}
                >
                  {ALLOCATION_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Daşıyıcı xərci
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={carrierCostInput}
                  onChange={(e) => setCarrierCostInput(e.target.value)}
                  className={inputCls(formFieldErrors.tripCarrierCost)}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Yanacaq xərci
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fuelCostInput}
                  onChange={(e) => setFuelCostInput(e.target.value)}
                  className={inputCls(formFieldErrors.tripFuelCost)}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Yol / Gömrük xərci
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tollCostInput}
                  onChange={(e) => setTollCostInput(e.target.value)}
                  className={inputCls(formFieldErrors.tripTollAndOtherCost)}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Qeydlər</label>
              <textarea
                rows={2}
                placeholder="Reys, bərə və ya gömrük keçidi barədə əlavə qeydlər..."
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className={inputCls(formFieldErrors.notes)}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                disabled={formSaving}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                Ləğv et
              </button>
              <button
                type="submit"
                disabled={formSaving}
                className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {formSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {editingTrip ? 'Yadda saxla' : 'Reys yarat'}
              </button>
            </div>
          </form>
        </div>
      </div>
    )
  }

  // =========================================================================
  // REYSLƏR SİYAHISI (/trips)
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            LTL Reys Konsolidasiyası (Freight Orders)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Yükləri bir TIR-da konsolidasiya edin, tutum doluluğunu izləyin və xərcləri bölüşdürün
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Yeni Reys
        </button>
      </div>

      {/* Üst xülasə kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Cəmi / Aktiv Reyslər</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {trips.length}{' '}
            <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">({summaryStats.active} aktiv)</span>
          </p>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Reys Gəlirləri Cəmi</p>
          <p className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatMoney(summaryStats.totalRev, currency)}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Reys Xərcləri Cəmi</p>
          <p className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatMoney(summaryStats.totalCost, currency)}
          </p>
        </div>
        <div
          className={`rounded-md border p-4 shadow-xs ${
            summaryStats.net < 0
              ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/45'
              : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/45'
          }`}
        >
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase">Ümumi Reys Mənfəəti</p>
          <p
            className={`mt-2 flex items-center gap-1.5 text-xl font-bold tabular-nums ${
              summaryStats.net < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {summaryStats.net < 0 ? (
              <TrendingDown className="h-5 w-5" />
            ) : (
              <TrendingUp className="h-5 w-5" />
            )}
            {formatMoney(summaryStats.net, currency)}
          </p>
        </div>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Filtr paneli */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
        <div className="relative min-w-[230px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Reys №, koridor, sürücü və ya nömrə nişanı üzrə axtar..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-2 pr-3.5 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as '' | TripStatus)}
          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
        >
          <option value="">Bütün statuslar</option>
          <option value="PLANNED">Planlaşdırıldı</option>
          <option value="IN_TRANSIT">Yoldadır</option>
          <option value="COMPLETED">Tamamlandı</option>
          <option value="CANCELLED">Ləğv edildi</option>
        </select>

        <button
          type="button"
          onClick={() => void fetchTrips()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      <ErrorAlert error={error} />

      {/* Reys Siyahısı */}
      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && trips.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">LTL reyslər yüklənir...</p>
          </div>
        ) : trips.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <Layers className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">Reys tapılmadı</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              İlk LTL konsolidasiya reysini yaratmaq üçün &quot;Yeni Reys&quot; düyməsini sıxın.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">Reys № / Koridor</th>
                  <th className="px-4 py-3.5">Sürücü / Avtomobil</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Doluluq (Çəki / Həcm / Palet)</th>
                  <th className="px-4 py-3.5 text-right">Gəlir / Xərc</th>
                  <th className="px-4 py-3.5 text-right">Xalis Mənfəət</th>
                  <th className="px-4 py-3.5 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {trips.map((t) => (
                  <tr
                    key={t.id}
                    className={`transition hover:bg-slate-50/80 dark:hover:bg-slate-800/70 ${
                      t.lossMaking ? 'bg-rose-50/35 dark:bg-rose-950/30' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5 align-top">
                      <Link
                        to={`/trips/${t.id}`}
                        className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {t.tripNumber}
                      </Link>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">{t.title}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <Package className="h-3 w-3" />
                        <strong>{t.shipmentCount}</strong> yük
                        {t.plannedDepartureAt && (
                          <>
                            <span>·</span>
                            <Calendar className="h-3 w-3" />
                            {formatDateTime(t.plannedDepartureAt)}
                          </>
                        )}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {t.driverFullName ? (
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">{t.driverFullName}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              <Truck className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                              {t.driverVehiclePlate}
                            </span>
                            {t.driverHasRefrigeration && (
                              <span className="rounded bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                Reefer
                              </span>
                            )}
                            {t.driverAdrCertified && (
                              <span className="rounded bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:text-orange-300">
                                ADR
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Təyin edilməyib</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                          TRIP_STATUS_STYLES[t.status]
                        }`}
                      >
                        {t.statusDisplayName}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                        <span className="rounded-md bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-300">
                          Çəki:{' '}
                          {t.weightUtilizationPercent != null
                            ? `${Number(t.weightUtilizationPercent).toFixed(0)}%`
                            : `${t.totalWeight} kq`}
                        </span>
                        <span className="rounded-md bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 font-semibold text-blue-700 dark:text-blue-400">
                          Həcm:{' '}
                          {t.volumeUtilizationPercent != null
                            ? `${Number(t.volumeUtilizationPercent).toFixed(0)}%`
                            : `${t.totalVolumeM3} m³`}
                        </span>
                        <span className="rounded-md bg-indigo-50 dark:bg-indigo-950/45 px-2 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300">
                          Palet:{' '}
                          {t.palletUtilizationPercent != null
                            ? `${Number(t.palletUtilizationPercent).toFixed(0)}%`
                            : `${t.totalPallets}`}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top tabular-nums">
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        {formatMoney(t.totalRevenue, t.currency)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Xərc: {formatMoney(t.totalTripCost, t.currency)}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top tabular-nums">
                      <p
                        className={`font-bold ${
                          t.lossMaking ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatMoney(t.tripNetProfit, t.currency)}
                      </p>
                      <div className="mt-0.5 flex items-center justify-end gap-1">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {Number(t.tripMarginPercent ?? 0).toFixed(1)}%
                        </span>
                        {t.lossMaking && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Zərər
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/trips/${t.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/45 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 transition hover:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          İdarə et
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          className="rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Redaktə et"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTrip(t)}
                            disabled={actionBusy !== null}
                            className="rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            title="Sil"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formModalOpen && renderFormModal()}
    </div>
  )
}
