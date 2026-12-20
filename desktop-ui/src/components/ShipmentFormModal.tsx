import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Flame,
  Globe2,
  Home,
  Leaf,
  Loader2,
  MapPin,
  PackagePlus,
  Save,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { getCustomersApi } from '../api/customersApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  createShipmentApi,
  estimateShipmentApi,
  updateShipmentApi,
} from '../api/shipmentsApi'
import { useAuth } from '../context/AuthContext'
import type {
  CustomerResponse,
  ShipmentEstimateResponse,
  ShipmentResponse,
} from '../types/api'
import { formatMoney } from '../utils/shipmentStyles'
import { ErrorAlert } from './ErrorAlert'
import { LocationPickerMap } from './LocationPickerMap'

interface ShipmentFormModalProps {
  open: boolean
  initialShipment?: ShipmentResponse | null
  onClose: () => void
  onSaved: (shipment: ShipmentResponse) => void
}

function toDatetimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.length >= 16 ? iso.slice(0, 16) : iso
}

function toTimeInput(time: string | null | undefined): string {
  if (!time) return ''
  return time.length >= 5 ? time.slice(0, 5) : time
}

function formatScheduledAtForApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  // Lokal datetime-local dəyərini heç vaxt UTC-yə (.toISOString()) çevirmədən YYYY-MM-DDTHH:mm:ss formatında saxla
  const normalized = trimmed.replace(/(Z|[+-]\d{2}:\d{2})$/i, '')
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
    return `${normalized}:00`
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(normalized)) {
    return normalized.slice(0, 19)
  }
  return normalized
}

function formatTimeForApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`
  }
  return trimmed.slice(0, 8)
}

function parseLocalDeadline(scheduledAtVal: string, timeWindowEndVal: string): Date | null {
  const sched = formatScheduledAtForApi(scheduledAtVal)
  const endTime = formatTimeForApi(timeWindowEndVal)

  if (sched && endTime) {
    const [y, m, d] = sched.slice(0, 10).split('-').map(Number)
    const [hh, mm, ss] = endTime.split(':').map(Number)
    return new Date(y, m - 1, d, hh, mm, ss || 0)
  }
  if (sched) {
    const [datePart, timePart] = sched.split('T')
    const [y, m, d] = datePart.split('-').map(Number)
    const [hh, mm, ss] = timePart.split(':').map(Number)
    return new Date(y, m - 1, d, hh, mm, ss || 0)
  }
  if (endTime) {
    const now = new Date()
    const [hh, mm, ss] = endTime.split(':').map(Number)
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, ss || 0)
  }
  return null
}

export function ShipmentFormModal({
  open,
  initialShipment,
  onClose,
  onSaved,
}: ShipmentFormModalProps) {
  const { enums } = useAuth()
  const isEditMode = Boolean(initialShipment)

  const [customers, setCustomers] = useState<CustomerResponse[]>([])
  const [customersLoading, setCustomersLoading] = useState(false)

  const [trackingNumber, setTrackingNumber] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [weight, setWeight] = useState('')
  const [volumeM3, setVolumeM3] = useState('')
  const [palletCount, setPalletCount] = useState('')
  const [requiresRefrigeration, setRequiresRefrigeration] = useState(false)
  const [isHazmat, setIsHazmat] = useState(false)
  const [isFoodGrade, setIsFoodGrade] = useState(false)
  const [isInternational, setIsInternational] = useState(false)
  const [priority, setPriority] = useState('NORMAL')
  const [type, setType] = useState('DELIVERY')
  const [useWarehouseOrigin, setUseWarehouseOrigin] = useState(true)
  const [originLatitude, setOriginLatitude] = useState('')
  const [originLongitude, setOriginLongitude] = useState('')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [timeWindowStart, setTimeWindowStart] = useState('')
  const [timeWindowEnd, setTimeWindowEnd] = useState('')
  const [customsDeclarationNumber, setCustomsDeclarationNumber] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [estimate, setEstimate] = useState<ShipmentEstimateResponse | null>(null)
  const [estimateLoading, setEstimateLoading] = useState(false)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const [showManualCoords, setShowManualCoords] = useState(false)

  // Modal açıldıqda formanı ilkin dəyərlərlə doldur
  useEffect(() => {
    if (!open) return

    setApiError(null)
    setFieldErrors({})
    setEstimateError(null)

    if (initialShipment) {
      setTrackingNumber(initialShipment.trackingNumber || '')
      setCustomerId(initialShipment.customerId ? String(initialShipment.customerId) : '')
      setOrigin(initialShipment.origin || '')
      setDestination(initialShipment.destination || '')
      setWeight(initialShipment.weight != null ? String(initialShipment.weight) : '')
      setVolumeM3(initialShipment.volumeM3 != null ? String(initialShipment.volumeM3) : '')
      setPalletCount(initialShipment.palletCount != null ? String(initialShipment.palletCount) : '')
      setRequiresRefrigeration(Boolean(initialShipment.requiresRefrigeration))
      setIsHazmat(Boolean(initialShipment.isHazmat))
      setIsFoodGrade(Boolean(initialShipment.isFoodGrade))
      setIsInternational(Boolean(initialShipment.isInternational))
      setPriority(initialShipment.priority || 'NORMAL')
      setType(initialShipment.type || 'DELIVERY')
      const hasCustomOriginCoords =
        initialShipment.originLatitude != null && initialShipment.originLongitude != null
      setUseWarehouseOrigin(!hasCustomOriginCoords)
      setOriginLatitude(
        initialShipment.originLatitude != null ? String(initialShipment.originLatitude) : '',
      )
      setOriginLongitude(
        initialShipment.originLongitude != null ? String(initialShipment.originLongitude) : '',
      )
      setLatitude(initialShipment.latitude != null ? String(initialShipment.latitude) : '')
      setLongitude(initialShipment.longitude != null ? String(initialShipment.longitude) : '')
      setScheduledAt(toDatetimeLocalInput(initialShipment.scheduledAt))
      setTimeWindowStart(toTimeInput(initialShipment.timeWindowStart))
      setTimeWindowEnd(toTimeInput(initialShipment.timeWindowEnd))
      setCustomsDeclarationNumber(initialShipment.customsDeclarationNumber || '')
    } else {
      setTrackingNumber('')
      setCustomerId('')
      setOrigin('')
      setDestination('')
      setWeight('')
      setVolumeM3('')
      setPalletCount('')
      setRequiresRefrigeration(false)
      setIsHazmat(false)
      setIsFoodGrade(false)
      setIsInternational(false)
      setPriority('NORMAL')
      setType('DELIVERY')
      setUseWarehouseOrigin(true)
      setOriginLatitude('')
      setOriginLongitude('')
      setLatitude('')
      setLongitude('')
      setScheduledAt('')
      setTimeWindowStart('')
      setTimeWindowEnd('')
      setCustomsDeclarationNumber('')
    }
  }, [open, initialShipment])

  // Yeni yük yaradarkən müştəri siyahısını çək
  useEffect(() => {
    if (!open || isEditMode) return
    let cancelled = false
    setCustomersLoading(true)

    getCustomersApi(undefined, 0, 50)
      .then((page) => {
        if (!cancelled) {
          setCustomers(page.content)
        }
      })
      .catch(() => {
        if (!cancelled) setCustomers([])
      })
      .finally(() => {
        if (!cancelled) setCustomersLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, isEditMode])

  // Canlı Qiymət Təxmini (400ms debounce)
  useEffect(() => {
    if (!open) return

    const hasLat = latitude.trim() !== ''
    const hasLng = longitude.trim() !== ''

    if (hasLat !== hasLng) {
      setEstimateError('Məsafə hesablanması üçün həm enlik (lat), həm də uzunluq (lng) daxil edin.')
      return
    }

    let parsedLat: number | null = null
    let parsedLng: number | null = null

    if (hasLat && hasLng) {
      parsedLat = Number(latitude)
      parsedLng = Number(longitude)
      if (
        Number.isNaN(parsedLat) ||
        Number.isNaN(parsedLng) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        setEstimateError('Koordinatlar düzgün aralıqda olmalıdır (Lat: -90..90, Lng: -180..180).')
        return
      }
    }

    let parsedOriginLat: number | null = null
    let parsedOriginLng: number | null = null

    if (!useWarehouseOrigin) {
      const hasOriginLat = originLatitude.trim() !== ''
      const hasOriginLng = originLongitude.trim() !== ''
      if (hasOriginLat !== hasOriginLng) {
        setEstimateError('Çıxış nöqtəsi üçün həm enlik, həm də uzunluq daxil edin.')
        return
      }
      if (hasOriginLat && hasOriginLng) {
        parsedOriginLat = Number(originLatitude)
        parsedOriginLng = Number(originLongitude)
        if (
          Number.isNaN(parsedOriginLat) ||
          Number.isNaN(parsedOriginLng) ||
          parsedOriginLat < -90 ||
          parsedOriginLat > 90 ||
          parsedOriginLng < -180 ||
          parsedOriginLng > 180
        ) {
          setEstimateError(
            'Çıxış koordinatları düzgün aralıqda olmalıdır (Lat: -90..90, Lng: -180..180).',
          )
          return
        }
      }
    }

    let cancelled = false
    setEstimateError(null)

    const timer = window.setTimeout(async () => {
      setEstimateLoading(true)
      try {
        const res = await estimateShipmentApi({
          originLatitude: parsedOriginLat,
          originLongitude: parsedOriginLng,
          latitude: parsedLat,
          longitude: parsedLng,
          isInternational,
          priority,
        })
        if (!cancelled) {
          setEstimate(res)
          setEstimateError(null)
        }
      } catch (err) {
        if (!cancelled) {
          const parsed = parseApiError(err)
          setEstimateError(parsed.message)
        }
      } finally {
        if (!cancelled) {
          setEstimateLoading(false)
        }
      }
    }, 400)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    open,
    useWarehouseOrigin,
    originLatitude,
    originLongitude,
    latitude,
    longitude,
    isInternational,
    priority,
  ])

  if (!open) return null

  const clearError = (name: string) => {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setApiError(null)

    const errors: Record<string, string> = {}
    if (!isEditMode && !customerId) {
      errors.customerId = 'Müştəri seçilməlidir!'
    }
    if (!origin.trim()) {
      errors.origin = 'Göndərmə nöqtəsi boş ola bilməz!'
    }
    if (!destination.trim()) {
      errors.destination = 'Təyinat nöqtəsi boş ola bilməz!'
    }
    const parsedWeight = Number(weight)
    if (!weight.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0) {
      errors.weight = 'Çəki sıfırdan böyük olmalıdır!'
    }

    let parsedVolume: number | null = null
    if (volumeM3.trim() !== '') {
      parsedVolume = Number(volumeM3)
      if (Number.isNaN(parsedVolume) || parsedVolume < 0) {
        errors.volumeM3 = 'Həcm (m³) mənfi ola bilməz!'
      }
    }

    let parsedPallets: number | null = null
    if (palletCount.trim() !== '') {
      parsedPallets = Number(palletCount)
      if (Number.isNaN(parsedPallets) || !Number.isInteger(parsedPallets) || parsedPallets < 0) {
        errors.palletCount = 'Palet sayı mənfi olmayan tam ədəd olmalıdır!'
      }
    }

    const hasLat = latitude.trim() !== ''
    const hasLng = longitude.trim() !== ''
    if (hasLat !== hasLng) {
      errors.latitude = 'Koordinatların hər ikisini doldurun və ya boş buraxın.'
    }

    const hasOriginLat = !useWarehouseOrigin && originLatitude.trim() !== ''
    const hasOriginLng = !useWarehouseOrigin && originLongitude.trim() !== ''
    if (!useWarehouseOrigin) {
      if (!hasOriginLat || !hasOriginLng) {
        errors.originLatitude =
          'Xüsusi çıxış nöqtəsi üçün xəritədən və ya axtarışdan koordinat seçin.'
      } else {
        const parsedOLat = Number(originLatitude)
        const parsedOLng = Number(originLongitude)
        if (
          Number.isNaN(parsedOLat) ||
          Number.isNaN(parsedOLng) ||
          parsedOLat < -90 ||
          parsedOLat > 90 ||
          parsedOLng < -180 ||
          parsedOLng > 180
        ) {
          errors.originLatitude =
            'Çıxış koordinatları düzgün aralıqda olmalıdır (Lat: -90..90, Lng: -180..180).'
        }
      }
    }

    if (timeWindowStart && timeWindowEnd && timeWindowStart > timeWindowEnd) {
      errors.timeWindowEnd = 'Bitiş saatı başlanğıc saatından əvvəl ola bilməz!'
    }

    if (!isEditMode) {
      const effectiveDeadline = parseLocalDeadline(scheduledAt, timeWindowEnd)
      if (effectiveDeadline && effectiveDeadline.getTime() < Date.now()) {
        const msg = 'Son çatdırılma tarixi və saatı keçmişdə ola bilməz! Gələcək bir vaxt seçin.'
        if (scheduledAt.trim()) {
          errors.scheduledAt = msg
        } else {
          errors.timeWindowEnd = msg
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    const parsedOriginLat = hasOriginLat ? Number(originLatitude) : null
    const parsedOriginLng = hasOriginLng ? Number(originLongitude) : null
    const parsedLat = hasLat ? Number(latitude) : null
    const parsedLng = hasLng ? Number(longitude) : null

    try {
      let saved: ShipmentResponse
      if (isEditMode && initialShipment) {
        saved = await updateShipmentApi(initialShipment.id, {
          isInternational,
          origin: origin.trim(),
          destination: destination.trim(),
          weight: parsedWeight,
          originLatitude: parsedOriginLat,
          originLongitude: parsedOriginLng,
          latitude: parsedLat,
          longitude: parsedLng,
          scheduledAt: formatScheduledAtForApi(scheduledAt),
          timeWindowStart: formatTimeForApi(timeWindowStart),
          timeWindowEnd: formatTimeForApi(timeWindowEnd),
          priority,
          type,
          customsDeclarationNumber: customsDeclarationNumber.trim() || null,
          volumeM3: parsedVolume,
          palletCount: parsedPallets,
          requiresRefrigeration,
          isHazmat,
          isFoodGrade,
        })
      } else {
        saved = await createShipmentApi({
          trackingNumber: trackingNumber.trim() || undefined,
          customerId: Number(customerId),
          isInternational,
          origin: origin.trim(),
          destination: destination.trim(),
          weight: parsedWeight,
          originLatitude: parsedOriginLat,
          originLongitude: parsedOriginLng,
          latitude: parsedLat,
          longitude: parsedLng,
          scheduledAt: formatScheduledAtForApi(scheduledAt),
          timeWindowStart: formatTimeForApi(timeWindowStart),
          timeWindowEnd: formatTimeForApi(timeWindowEnd),
          priority,
          type,
          customsDeclarationNumber: customsDeclarationNumber.trim() || null,
          volumeM3: parsedVolume,
          palletCount: parsedPallets,
          requiresRefrigeration,
          isHazmat,
          isFoodGrade,
        })
      }

      onSaved(saved)
    } catch (err) {
      const parsed = parseApiError(err)
      setApiError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const priorityOptions = enums?.priorities ?? [
    { code: 'LOW', displayName: 'Aşağı', multiplier: 1 },
    { code: 'NORMAL', displayName: 'Normal', multiplier: 1 },
    { code: 'HIGH', displayName: 'Yüksək', multiplier: 1.2 },
    { code: 'URGENT', displayName: 'Təcili', multiplier: 1.5 },
  ]

  const typeOptions = enums?.shipmentTypes ?? [
    { code: 'DELIVERY', displayName: 'Çatdırılma' },
    { code: 'PICKUP', displayName: 'Təhvil alma' },
    { code: 'TASK', displayName: 'Tapşırıq' },
  ]

  const inputCls = (field: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      fieldErrors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
        {/* Başlıq */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEditMode
                  ? `Yükü Redaktə Et — ${initialShipment?.trackingNumber}`
                  : 'Yeni Yük Qeydiyyatı'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEditMode
                  ? 'Yük məlumatları yeniləndikdə daşıma qiyməti avtomatik yenidən hesablanacaq.'
                  : 'Məlumatları daxil edin, sağ paneldə canlı qiymət təxminini izləyin.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            aria-label="Bağla"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Məzmun */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden" noValidate>
          <div className="grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-12">
            {/* Sol tərəf: Form */}
            <div className="space-y-4 lg:col-span-8">
              <ErrorAlert error={apiError} />

              {/* Daxili vs Beynəlxalq seçimi */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Daşıma növü
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsInternational(false)}
                    className={`flex items-center justify-center gap-2 rounded border px-3 py-2.5 text-sm font-semibold transition ${
                      !isInternational
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/45 text-blue-700 dark:text-blue-400 ring-1 ring-blue-500'
                        : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Home className="h-4 w-4" />
                    Daxili Daşıma
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternational(true)}
                    className={`flex items-center justify-center gap-2 rounded border px-3 py-2.5 text-sm font-semibold transition ${
                      isInternational
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/45 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500'
                        : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Globe2 className="h-4 w-4" />
                    Beynəlxalq Daşıma
                  </button>
                </div>
              </div>

              {/* Müştəri və İzləmə nömrəsi */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Müştəri {!isEditMode && <span className="text-rose-500">*</span>}
                  </label>
                  {isEditMode ? (
                    <input
                      type="text"
                      disabled
                      value={
                        initialShipment?.customerCompanyName
                          ? `${initialShipment.customerCompanyName} (${initialShipment.customerFullName ?? ''})`
                          : `Müştəri #${initialShipment?.customerId ?? '—'}`
                      }
                      className="w-full cursor-not-allowed rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2 text-sm text-slate-500 dark:text-slate-400"
                    />
                  ) : (
                    <>
                      <select
                        value={customerId}
                        onChange={(e) => {
                          setCustomerId(e.target.value)
                          clearError('customerId')
                        }}
                        disabled={customersLoading}
                        className={inputCls('customerId')}
                      >
                        <option value="">
                          {customersLoading ? 'Müştərilər yüklənir...' : 'Müştəri seçin...'}
                        </option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.companyName} — {c.fullName}
                          </option>
                        ))}
                      </select>
                      {!customersLoading && customers.length === 0 && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                          Hələ müştəri yaradılmayıb. Yük yaratmaq üçün əvvəlcə müştəri əlavə olunmalıdır.
                        </p>
                      )}
                      {fieldErrors.customerId && (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {fieldErrors.customerId}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    İzləmə nömrəsi{' '}
                    {!isEditMode && (
                      <span className="font-normal text-slate-400">(boş qalsa avtomatik yaranır)</span>
                    )}
                  </label>
                  <input
                    type="text"
                    disabled={isEditMode}
                    placeholder="Məs: TRK-2026-001"
                    value={trackingNumber}
                    onChange={(e) => {
                      setTrackingNumber(e.target.value)
                      clearError('trackingNumber')
                    }}
                    className={
                      isEditMode
                        ? 'w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500'
                        : inputCls('trackingNumber')
                    }
                  />
                  {fieldErrors.trackingNumber && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.trackingNumber}
                    </p>
                  )}
                </div>
              </div>

              {/* Çıxış və Təyinat */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Çıxış ünvanı (Origin) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Bakı, Nərimanov anbarı"
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value)
                      clearError('origin')
                    }}
                    className={inputCls('origin')}
                  />
                  {fieldErrors.origin && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.origin}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Təyinat ünvanı (Destination) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Gəncə mərkəz / Tbilisi"
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value)
                      clearError('destination')
                    }}
                    className={inputCls('destination')}
                  />
                  {fieldErrors.destination && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.destination}
                    </p>
                  )}
                </div>
              </div>

              {/* Çəki, Prioritet, Növ */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Çəki (kq) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder="25.5"
                    value={weight}
                    onChange={(e) => {
                      setWeight(e.target.value)
                      clearError('weight')
                    }}
                    className={inputCls('weight')}
                  />
                  {fieldErrors.weight && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.weight}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Prioritet
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className={inputCls('priority')}
                  >
                    {priorityOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.displayName} (×{opt.multiplier})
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
                    className={inputCls('type')}
                  >
                    {typeOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* SAP TM: Çoxölçülü Həcm, Palet və Xüsusi Yük Tələbləri */}
              <div className="space-y-3 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/60 dark:bg-[#0F172A] p-3.5">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Həcm (m³) <span className="font-normal text-slate-400">(opsional)</span>
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="12.5"
                      value={volumeM3}
                      onChange={(e) => {
                        setVolumeM3(e.target.value)
                        clearError('volumeM3')
                      }}
                      className={inputCls('volumeM3')}
                    />
                    {fieldErrors.volumeM3 && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.volumeM3}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Palet sayı (Avropalet){' '}
                      <span className="font-normal text-slate-400">(opsional)</span>
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      placeholder="6"
                      value={palletCount}
                      onChange={(e) => {
                        setPalletCount(e.target.value)
                        clearError('palletCount')
                      }}
                      className={inputCls('palletCount')}
                    />
                    {fieldErrors.palletCount && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.palletCount}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-cyan-300 hover:bg-cyan-50/50">
                    <input
                      type="checkbox"
                      checked={requiresRefrigeration}
                      onChange={(e) => setRequiresRefrigeration(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-cyan-600"
                    />
                    <Snowflake className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
                    <span>Soyuducu (Reefer)</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-orange-300 hover:bg-orange-50/50">
                    <input
                      type="checkbox"
                      checked={isHazmat}
                      onChange={(e) => setIsHazmat(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-orange-600"
                    />
                    <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                    <span>Təhlükəli yük (ADR)</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-emerald-300 hover:bg-emerald-50/50">
                    <input
                      type="checkbox"
                      checked={isFoodGrade}
                      onChange={(e) => setIsFoodGrade(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400"
                    />
                    <Leaf className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Qida məhsulu</span>
                  </label>
                </div>
              </div>

              {/* Çıxış nöqtəsi rejimi: Mərkəzi Anbar vs Xüsusi Yükləmə Nöqtəsi (Point-to-Point) */}
              <div
                className={`space-y-2.5 rounded border p-3 ${
                  fieldErrors.originLatitude
                    ? 'border-rose-400 bg-rose-50/50 dark:border-rose-700 dark:bg-rose-950/30'
                    : 'border-slate-200 bg-slate-50/70 dark:border-[#1F2937] dark:bg-[#0F172A]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 select-none dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={useWarehouseOrigin}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setUseWarehouseOrigin(checked)
                        if (checked) {
                          setOriginLatitude('')
                          setOriginLongitude('')
                          clearError('originLatitude')
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700"
                    />
                    <span>Çıxış nöqtəsi: Mərkəzi Anbar</span>
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {useWarehouseOrigin
                      ? 'Məsafə və marşrut şirkət anbarından hesablanır'
                      : 'Xəritədən fərqli yükləmə şəhəri (məs: Roma) seçin'}
                  </span>
                </div>

                {!useWarehouseOrigin && (
                  <LocationPickerMap
                    latitude={
                      originLatitude.trim() !== '' && !Number.isNaN(Number(originLatitude))
                        ? Number(originLatitude)
                        : null
                    }
                    longitude={
                      originLongitude.trim() !== '' && !Number.isNaN(Number(originLongitude))
                        ? Number(originLongitude)
                        : null
                    }
                    pinColor="emerald"
                    heightClass="h-52"
                    showWarehouseReference={false}
                    title="Xəritədən Yükləmə (Çıxış) nöqtəsini seçin"
                    searchPlaceholder="Çıxış şəhərini axtar (məs: Roma, Vyana, Budapeşt) — Enter basın"
                    onChange={(lat, lng) => {
                      setOriginLatitude(String(lat))
                      setOriginLongitude(String(lng))
                      clearError('originLatitude')
                    }}
                    onClear={() => {
                      setOriginLatitude('')
                      setOriginLongitude('')
                      clearError('originLatitude')
                    }}
                    onPlaceSelected={(placeName) => {
                      const shortName = placeName.split(',').slice(0, 2).join(',').trim()
                      if (shortName) {
                        setOrigin(shortName)
                        clearError('origin')
                      }
                    }}
                  />
                )}
                {fieldErrors.originLatitude && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.originLatitude}
                  </p>
                )}
              </div>

              {/* Xəritə ilə Konum Seçimi (Təyinat) + Opsional Əllə Koordinatlar */}
              <div className="space-y-2.5">
                <LocationPickerMap
                  title="Xəritədən Boşaltma (Təyinat) nöqtəsini seçin"
                  showWarehouseReference={useWarehouseOrigin}
                  latitude={
                    latitude.trim() !== '' && !Number.isNaN(Number(latitude))
                      ? Number(latitude)
                      : null
                  }
                  longitude={
                    longitude.trim() !== '' && !Number.isNaN(Number(longitude))
                      ? Number(longitude)
                      : null
                  }
                  onChange={(lat, lng) => {
                    setLatitude(String(lat))
                    setLongitude(String(lng))
                    clearError('latitude')
                    clearError('longitude')
                  }}
                  onClear={() => {
                    setLatitude('')
                    setLongitude('')
                    clearError('latitude')
                    clearError('longitude')
                  }}
                  onPlaceSelected={(placeName) => {
                    if (!destination.trim()) {
                      const shortName = placeName.split(',').slice(0, 2).join(',').trim()
                      if (shortName) {
                        setDestination(shortName)
                        clearError('destination')
                      }
                    }
                  }}
                />

                <button
                  type="button"
                  onClick={() => setShowManualCoords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 transition hover:text-slate-800"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Koordinatları əllə daxil et / düzəlt (opsional)
                  {showManualCoords ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {(showManualCoords || fieldErrors.latitude || fieldErrors.longitude) && (
                  <div className="grid gap-4 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] p-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        Enlik (Latitude)
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="40.5897"
                        value={latitude}
                        onChange={(e) => {
                          setLatitude(e.target.value)
                          clearError('latitude')
                        }}
                        className={inputCls('latitude')}
                      />
                      {fieldErrors.latitude && (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {fieldErrors.latitude}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        Uzunluq (Longitude)
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="49.6686"
                        value={longitude}
                        onChange={(e) => {
                          setLongitude(e.target.value)
                          clearError('longitude')
                        }}
                        className={inputCls('longitude')}
                      />
                      {fieldErrors.longitude && (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {fieldErrors.longitude}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Son çatdırılma tarixi və vaxt pəncərəsi */}
              <div className="space-y-1.5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Son çatdırılma tarixi və saatı
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => {
                        setScheduledAt(e.target.value)
                        clearError('scheduledAt')
                        clearError('timeWindowEnd')
                      }}
                      className={inputCls('scheduledAt')}
                    />
                    {fieldErrors.scheduledAt && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.scheduledAt}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Vaxt aralığı (Başlanğıc)
                    </label>
                    <input
                      type="time"
                      value={timeWindowStart}
                      onChange={(e) => {
                        setTimeWindowStart(e.target.value)
                        clearError('timeWindowStart')
                        clearError('timeWindowEnd')
                      }}
                      className={inputCls('timeWindowStart')}
                    />
                    {fieldErrors.timeWindowStart && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.timeWindowStart}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Vaxt aralığı (Son)
                    </label>
                    <input
                      type="time"
                      value={timeWindowEnd}
                      onChange={(e) => {
                        setTimeWindowEnd(e.target.value)
                        clearError('timeWindowEnd')
                        clearError('scheduledAt')
                      }}
                      className={inputCls('timeWindowEnd')}
                    />
                    {fieldErrors.timeWindowEnd && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.timeWindowEnd}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Boş qalarsa gecikmə hesablanmır. Təyin edildikdə gələcək tarix/saat olmalıdır.
                </p>
              </div>

              {/* Gömrük bəyannaməsi (beynəlxalq olduqda) */}
              {isInternational && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    CMR / Gömrük bəyannamə nömrəsi{' '}
                    <span className="font-normal text-slate-400">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="CMR-2026-00451"
                    value={customsDeclarationNumber}
                    onChange={(e) => setCustomsDeclarationNumber(e.target.value)}
                    className={inputCls('customsDeclarationNumber')}
                  />
                </div>
              )}
            </div>

            {/* Sağ tərəf: Canlı Qiymət Təxmini Kartı */}
            <div className="lg:col-span-4">
              <div className="sticky top-0 rounded-md border border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                      <Calculator className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Canlı Qiymət Təxmini</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Şirkətin cari tarifləri ilə</p>
                    </div>
                  </div>
                  {estimateLoading && <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />}
                </div>

                {estimateError ? (
                  <div className="mt-4 rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 p-3 text-xs text-amber-800 dark:text-amber-300">
                    {estimateError}
                  </div>
                ) : estimate ? (
                  <div className="mt-4 space-y-3">
                    <div className="rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>
                          {!useWarehouseOrigin && originLatitude.trim() && originLongitude.trim()
                            ? 'Çıxış (Yükləmə)'
                            : 'Çıxış anbarı'}
                        </span>
                        <span className="max-w-[160px] truncate font-semibold text-slate-800 dark:text-slate-200">
                          {!useWarehouseOrigin && originLatitude.trim() && originLongitude.trim()
                            ? origin.trim() || 'Xüsusi çıxış'
                            : estimate.warehouseName}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>Hesablanmış məsafə</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {estimate.distanceKm.toFixed(2)} km
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>Tarif (1 km)</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                          {formatMoney(estimate.appliedTariffPerKm, estimate.currency)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-3.5 text-xs">
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>Daşıma haqqı</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(estimate.freightCost, estimate.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>Yanacaq əlavəsi</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(estimate.fuelSurcharge, estimate.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>Beynəlxalq sabit rüsum</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(estimate.internationalFee, estimate.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                        <span>Yekun qiymət</span>
                        <span className="text-blue-700 dark:text-blue-400 tabular-nums">
                          {formatMoney(estimate.totalCost, estimate.currency)}
                        </span>
                      </div>
                    </div>

                    <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                      Koordinat, daşıma növü və ya prioritet dəyişdikdə avtomatik yenilənir.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 rounded border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    Qiymət hesablanır...
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Alt düymələr */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Ləğv et
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Yadda saxlanır...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {isEditMode ? 'Dəyişiklikləri yadda saxla' : 'Yükü yarat'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
