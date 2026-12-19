import {
  Box,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Edit3,
  Flame,
  Info,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Route,
  Save,
  Search,
  ShieldAlert,
  Snowflake,
  Trash2,
  Truck,
  UserCheck,
  Weight,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  createDriverApi,
  deleteDriverApi,
  getDriversApi,
  updateDriverApi,
} from '../api/driversApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { DriverResponse, PageResponse } from '../types/api'
import { formatTimeShort } from '../utils/shipmentStyles'

function toTimeInput(val: string | null | undefined): string {
  if (!val) return ''
  return val.length >= 5 ? val.slice(0, 5) : val
}

function formatTimeForDriverApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed.slice(0, 8)
}

export function DriversPage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const isAdmin = role === 'ADMIN'

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [restingFilter, setRestingFilter] = useState<'all' | 'active' | 'resting'>('all')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(15)

  const [pageData, setPageData] = useState<PageResponse<DriverResponse> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Yarat / Redaktə modalı
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingDriver, setEditingDriver] = useState<DriverResponse | null>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [vehiclePlate, setVehiclePlate] = useState('')
  const [maxCapacity, setMaxCapacity] = useState('')
  const [maxVolumeM3, setMaxVolumeM3] = useState('82')
  const [maxPalletCount, setMaxPalletCount] = useState('33')
  const [hasRefrigeration, setHasRefrigeration] = useState(false)
  const [adrCertified, setAdrCertified] = useState(false)
  const [shiftStart, setShiftStart] = useState('')
  const [shiftEnd, setShiftEnd] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // Silmə təsdiqi (yalnız ADMIN)
  const [deletingDriver, setDeletingDriver] = useState<DriverResponse | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(0)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 3500)
  }

  const fetchDrivers = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const resting =
        restingFilter === 'all' ? undefined : restingFilter === 'resting'
      const result = await getDriversApi({
        search: search || undefined,
        resting,
        page,
        size,
        sort: 'id,desc',
      })
      setPageData(result)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, search, restingFilter, page, size])

  useEffect(() => {
    void fetchDrivers()
  }, [fetchDrivers])

  const openCreateModal = () => {
    setEditingDriver(null)
    setFirstName('')
    setLastName('')
    setPhone('')
    setEmail('')
    setVehiclePlate('')
    setMaxCapacity('1500')
    setMaxVolumeM3('82')
    setMaxPalletCount('33')
    setHasRefrigeration(false)
    setAdrCertified(false)
    setShiftStart('09:00')
    setShiftEnd('18:00')
    setModalError(null)
    setFieldErrors({})
    setFormModalOpen(true)
  }

  const openEditModal = (driver: DriverResponse) => {
    setEditingDriver(driver)
    setFirstName(driver.firstName || '')
    setLastName(driver.lastName || '')
    setPhone(driver.phone || '')
    setEmail(driver.email || '')
    setVehiclePlate(driver.vehiclePlate || '')
    setMaxCapacity(driver.maxCapacity != null ? String(driver.maxCapacity) : '')
    setMaxVolumeM3(driver.maxVolumeM3 != null ? String(driver.maxVolumeM3) : '82')
    setMaxPalletCount(driver.maxPalletCount != null ? String(driver.maxPalletCount) : '33')
    setHasRefrigeration(Boolean(driver.hasRefrigeration))
    setAdrCertified(Boolean(driver.adrCertified))
    setShiftStart(toTimeInput(driver.shiftStart))
    setShiftEnd(toTimeInput(driver.shiftEnd))
    setModalError(null)
    setFieldErrors({})
    setFormModalOpen(true)
  }

  const clearFieldError = (name: string) => {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setModalError(null)

    const errors: Record<string, string> = {}
    if (!firstName.trim()) errors.firstName = 'Ad boş ola bilməz!'
    if (!lastName.trim()) errors.lastName = 'Soyad boş ola bilməz!'
    if (!phone.trim()) errors.phone = 'Telefon nömrəsi boş ola bilməz!'
    if (!email.trim()) {
      errors.email = 'Email boş ola bilməz!'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Düzgün email ünvanı daxil edin!'
    }
    if (!vehiclePlate.trim()) errors.vehiclePlate = 'Avtomobil nömrəsi boş ola bilməz!'

    let parsedCap: number | null = null
    if (maxCapacity.trim() !== '') {
      parsedCap = Number(maxCapacity)
      if (Number.isNaN(parsedCap) || parsedCap <= 0) {
        errors.maxCapacity = 'Maksimum tutum sıfırdan böyük olmalıdır!'
      }
    }

    let parsedVol: number | null = null
    if (maxVolumeM3.trim() !== '') {
      parsedVol = Number(maxVolumeM3)
      if (Number.isNaN(parsedVol) || parsedVol <= 0) {
        errors.maxVolumeM3 = 'Maksimum həcm (m³) sıfırdan böyük olmalıdır!'
      }
    }

    let parsedPallets: number | null = null
    if (maxPalletCount.trim() !== '') {
      parsedPallets = Number(maxPalletCount)
      if (Number.isNaN(parsedPallets) || !Number.isInteger(parsedPallets) || parsedPallets <= 0) {
        errors.maxPalletCount = 'Maksimum palet sayı müsbət tam ədəd olmalıdır!'
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)
    try {
      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        vehiclePlate: vehiclePlate.trim().toUpperCase(),
        maxCapacity: parsedCap,
        maxVolumeM3: parsedVol,
        maxPalletCount: parsedPallets,
        hasRefrigeration,
        adrCertified,
        shiftStart: formatTimeForDriverApi(shiftStart),
        shiftEnd: formatTimeForDriverApi(shiftEnd),
      }

      if (editingDriver) {
        const updated = await updateDriverApi(editingDriver.id, payload)
        showToast(`Sürücü yeniləndi: ${updated.firstName} ${updated.lastName}`)
      } else {
        const created = await createDriverApi(payload)
        showToast(`Yeni sürücü yaradıldı: ${created.firstName} ${created.lastName}`)
      }

      setFormModalOpen(false)
      void fetchDrivers()
    } catch (err) {
      const parsed = parseApiError(err)
      setModalError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingDriver) return
    setDeleteBusy(true)
    setError(null)
    try {
      await deleteDriverApi(deletingDriver.id)
      const fullName = `${deletingDriver.firstName} ${deletingDriver.lastName}`
      setDeletingDriver(null)
      showToast(`Sürücü silindi: ${fullName}`)
      void fetchDrivers()
    } catch (err) {
      setError(parseApiError(err))
      setDeletingDriver(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Bu bölmə yalnız Admin və Dispetçer üçündür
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

  const drivers = pageData?.content ?? []
  const totalPages = pageData?.totalPages ?? 0
  const totalElements = pageData?.totalElements ?? 0

  const inputCls = (field: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      fieldErrors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="space-y-5">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Sürücülər və Avtopark</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cəmi <span className="font-semibold text-slate-700 dark:text-slate-300">{totalElements}</span> sürücü
            profili
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchDrivers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Yeni Sürücü
          </button>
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
            placeholder="Ad, soyad, avtomobil nömrəsi və ya email üzrə axtar..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-2 pr-3.5 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <select
          value={restingFilter}
          onChange={(e) => {
            setRestingFilter(e.target.value as 'all' | 'active' | 'resting')
            setPage(0)
          }}
          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          <option value="all">Bütün sürücülər</option>
          <option value="active">Aktiv (Növbədə)</option>
          <option value="resting">İstirahətdə</option>
        </select>
      </div>

      <ErrorAlert error={error} />

      {/* Sürücü kartları / cədvəl */}
      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && !pageData ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Sürücülər yüklənir...</p>
          </div>
        ) : drivers.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <Truck className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">Sürücü tapılmadı</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {search || restingFilter !== 'all'
                ? 'Seçilmiş filtrlərə uyğun sürücü yoxdur.'
                : 'İlk sürücünü əlavə etmək üçün "Yeni Sürücü" düyməsini sıxın.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">Sürücü</th>
                  <th className="px-4 py-3.5">Avtomobil / Tutum</th>
                  <th className="px-4 py-3.5">Növbə saatı</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Sürətli Keçid və Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {drivers.map((d) => (
                  <tr key={d.id} className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/70">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {d.firstName} {d.lastName}
                      </p>
                      <div className="mt-1 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <p className="flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {d.email}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {d.phone}
                        </p>
                      </div>
                      {d.userId && (
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/45 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400">
                          <UserCheck className="h-3 w-3" />
                          DRIVER hesabı bağlıdır
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span className="inline-flex items-center gap-1.5 rounded bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-slate-800 dark:text-slate-200">
                        <Truck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        {d.vehiclePlate}
                      </span>
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        <Weight className="h-3.5 w-3.5 text-slate-400" />
                        Maks. tutum:{' '}
                        <strong>
                          {d.maxCapacity != null ? `${d.maxCapacity} kq` : 'Limitsiz'}
                        </strong>
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {(d.maxVolumeM3 != null || d.maxPalletCount != null) && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                            <Box className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                            {d.maxVolumeM3 ?? '—'} m³ / {d.maxPalletCount ?? '—'} palet
                          </span>
                        )}
                        {d.hasRefrigeration && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-200 dark:ring-cyan-800/70">
                            <Snowflake className="h-3 w-3" />
                            Reefer
                          </span>
                        )}
                        {d.adrCertified && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 ring-1 ring-orange-200 dark:ring-orange-800/70">
                            <Flame className="h-3 w-3" />
                            ADR
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {d.shiftStart || d.shiftEnd ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] px-2.5 py-1 font-medium">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {formatTimeShort(d.shiftStart)} – {formatTimeShort(d.shiftEnd)}
                        </span>
                      ) : (
                        <span className="text-slate-400">24/7 (təyin edilməyib)</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      {d.isResting ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/45 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 ring-1 ring-amber-200 dark:ring-amber-800/70 ring-inset">
                          <Coffee className="h-3.5 w-3.5" />
                          İstirahətdə
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/45 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-200 dark:ring-emerald-800/70 ring-inset">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          Aktiv / İşdə
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <Link
                          to={`/routes?driverId=${d.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/45 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition hover:bg-indigo-100"
                          title="Sürücünün optimal marşrut xəritəsinə bax"
                        >
                          <Route className="h-3.5 w-3.5" />
                          Optimal Marşrut
                        </Link>

                        <Link
                          to={`/tachograph?driverId=${d.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                          title="Sürücünün AETR taxoqraf statusuna bax"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          AETR Taxoqraf
                        </Link>

                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 transition hover:border-blue-200 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                          title="Redaktə et"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeletingDriver(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 transition hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            title="Sürücünü sil"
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
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <span className="tabular-nums">
                · Cəmi <strong>{totalElements}</strong> sürücü (Səhifə {page + 1} /{' '}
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

      {/* Yarat / Redaktə Modalı */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingDriver ? 'Sürücü Profilini Redaktə Et' : 'Yeni Sürücü Profili'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-6" noValidate>
              <ErrorAlert error={modalError} />

              <div className="flex items-start gap-2.5 rounded border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 p-3 text-xs text-blue-800 dark:text-blue-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>
                  Sürücünün sistemə daxil olub öz yüklərini, marşrutunu və taxoqrafını görə bilməsi
                  üçün buradakı <strong>email</strong> ünvanı onun <code>DRIVER</code> istifadəçi
                  hesabının emaili ilə eyni olmalıdır.
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Elvin"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value)
                      clearFieldError('firstName')
                    }}
                    className={inputCls('firstName')}
                  />
                  {fieldErrors.firstName && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.firstName}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Soyad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Quliyev"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value)
                      clearFieldError('lastName')
                    }}
                    className={inputCls('lastName')}
                  />
                  {fieldErrors.lastName && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.lastName}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    E-poçt <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="surucu@sirket.az"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      clearFieldError('email')
                    }}
                    className={inputCls('email')}
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.email}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Telefon <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="+994501234567"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value)
                      clearFieldError('phone')
                    }}
                    className={inputCls('phone')}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Avtomobil nömrəsi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="99-AA-123"
                    value={vehiclePlate}
                    onChange={(e) => {
                      setVehiclePlate(e.target.value)
                      clearFieldError('vehiclePlate')
                    }}
                    className={inputCls('vehiclePlate')}
                  />
                  {fieldErrors.vehiclePlate && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.vehiclePlate}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Maksimum tutum (kq)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="1500"
                    value={maxCapacity}
                    onChange={(e) => {
                      setMaxCapacity(e.target.value)
                      clearFieldError('maxCapacity')
                    }}
                    className={inputCls('maxCapacity')}
                  />
                  {fieldErrors.maxCapacity && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.maxCapacity}
                    </p>
                  )}
                </div>
              </div>

              {/* Çoxölçülü tutum (m³ / Avropalet) və Reefer / ADR avadanlığı */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Maksimum həcm (m³)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    placeholder="82"
                    value={maxVolumeM3}
                    onChange={(e) => {
                      setMaxVolumeM3(e.target.value)
                      clearFieldError('maxVolumeM3')
                    }}
                    className={inputCls('maxVolumeM3')}
                  />
                  {fieldErrors.maxVolumeM3 && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.maxVolumeM3}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Maksimum palet sayı (Avropalet)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="33"
                    value={maxPalletCount}
                    onChange={(e) => {
                      setMaxPalletCount(e.target.value)
                      clearFieldError('maxPalletCount')
                    }}
                    className={inputCls('maxPalletCount')}
                  />
                  {fieldErrors.maxPalletCount && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.maxPalletCount}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-cyan-50/60">
                  <input
                    type="checkbox"
                    checked={hasRefrigeration}
                    onChange={(e) => setHasRefrigeration(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-cyan-600 focus:ring-cyan-500"
                  />
                  <Snowflake className="h-4 w-4 text-cyan-600" />
                  Soyuducu / Reefer kuzov
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-orange-50/60">
                  <input
                    type="checkbox"
                    checked={adrCertified}
                    onChange={(e) => setAdrCertified(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-orange-600 focus:ring-orange-500"
                  />
                  <Flame className="h-4 w-4 text-orange-600" />
                  ADR (təhlükəli yük) sertifikatı
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Növbə başlanğıcı
                  </label>
                  <input
                    type="time"
                    value={shiftStart}
                    onChange={(e) => setShiftStart(e.target.value)}
                    className={inputCls('shiftStart')}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Növbə sonu
                  </label>
                  <input
                    type="time"
                    value={shiftEnd}
                    onChange={(e) => setShiftEnd(e.target.value)}
                    className={inputCls('shiftEnd')}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  disabled={submitting}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {editingDriver ? 'Yenilə' : 'Yarat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Silmə Təsdiqi Modalı (ADMIN) */}
      {deletingDriver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Sürücünü silməyə əminsiniz?</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>
                {deletingDriver.firstName} {deletingDriver.lastName}
              </strong>{' '}
              ({deletingDriver.vehiclePlate}) profili silinəcək. Əgər sürücüyə bağlı yüklər varsa,
              silmə əməliyyatı bloklanacaq.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingDriver(null)}
                disabled={deleteBusy}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                Ləğv et
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleteBusy}
                className="inline-flex items-center gap-2 rounded bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleteBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Bəli, sil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
