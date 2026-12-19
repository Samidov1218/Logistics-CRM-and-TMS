import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  Edit3,
  ExternalLink,
  FileDown,
  FileText,
  Flame,
  Globe2,
  History,
  Home,
  ImageOff,
  Layers,
  Leaf,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Navigation,
  Package,
  Play,
  Radar,
  RefreshCw,
  Save,
  Snowflake,
  Sparkles,
  Square,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Upload,
  UserMinus,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  completeDeliveryApi,
  downloadShipmentInvoiceApi,
  failDeliveryApi,
  getDeliveryPhotoBlobApi,
  getShipmentByIdApi,
  getShipmentEtaPredictionApi,
  getShipmentHistoryApi,
  startRouteApi,
  startWaitingApi,
  stopWaitingApi,
  unassignDriverApi,
  updateShipmentFinancialsApi,
  updateShipmentStatusApi,
  uploadDeliveryPhotoApi,
} from '../api/shipmentsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { ShipmentFormModal } from '../components/ShipmentFormModal'
import { SmartDispatchModal } from '../components/SmartDispatchModal'
import { useAuth } from '../context/AuthContext'
import type {
  DelayRiskLevel,
  EtaPrediction,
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

const ALLOWED_POD_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_POD_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
const ACTIVE_ETA_STATUSES = new Set([
  'SCHEDULED',
  'ON_ROUTE',
  'TRANSIT',
  'AT_BORDER',
  'CUSTOMS_CLEARANCE',
  'SERVICING',
])
const TERMINAL_WAITING_STATUSES = new Set([
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
  'FAILED',
  'REJECTED',
])

const ETA_RISK_STYLES: Record<DelayRiskLevel, { badge: string; card: string }> = {
  WILL_BE_LATE: {
    badge: 'bg-rose-600 text-white',
    card: 'border-rose-300 dark:border-rose-800/70 bg-rose-50/40 dark:bg-rose-950/35',
  },
  AT_RISK: {
    badge: 'bg-amber-500 text-white',
    card: 'border-amber-300 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/35',
  },
  ON_TRACK: {
    badge: 'bg-emerald-600 text-white',
    card: 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/30 dark:bg-emerald-950/30',
  },
  NO_DEADLINE: {
    badge: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
    card: 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]',
  },
}

function isExternalHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false
  return /^https?:\/\//i.test(url.trim())
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const shipmentId = Number(id)
  const { role, getStatusLabel } = useAuth()
  const isAdminOrDispatcher = role === 'ADMIN' || role === 'DISPATCHER'

  const [shipment, setShipment] = useState<ShipmentResponse | null>(null)
  const [history, setHistory] = useState<ShipmentHistoryItem[]>([])
  const [etaPrediction, setEtaPrediction] = useState<EtaPrediction | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [editModalOpen, setEditModalOpen] = useState(false)

  // Çatdırılma tamamlama (POD) modalı
  const [podModalOpen, setPodModalOpen] = useState(false)
  const [receiverName, setReceiverName] = useState('')
  const [deliveryNote, setDeliveryNote] = useState('')
  const [podPhotoTab, setPodPhotoTab] = useState<'upload' | 'url'>('upload')
  const [deliveryPhotoUrl, setDeliveryPhotoUrl] = useState('')
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null)
  const [selectedPhotoPreviewUrl, setSelectedPhotoPreviewUrl] = useState<string | null>(null)
  const [photoFileError, setPhotoFileError] = useState<string | null>(null)
  const [podModalError, setPodModalError] = useState<ParsedApiError | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // POD şəkil göstərmə (Axios blob və ya xarici link) + Lightbox
  const [podBlobUrl, setPodBlobUrl] = useState<string | null>(null)
  const [podPhotoLoading, setPodPhotoLoading] = useState(false)
  const [podPhotoLoadError, setPodPhotoLoadError] = useState<string | null>(null)
  const [externalPhotoError, setExternalPhotoError] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  // Uğursuz çatdırılma səbəb modalı
  const [failModalOpen, setFailModalOpen] = useState(false)
  const [failReason, setFailReason] = useState('')
  const [failReasonError, setFailReasonError] = useState('')

  // SAP TM: Daxili xərclər & Xalis mənfəət formu
  const [carrierCostInput, setCarrierCostInput] = useState('0')
  const [actualFuelCostInput, setActualFuelCostInput] = useState('0')
  const [tollCostInput, setTollCostInput] = useState('0')
  const [financialsSaving, setFinancialsSaving] = useState(false)
  const [financialsError, setFinancialsError] = useState<ParsedApiError | null>(null)
  const [financialsFieldErrors, setFinancialsFieldErrors] = useState<Record<string, string>>({})

  // SAP TM: Canlı boşdayanma (Demurrage) taymeri üçün cari vaxt
  const [nowMs, setNowMs] = useState(() => Date.now())

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 3500)
  }

  const loadData = useCallback(async () => {
    if (!Number.isFinite(shipmentId) || shipmentId <= 0) {
      setError({
        status: 400,
        errorTitle: 'Yanlış ID',
        message: 'Yük ID-si düzgün deyil.',
        fieldErrors: {},
        isRateLimited: false,
        retryAfterSeconds: null,
        isNetworkError: false,
      })
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const [detail, hist] = await Promise.all([
        getShipmentByIdApi(shipmentId),
        getShipmentHistoryApi(shipmentId),
      ])
      setShipment(detail)
      setHistory(hist)
      if (ACTIVE_ETA_STATUSES.has(detail.status)) {
        getShipmentEtaPredictionApi(shipmentId)
          .then((pred) => setEtaPrediction(pred))
          .catch(() => setEtaPrediction(null))
      } else {
        setEtaPrediction(null)
      }
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [shipmentId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Yük məlumatı gəldikdə daxili xərc sahələrini sinxronlaşdır
  const syncedShipmentId = shipment?.id
  const syncedCarrierCost = shipment?.carrierCost
  const syncedActualFuelCost = shipment?.actualFuelCost
  const syncedTollCost = shipment?.tollAndOtherCost
  useEffect(() => {
    if (syncedShipmentId == null) return
    setCarrierCostInput(String(syncedCarrierCost ?? 0))
    setActualFuelCostInput(String(syncedActualFuelCost ?? 0))
    setTollCostInput(String(syncedTollCost ?? 0))
    setFinancialsFieldErrors({})
    setFinancialsError(null)
  }, [syncedShipmentId, syncedCarrierCost, syncedActualFuelCost, syncedTollCost])

  // Aktiv boşdayanma taymeri varsa (və yük yekun statusda deyilsə) hər saniyə canlı sayğacı yenilə
  const isTerminalWaitingStatus = Boolean(
    shipment && TERMINAL_WAITING_STATUSES.has(shipment.status),
  )
  const isWaitingActive = Boolean(
    shipment?.waitingStartedAt && !shipment?.waitingEndedAt && !isTerminalWaitingStatus,
  )
  useEffect(() => {
    if (!isWaitingActive) return
    setNowMs(Date.now())
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [isWaitingActive])

  // Modalda seçilmiş fayl üçün lokal önizləmə URL-ni idarə et və yaddaşı təmizlə
  useEffect(() => {
    if (!selectedPhotoFile) {
      setSelectedPhotoPreviewUrl(null)
      return
    }
    const objectUrl = window.URL.createObjectURL(selectedPhotoFile)
    setSelectedPhotoPreviewUrl(objectUrl)
    return () => {
      window.URL.revokeObjectURL(objectUrl)
    }
  }, [selectedPhotoFile])

  // Yüklənmiş server POD şəklini Axios blob ilə çək və unmount/dəyişiklikdə URL.revokeObjectURL et
  useEffect(() => {
    const photoUrl = shipment?.deliveryPhotoUrl?.trim()
    setExternalPhotoError(false)
    setPodPhotoLoadError(null)

    if (!shipment || !photoUrl || isExternalHttpUrl(photoUrl)) {
      setPodBlobUrl(null)
      setPodPhotoLoading(false)
      return
    }

    let cancelled = false
    let activeObjectUrl: string | null = null
    setPodPhotoLoading(true)

    getDeliveryPhotoBlobApi(shipment.id)
      .then((blob) => {
        if (cancelled) return
        activeObjectUrl = window.URL.createObjectURL(blob)
        setPodBlobUrl(activeObjectUrl)
      })
      .catch((err) => {
        if (cancelled) return
        const parsed = parseApiError(err)
        setPodPhotoLoadError(parsed.message || 'Çatdırılma şəkli yüklənə bilmədi.')
        setPodBlobUrl(null)
      })
      .finally(() => {
        if (!cancelled) {
          setPodPhotoLoading(false)
        }
      })

    return () => {
      cancelled = true
      if (activeObjectUrl) {
        window.URL.revokeObjectURL(activeObjectUrl)
      }
    }
  }, [shipment?.id, shipment?.deliveryPhotoUrl])

  // Lightbox açıqkən Escape düyməsi ilə bağla
  useEffect(() => {
    if (!lightboxOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxOpen])

  const refreshHistoryOnly = async () => {
    try {
      const hist = await getShipmentHistoryApi(shipmentId)
      setHistory(hist)
    } catch {
      // Tarixçə yenilənməsə də əsas detal artıq yenilənib
    }
  }

  const runAction = async (
    key: string,
    fn: () => Promise<ShipmentResponse>,
    successMsg: string,
  ) => {
    setActionLoading(key)
    setError(null)
    try {
      const updated = await fn()
      setShipment(updated)
      await refreshHistoryOnly()
      showToast(successMsg)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setActionLoading(null)
    }
  }

  const resetPodModal = () => {
    setPodModalOpen(false)
    setReceiverName('')
    setDeliveryNote('')
    setDeliveryPhotoUrl('')
    setPodPhotoTab('upload')
    setSelectedPhotoFile(null)
    setPhotoFileError(null)
    setPodModalError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handlePhotoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setPhotoFileError(null)
    setPodModalError(null)
    const file = e.target.files?.[0] ?? null
    if (!file) {
      setSelectedPhotoFile(null)
      return
    }
    if (!ALLOWED_POD_MIME_TYPES.has(file.type)) {
      setSelectedPhotoFile(null)
      setPhotoFileError('Yalnız JPEG, PNG və WEBP formatında şəkillər yüklənə bilər.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_POD_FILE_SIZE_BYTES) {
      setSelectedPhotoFile(null)
      setPhotoFileError('Şəkil ölçüsü maksimum 5 MB ola bilər.')
      e.target.value = ''
      return
    }
    setSelectedPhotoFile(file)
  }

  const clearSelectedPhoto = () => {
    setSelectedPhotoFile(null)
    setPhotoFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleCompleteDelivery = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setPodModalError(null)
    setPhotoFileError(null)
    setActionLoading('complete')
    setError(null)

    try {
      let photoUploaded = false
      if (podPhotoTab === 'upload' && selectedPhotoFile) {
        await uploadDeliveryPhotoApi(shipmentId, selectedPhotoFile)
        photoUploaded = true
      }

      const updated = await completeDeliveryApi(shipmentId, {
        receiverName: receiverName.trim() || undefined,
        deliveryNote: deliveryNote.trim() || undefined,
        deliveryPhotoUrl:
          podPhotoTab === 'url' && !photoUploaded
            ? deliveryPhotoUrl.trim() || undefined
            : undefined,
      })

      setShipment(updated)
      await refreshHistoryOnly()
      resetPodModal()
      showToast(
        photoUploaded
          ? 'Çatdırılma şəkli yükləndi və çatdırılma uğurla tamamlandı!'
          : 'Çatdırılma uğurla tamamlandı!',
      )
    } catch (err) {
      setPodModalError(parseApiError(err))
    } finally {
      setActionLoading(null)
    }
  }

  const handleFailDelivery = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!failReason.trim()) {
      setFailReasonError('Uğursuz çatdırılmanın səbəbi mütləq qeyd edilməlidir.')
      return
    }
    setFailReasonError('')
    await runAction(
      'fail',
      () => failDeliveryApi(shipmentId, failReason.trim()),
      'Yük uğursuz (FAILED) olaraq qeyd edildi.',
    )
    setFailModalOpen(false)
    setFailReason('')
  }

  const handleDownloadInvoice = async () => {
    setDownloadingPdf(true)
    setError(null)
    try {
      const filename = await downloadShipmentInvoiceApi(shipmentId)
      showToast(`PDF faktura endirildi: ${filename}`)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleSaveFinancials = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!isAdminOrDispatcher) return
    setFinancialsError(null)

    const errors: Record<string, string> = {}
    const carrier = Number(carrierCostInput || 0)
    const fuel = Number(actualFuelCostInput || 0)
    const toll = Number(tollCostInput || 0)

    if (Number.isNaN(carrier) || carrier < 0) {
      errors.carrierCost = 'Daşıyıcı xərci mənfi ola bilməz!'
    }
    if (Number.isNaN(fuel) || fuel < 0) {
      errors.actualFuelCost = 'Faktiki yanacaq xərci mənfi ola bilməz!'
    }
    if (Number.isNaN(toll) || toll < 0) {
      errors.tollAndOtherCost = 'Yol/gömrük xərci mənfi ola bilməz!'
    }

    if (Object.keys(errors).length > 0) {
      setFinancialsFieldErrors(errors)
      return
    }

    setFinancialsFieldErrors({})
    setFinancialsSaving(true)
    try {
      const updated = await updateShipmentFinancialsApi(shipmentId, {
        carrierCost: carrier,
        actualFuelCost: fuel,
        tollAndOtherCost: toll,
      })
      setShipment(updated)
      await refreshHistoryOnly()
      showToast('Daxili maliyyə xərcləri və mənfəət hesablanması yeniləndi!')
    } catch (err) {
      const parsed = parseApiError(err)
      setFinancialsError(parsed)
      setFinancialsFieldErrors(parsed.fieldErrors)
    } finally {
      setFinancialsSaving(false)
    }
  }

  const backPath = role === 'DRIVER' ? '/my-shipments' : '/shipments'

  if (loading && !shipment) {
    return (
      <div className="flex min-h-[340px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Yük detalları yüklənir...</p>
      </div>
    )
  }

  if (!shipment) {
    return (
      <div className="space-y-4">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Siyahıya qayıt
        </Link>
        <ErrorAlert error={error} />
      </div>
    )
  }

  const allowedList = shipment.allowedNextStatuses ?? []
  const allowedCodes = new Set(allowedList.map((o) => o.code))

  const canAssignDriver = isAdminOrDispatcher && shipment.status === 'PENDING'
  const canUnassignDriver = isAdminOrDispatcher && shipment.status === 'SCHEDULED'
  const canEdit =
    isAdminOrDispatcher && (shipment.status === 'PENDING' || shipment.status === 'SCHEDULED')
  const canStartRoute = shipment.status === 'SCHEDULED' && allowedCodes.has('ON_ROUTE')
  const canComplete = allowedCodes.has('COMPLETED')
  const canFail = allowedCodes.has('FAILED')

  // Xüsusi düymələrlə örtülməyən ümumi status keçidləri (ADMIN / DISPATCHER)
  const genericTransitions = isAdminOrDispatcher
    ? allowedList.filter((opt) => {
        if (opt.code === 'COMPLETED' || opt.code === 'FAILED') return false
        if (opt.code === 'SCHEDULED' && shipment.status === 'PENDING') return false
        if (opt.code === 'PENDING' && shipment.status === 'SCHEDULED') return false
        if (opt.code === 'ON_ROUTE' && shipment.status === 'SCHEDULED') return false
        return true
      })
    : []

  const hasAnyAction =
    canAssignDriver ||
    canUnassignDriver ||
    canStartRoute ||
    canComplete ||
    canFail ||
    genericTransitions.length > 0

  const statusStyle =
    STATUS_BADGE_STYLES[shipment.status] ?? 'bg-slate-100 text-slate-700 ring-slate-200'
  const priorityCode = shipment.priority || 'NORMAL'
  const priorityStyle =
    PRIORITY_BADGE_STYLES[priorityCode] ?? 'bg-slate-100 text-slate-700 ring-slate-200'

  return (
    <div className="space-y-6">
      {/* Yuxarı naviqasiya və əsas düymələr */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
          >
            <ArrowLeft className="h-4 w-4" />
            Geri
          </Link>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {shipment.trackingNumber}
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusStyle}`}
              >
                {shipment.statusDisplayName || getStatusLabel(shipment.status)}
              </span>
              {shipment.driverResting && (
                <span
                  title={
                    shipment.driverRestStartedAt
                      ? `İstirahət başlanğıcı: ${formatDateTime(shipment.driverRestStartedAt)}`
                      : undefined
                  }
                  className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:ring-amber-700/80"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  AETR Fasiləsində
                </span>
              )}
              {shipment.arrivedAtDestinationAt && !isTerminalWaitingStatus && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:ring-emerald-700/80">
                  <MapPin className="h-3.5 w-3.5" />
                  Ünvanda (Boşaltma)
                </span>
              )}
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${priorityStyle}`}
              >
                {shipment.priorityDisplayName || priorityCode}
              </span>
              {shipment.isInternational ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/45 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <Globe2 className="h-3.5 w-3.5" />
                  Beynəlxalq
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800/80 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <Home className="h-3.5 w-3.5" />
                  Daxili
                </span>
              )}
              {shipment.isLate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-900/60 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Gecikir
                </span>
              )}
              {shipment.requiresRefrigeration && (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 dark:bg-cyan-950/45 px-2.5 py-0.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-200 dark:ring-cyan-800/70">
                  <Snowflake className="h-3.5 w-3.5" />
                  Reefer
                </span>
              )}
              {shipment.isHazmat && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 dark:bg-orange-950/45 px-2.5 py-0.5 text-xs font-semibold text-orange-700 dark:text-orange-300 ring-1 ring-orange-200 dark:ring-orange-800/70">
                  <Flame className="h-3.5 w-3.5" />
                  ADR
                </span>
              )}
              {shipment.isFoodGrade && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/45 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-200 dark:ring-emerald-800/70">
                  <Leaf className="h-3.5 w-3.5" />
                  Qida
                </span>
              )}
              {shipment.tripId && shipment.tripNumber && isAdminOrDispatcher && (
                <Link
                  to={`/trips/${shipment.tripId}`}
                  className="inline-flex items-center gap-1 rounded bg-violet-100 px-2.5 py-0.5 font-mono text-xs font-bold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800/70"
                >
                  <Layers className="h-3.5 w-3.5" />
                  LTL Reys: {shipment.tripNumber}
                </Link>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Yaradılıb: {formatDateTime(shipment.createdAt)} · Son yenilənmə:{' '}
              {formatDateTime(shipment.updatedAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
            >
              <Edit3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Redaktə et
            </button>
          )}

          {isAdminOrDispatcher && (
            <button
              type="button"
              onClick={() => void handleDownloadInvoice()}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
            >
              {downloadingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              )}
              PDF Qaimə / Faktura
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      <ErrorAlert error={error} />

      {/* Təyinat Məntəqəsinə Çatma — Sürətli Boşaltma Əməliyyat Banneri */}
      {shipment.arrivedAtDestinationAt && !isTerminalWaitingStatus && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-300 bg-emerald-50/90 px-4 py-3 dark:border-emerald-800/80 dark:bg-emerald-950/45">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded bg-emerald-600 text-white">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                Nəqliyyat vasitəsi təyinat məntəqəsinə çatıb — boşaltma gözlənilir
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-800/90 tabular-nums dark:text-emerald-300/85">
                Çatma vaxtı: <strong>{formatDateTime(shipment.arrivedAtDestinationAt)}</strong> ·
                Ünvan: {shipment.destination}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isAdminOrDispatcher || role === 'DRIVER') &&
              !isWaitingActive &&
              !shipment.waitingEndedAt && (
                <button
                  type="button"
                  disabled={actionLoading !== null}
                  onClick={() =>
                    void runAction(
                      'start-waiting',
                      () => startWaitingApi(shipmentId),
                      'Boşdayanma (gözləmə) taymeri başladıldı!',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                >
                  {actionLoading === 'start-waiting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Timer className="h-3.5 w-3.5" />
                  )}
                  Gözləmə Taymerini Başlat
                </button>
              )}

            {canComplete && (
              <button
                type="button"
                disabled={actionLoading !== null}
                onClick={() => {
                  setPodModalError(null)
                  setPhotoFileError(null)
                  setPodModalOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Çatdırılmanı Tamamla
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dinamik Əməliyyat Paneli */}
      {hasAnyAction && (
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
          <p className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">
            İcazəli Əməliyyatlar
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {canAssignDriver && (
              <button
                type="button"
                onClick={() => setDispatchModalOpen(true)}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-2 rounded bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                Sürücü Təyin Et (Smart Dispatch)
              </button>
            )}

            {canStartRoute && (
              <button
                type="button"
                onClick={() =>
                  void runAction(
                    'start-route',
                    () => startRouteApi(shipmentId),
                    'Yük yola çıxarıldı (ON_ROUTE)!',
                  )
                }
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
              >
                {actionLoading === 'start-route' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Yola Çıx
              </button>
            )}

            {canComplete && (
              <button
                type="button"
                onClick={() => {
                  setPodModalError(null)
                  setPhotoFileError(null)
                  setPodModalOpen(true)
                }}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-2 rounded bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Çatdırılmanı Tamamla
              </button>
            )}

            {canFail && (
              <button
                type="button"
                onClick={() => {
                  setFailReason('')
                  setFailReasonError('')
                  setFailModalOpen(true)
                }}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-2 rounded bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
              >
                <XCircle className="h-4 w-4" />
                Uğursuz Qeyd Et
              </button>
            )}

            {canUnassignDriver && (
              <button
                type="button"
                onClick={() =>
                  void runAction(
                    'unassign',
                    () => unassignDriverApi(shipmentId),
                    'Sürücü yükdən ayrıldı və status Gözləmədə (PENDING) oldu.',
                  )
                }
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-2 rounded border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 px-4 py-2.5 text-sm font-semibold text-amber-800 dark:text-amber-300 transition hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:opacity-60"
              >
                {actionLoading === 'unassign' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserMinus className="h-4 w-4" />
                )}
                Sürücünü Ayır
              </button>
            )}

            {genericTransitions.map((opt) => {
              const isDanger = opt.code === 'CANCELLED' || opt.code === 'REJECTED'
              const isBusy = actionLoading === `status-${opt.code}`
              return (
                <button
                  key={opt.code}
                  type="button"
                  disabled={actionLoading !== null}
                  onClick={() =>
                    void runAction(
                      `status-${opt.code}`,
                      () => updateShipmentStatusApi(shipmentId, opt.code),
                      `Status yeniləndi: ${opt.displayName}`,
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded border px-3.5 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${
                    isDanger
                      ? 'border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {opt.displayName}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Əsas Məlumat Gridi */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Sol 7 sütun: Marşrut, Maliyyə, POD */}
        <div className="space-y-6 lg:col-span-7">
          {/* Marşrut və Yük Məlumatları */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
            <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Yük və Marşrut Məlumatları
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Çıxış nöqtəsi (Origin)</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{shipment.origin}</p>
              </div>
              <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Təyinat nöqtəsi (Destination)</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{shipment.destination}</p>
              </div>
            </div>

            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-slate-500 dark:text-slate-400">Çəki / Həcm / Palet</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {shipment.weight} kq
                  {shipment.volumeM3 != null ? ` · ${shipment.volumeM3} m³` : ''}
                  {shipment.palletCount != null ? ` · ${shipment.palletCount} palet` : ''}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-slate-500 dark:text-slate-400">Hesablanmış məsafə</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {shipment.distanceKm != null ? `${shipment.distanceKm} km` : '—'}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-slate-500 dark:text-slate-400">Sifariş növü</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {shipment.typeDisplayName || shipment.type || '—'}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Calendar className="h-3.5 w-3.5" />
                  Son çatdırılma tarixi və saatı
                </dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatDateTime(shipment.scheduledAt)}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  Çatdırılma aralığı
                </dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {shipment.timeWindowStart || shipment.timeWindowEnd
                    ? `${formatTimeShort(shipment.timeWindowStart)} – ${formatTimeShort(shipment.timeWindowEnd)}`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3.5 w-3.5" />
                  Koordinatlar
                </dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {shipment.latitude != null && shipment.longitude != null
                    ? `${shipment.latitude}, ${shipment.longitude}`
                    : '—'}
                </dd>
              </div>
              {shipment.customsDeclarationNumber && (
                <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2 sm:col-span-2">
                  <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <FileText className="h-3.5 w-3.5" />
                    CMR / Gömrük bəyannaməsi
                  </dt>
                  <dd className="font-semibold text-indigo-700 dark:text-indigo-300">
                    {shipment.customsDeclarationNumber}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* SAP TM: Canlı ETA & Gecikmə Proqnozu Kartı (Aktiv yüklərdə) */}
          {etaPrediction && ACTIVE_ETA_STATUSES.has(shipment.status) && (() => {
            const etaStyle =
              ETA_RISK_STYLES[etaPrediction.riskLevel] ?? ETA_RISK_STYLES.NO_DEADLINE
            return (
              <div className={`rounded-md border p-6 shadow-xs ${etaStyle.card}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    <Radar className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                    Canlı ETA & Gecikmə Proqnozu (GPS + AETR)
                  </h3>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${etaStyle.badge}`}
                  >
                    {etaPrediction.riskLevelDisplayName}
                  </span>
                </div>

                <p className="rounded border border-slate-200/80 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                  {etaPrediction.explanation}
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded bg-white/90 dark:bg-[#111827]/90 p-3 ring-1 ring-slate-200/70 dark:ring-slate-700">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Təxmini Çatma (ETA)</p>
                    <p className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatDateTime(etaPrediction.predictedArrivalAt)}
                    </p>
                  </div>
                  <div className="rounded bg-white/90 dark:bg-[#111827]/90 p-3 ring-1 ring-slate-200/70 dark:ring-slate-700">
                    <p className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <Navigation className="h-3 w-3 text-blue-500" />
                      Qalan Məsafə
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {etaPrediction.remainingDistanceKm} km
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {etaPrediction.startPointSource === 'DRIVER_GPS'
                        ? 'Canlı GPS əsasında'
                        : 'Anbar əsasında'}
                    </p>
                  </div>
                  <div className="rounded bg-white/90 dark:bg-[#111827]/90 p-3 ring-1 ring-slate-200/70 dark:ring-slate-700">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Sürət / Sürüş Müddəti</p>
                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {etaPrediction.effectiveSpeedKmh} km/s
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      ~{etaPrediction.estimatedDrivingMinutes} dəq sürüş
                    </p>
                  </div>
                  <div className="rounded bg-white/90 dark:bg-[#111827]/90 p-3 ring-1 ring-slate-200/70 dark:ring-slate-700">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">AETR Fasilə Təsiri</p>
                    <p
                      className={`mt-1 text-sm font-bold tabular-nums ${
                        etaPrediction.mandatoryBreakMinutes > 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      +{etaPrediction.mandatoryBreakMinutes} dəq
                    </p>
                    {etaPrediction.requiresDailyRest ? (
                      <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                        Gündəlik AETR limiti aşılır!
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {etaPrediction.mandatoryBreakCount} məcburi fasilə
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Maliyyə Bölgüsü */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
            <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Banknote className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              Maliyyə Bölgüsü
            </h3>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Əsas daşıma haqqı (Freight)</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(shipment.freightCost, shipment.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Yanacaq əlavəsi (Fuel Surcharge)</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(shipment.fuelSurcharge, shipment.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Beynəlxalq / Gömrük sabit rüsumu</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(shipment.internationalFee, shipment.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Boşdayanma (Demurrage / Detention) haqqı</span>
                <span
                  className={`font-semibold tabular-nums ${
                    Number(shipment.detentionFee ?? 0) > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {formatMoney(shipment.detentionFee, shipment.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 dark:border-[#1F2937] pt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                <span>Yekun Məbləğ (Müştəri Gəliri)</span>
                <span className="text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatMoney(shipment.totalCost, shipment.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* SAP TM: Daxili Xərclər & Xalis Mənfəət Kartı (ADMIN, DISPATCHER) */}
          {isAdminOrDispatcher && (
            <div
              className={`rounded-md border bg-white dark:bg-[#111827] p-6 shadow-xs ${
                shipment.lossMaking ? 'border-rose-300 dark:border-rose-800/70' : 'border-slate-200 dark:border-[#1F2937]'
              }`}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  {shipment.lossMaking ? (
                    <TrendingDown className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  )}
                  SAP TM: Daxili Xərclər və Xalis Mənfəət
                </h3>
                {shipment.lossMaking && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Zərərli Daşıma
                  </span>
                )}
              </div>

              {shipment.lossMaking && (
                <div className="mb-4 flex items-start gap-2.5 rounded border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/45 p-3.5 text-xs text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <div>
                    <p className="font-bold">Diqqət: Bu daşıma zərərlə işləyir!</p>
                    <p className="mt-0.5">
                      Cəmi daxili xərc ({formatMoney(shipment.totalInternalCost, shipment.currency)})
                      müştəri gəlirini ({formatMoney(shipment.totalCost, shipment.currency)}) üstələyir.
                    </p>
                  </div>
                </div>
              )}

              {/* Gəlir / Daxili Xərc / Xalis Mənfəət / Marja xülasə qutuları */}
              <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Gəlir (Total)</p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(shipment.totalCost, shipment.currency)}
                  </p>
                </div>
                <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Daxili Xərc</p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(shipment.totalInternalCost, shipment.currency)}
                  </p>
                </div>
                <div
                  className={`rounded p-3 ${
                    shipment.lossMaking ? 'bg-rose-50 dark:bg-rose-950/45' : 'bg-emerald-50 dark:bg-emerald-950/45'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium ${
                      shipment.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    Xalis Mənfəət
                  </p>
                  <p
                    className={`mt-1 text-sm font-bold tabular-nums ${
                      shipment.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {formatMoney(shipment.netProfit, shipment.currency)}
                  </p>
                </div>
                <div
                  className={`rounded p-3 ${
                    shipment.lossMaking ? 'bg-rose-50 dark:bg-rose-950/45' : 'bg-blue-50 dark:bg-blue-950/45'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium ${
                      shipment.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-blue-700 dark:text-blue-400'
                    }`}
                  >
                    Marja (%)
                  </p>
                  <p
                    className={`mt-1 text-sm font-bold tabular-nums ${
                      shipment.lossMaking ? 'text-rose-700 dark:text-rose-400' : 'text-blue-800 dark:text-blue-300'
                    }`}
                  >
                    {Number(shipment.marginPercent ?? 0).toFixed(2)}%
                  </p>
                </div>
              </div>

              <ErrorAlert error={financialsError} />

              <form onSubmit={handleSaveFinancials} className="space-y-4" noValidate>
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Daşıyıcı / Sürücü xərci
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={carrierCostInput}
                      onChange={(e) => {
                        setCarrierCostInput(e.target.value)
                        if (financialsFieldErrors.carrierCost) {
                          setFinancialsFieldErrors((prev) => ({ ...prev, carrierCost: '' }))
                        }
                      }}
                      className={`w-full rounded border bg-white dark:bg-[#111827] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 ${
                        financialsFieldErrors.carrierCost
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                          : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-100'
                      }`}
                    />
                    {financialsFieldErrors.carrierCost && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {financialsFieldErrors.carrierCost}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Faktiki yanacaq xərci
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={actualFuelCostInput}
                      onChange={(e) => {
                        setActualFuelCostInput(e.target.value)
                        if (financialsFieldErrors.actualFuelCost) {
                          setFinancialsFieldErrors((prev) => ({ ...prev, actualFuelCost: '' }))
                        }
                      }}
                      className={`w-full rounded border bg-white dark:bg-[#111827] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 ${
                        financialsFieldErrors.actualFuelCost
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                          : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-100'
                      }`}
                    />
                    {financialsFieldErrors.actualFuelCost && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {financialsFieldErrors.actualFuelCost}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Yol / Bərə / Gömrük xərci
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={tollCostInput}
                      onChange={(e) => {
                        setTollCostInput(e.target.value)
                        if (financialsFieldErrors.tollAndOtherCost) {
                          setFinancialsFieldErrors((prev) => ({ ...prev, tollAndOtherCost: '' }))
                        }
                      }}
                      className={`w-full rounded border bg-white dark:bg-[#111827] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 ${
                        financialsFieldErrors.tollAndOtherCost
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                          : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-100'
                      }`}
                    />
                    {financialsFieldErrors.tollAndOtherCost && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {financialsFieldErrors.tollAndOtherCost}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={financialsSaving}
                    className="inline-flex items-center gap-2 rounded bg-slate-900 dark:bg-slate-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-slate-600 disabled:opacity-60"
                  >
                    {financialsSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Daxili Xərcləri Yadda Saxla
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SAP TM: Boşdayanma (Demurrage / Detention) Taymeri (yekun statuslarda gizlənir) */}
          {!isTerminalWaitingStatus && (() => {
            const freeMins = shipment.freeWaitingMinutes ?? 120
            const ratePerHour = Number(shipment.detentionRatePerHour ?? 25)
            const startedMs = shipment.waitingStartedAt
              ? new Date(shipment.waitingStartedAt).getTime()
              : null
            const liveElapsedSeconds =
              isWaitingActive && startedMs != null && !Number.isNaN(startedMs)
                ? Math.max(0, Math.floor((nowMs - startedMs) / 1000))
                : 0
            const liveElapsedMinutes = Math.floor(liveElapsedSeconds / 60)
            const liveExtraMinutes = Math.max(0, liveElapsedMinutes - freeMins)
            const liveEstimatedFee =
              liveExtraMinutes > 0 && ratePerHour > 0
                ? (liveExtraMinutes * ratePerHour) / 60
                : 0

            return (
              <div
                className={`rounded-md border p-6 shadow-xs ${
                  isWaitingActive
                    ? liveExtraMinutes > 0
                      ? 'border-rose-300 dark:border-rose-800/70 bg-rose-50/40 dark:bg-rose-950/35'
                      : 'border-amber-300 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/35'
                    : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded ${
                        isWaitingActive
                          ? liveExtraMinutes > 0
                            ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-400'
                            : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Timer className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        Boşdayanma (Demurrage / Detention) Taymeri
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Ödənişsiz limit: <strong>{freeMins} dəq</strong> · Saatlıq tarif:{' '}
                        <strong>{formatMoney(ratePerHour, shipment.currency)}</strong>/saat
                      </p>
                    </div>
                  </div>

                  <div>
                    {isWaitingActive ? (
                      <button
                        type="button"
                        disabled={actionLoading !== null}
                        onClick={() =>
                          void runAction(
                            'stop-waiting',
                            () => stopWaitingApi(shipmentId),
                            'Boşdayanma taymeri dayandırıldı və cərimə hesablandı!',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
                      >
                        {actionLoading === 'stop-waiting' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Square className="h-3.5 w-3.5" />
                        )}
                        Gözləməni Bitir
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={actionLoading !== null}
                        onClick={() =>
                          void runAction(
                            'start-waiting',
                            () => startWaitingApi(shipmentId),
                            'Boşdayanma (gözləmə) taymeri başladıldı!',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {actionLoading === 'start-waiting' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        Gözləməni Başlat
                      </button>
                    )}
                  </div>
                </div>

                {isWaitingActive ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-[#111827] p-3.5">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                        Canlı Gözləmə Müddəti
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatDurationSeconds(liveElapsedSeconds)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Başlanğıc: {formatDateTime(shipment.waitingStartedAt)}
                      </p>
                    </div>

                    <div className="rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-3.5">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                        Ödənişsiz Limit Vəziyyəti
                      </p>
                      {liveExtraMinutes > 0 ? (
                        <>
                          <p className="mt-1 text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                            +{liveExtraMinutes} dəq aşım
                          </p>
                          <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400">
                            {freeMins} dəqiqəlik pulsuz limit keçilib
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {Math.max(0, freeMins - liveElapsedMinutes)} dəq qalıb
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Ödənişsiz limit daxilindədir
                          </p>
                        </>
                      )}
                    </div>

                    <div
                      className={`rounded border p-3.5 ${
                        liveExtraMinutes > 0
                          ? 'border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/45'
                          : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                        Canlı Təxmini Cərimə
                      </p>
                      <p
                        className={`mt-1 text-xl font-bold tabular-nums ${
                          liveExtraMinutes > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {formatMoney(liveEstimatedFee, shipment.currency)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Bitirildikdə yekun məbləğə əlavə olunur
                      </p>
                    </div>
                  </div>
                ) : shipment.waitingEndedAt ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Gözləmə intervalı</p>
                      <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatDateTime(shipment.waitingStartedAt)} →{' '}
                        {formatDateTime(shipment.waitingEndedAt)}
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 dark:bg-[#0B1120] p-3">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Cəmi gözləmə</p>
                      <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {shipment.waitingMinutes ?? 0} dəqiqə
                      </p>
                    </div>
                    <div className="rounded bg-amber-50 dark:bg-amber-950/45 p-3">
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">Hesablanmış Boşdayanma Haqqı</p>
                      <p className="mt-1 text-sm font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                        {formatMoney(shipment.detentionFee, shipment.currency)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    Sürücü yükləmə/boşaltma nöqtəsində gözləməyə başladıqda taymeri işə salın.
                  </p>
                )}
              </div>
            )
          })()}

          {/* Çatdırılma Sübutu (POD) — əgər tamamlanıbsa */}
          {(shipment.deliveredAt ||
            shipment.receiverName ||
            shipment.deliveryNote ||
            shipment.deliveryPhotoUrl) && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/35 p-6 shadow-xs">
              <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                Çatdırılma Sübutu (POD)
              </h3>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Təhvil tarixi</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatDateTime(shipment.deliveredAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Təhvil alan şəxs</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100">
                    {shipment.receiverName || '—'}
                  </dd>
                </div>
                {shipment.deliveryNote && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Çatdırılma qeydi</dt>
                    <dd className="mt-0.5 text-slate-800 dark:text-slate-200">{shipment.deliveryNote}</dd>
                  </div>
                )}
                {shipment.deliveryPhotoUrl && (
                  <div className="sm:col-span-2">
                    <dt className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Camera className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Çatdırılma Şəkli / İmza Sübutu
                    </dt>
                    <dd>
                      {isExternalHttpUrl(shipment.deliveryPhotoUrl) ? (
                        externalPhotoError ? (
                          <div className="flex flex-col gap-2 rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 p-3.5 text-xs text-amber-800 dark:text-amber-300">
                            <div className="flex items-center gap-2 font-semibold">
                              <ImageOff className="h-4 w-4 shrink-0" />
                              Xarici linkdən şəkil açıla bilmədi (keçid etibarsız ola bilər və ya giriş məhduddur).
                            </div>
                            <a
                              href={shipment.deliveryPhotoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 truncate font-medium text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              {shipment.deliveryPhotoUrl}
                            </a>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => setLightboxOpen(true)}
                              className="group relative block w-full max-w-sm overflow-hidden rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-[#111827] shadow-xs transition hover:border-emerald-400"
                              title="Tam ekran böyüt"
                            >
                              <img
                                src={shipment.deliveryPhotoUrl}
                                alt={`Çatdırılma sübutu — ${shipment.trackingNumber}`}
                                onError={() => setExternalPhotoError(true)}
                                className="max-h-60 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                              />
                              <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                                <Maximize2 className="h-3 w-3" />
                                Böyüt
                              </span>
                            </button>
                            <a
                              href={shipment.deliveryPhotoUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Xarici linki yeni pəncərədə aç
                            </a>
                          </div>
                        )
                      ) : podPhotoLoading ? (
                        <div className="flex h-44 max-w-sm flex-col items-center justify-center gap-2 rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-[#111827] text-xs text-slate-500 dark:text-slate-400">
                          <Loader2 className="h-6 w-6 animate-spin text-emerald-600 dark:text-emerald-400" />
                          Çatdırılma şəkli yüklənir...
                        </div>
                      ) : podPhotoLoadError ? (
                        <div className="flex items-center gap-2 rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 p-3.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                          <ImageOff className="h-4 w-4 shrink-0" />
                          <span>{podPhotoLoadError}</span>
                        </div>
                      ) : podBlobUrl ? (
                        <button
                          type="button"
                          onClick={() => setLightboxOpen(true)}
                          className="group relative block w-full max-w-sm overflow-hidden rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-[#111827] shadow-xs transition hover:border-emerald-400"
                          title="Tam ekran böyüt"
                        >
                          <img
                            src={podBlobUrl}
                            alt={`Çatdırılma sübutu — ${shipment.trackingNumber}`}
                            className="max-h-60 w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                          />
                          <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                            <Maximize2 className="h-3 w-3" />
                            Tam ekran bax
                          </span>
                        </button>
                      ) : null}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </div>

        {/* Sağ 5 sütun: Müştəri, Sürücü və Audit Timeline */}
        <div className="space-y-6 lg:col-span-5">
          {/* Müştəri və Sürücü */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Building2 className="h-4 w-4 text-violet-600" />
                Müştəri Məlumatı
              </h3>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {shipment.customerCompanyName || '—'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Əlaqədar şəxs: {shipment.customerFullName || '—'}
              </p>
            </div>

            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Təyin Olunmuş Sürücü
                </h3>
                {canAssignDriver && (
                  <button
                    type="button"
                    onClick={() => setDispatchModalOpen(true)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800"
                  >
                    + Sürücü seç
                  </button>
                )}
              </div>

              {shipment.driver ? (
                <div className="space-y-1 text-sm">
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {shipment.driver.firstName} {shipment.driver.lastName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Avtomobil: <strong className="font-mono">{shipment.driver.vehiclePlate}</strong>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Telefon: {shipment.driver.phone}</p>
                  {shipment.driver.shiftStart && shipment.driver.shiftEnd && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Növbə: {formatTimeShort(shipment.driver.shiftStart)} –{' '}
                      {formatTimeShort(shipment.driver.shiftEnd)}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Hələ sürücü təyin edilməyib.
                </p>
              )}
            </div>
          </div>

          {/* Audit Tarixçəsi (Şaquli Timeline) */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
            <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <History className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Audit Tarixçəsi
            </h3>

            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Hələ tarixçə qeydi yoxdur.</p>
            ) : (
              <ol className="relative ml-2 space-y-5 border-l-2 border-slate-200 dark:border-[#1F2937] pl-5">
                {history.map((item) => {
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
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {item.description}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </div>
      </div>

      {/* Smart Dispatch Modalı */}
      <SmartDispatchModal
        open={dispatchModalOpen}
        shipmentId={shipment.id}
        trackingNumber={shipment.trackingNumber}
        shipmentWeight={shipment.weight}
        onClose={() => setDispatchModalOpen(false)}
        onAssigned={(updated) => {
          setShipment(updated)
          setDispatchModalOpen(false)
          showToast('Sürücü uğurla təyin edildi!')
          void refreshHistoryOnly()
        }}
      />

      {/* Redaktə Modalı */}
      <ShipmentFormModal
        open={editModalOpen}
        initialShipment={shipment}
        onClose={() => setEditModalOpen(false)}
        onSaved={(updated) => {
          setShipment(updated)
          setEditModalOpen(false)
          showToast('Yük məlumatları yeniləndi!')
          void refreshHistoryOnly()
        }}
      />

      {/* Çatdırılma Tamamlama (POD) Modalı */}
      {podModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-5 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Çatdırılmanı Tamamla (POD)
              </h3>
              <button
                type="button"
                onClick={resetPodModal}
                disabled={actionLoading === 'complete'}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCompleteDelivery} className="space-y-4 overflow-y-auto p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aşağıdakı çatdırılma sübutu sahələri opsionaldır, amma şəkil və təhvil alan şəxsi
                qeyd etməyiniz tövsiyə olunur.
              </p>

              <ErrorAlert error={podModalError} />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Təhvil alan şəxsin adı
                </label>
                <input
                  type="text"
                  placeholder="Rəşad Məmmədov"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Çatdırılma qeydi
                </label>
                <textarea
                  rows={2}
                  placeholder="Anbarın 2-ci qapısında sağlam təhvil verildi"
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              {/* Şəkil yükləmə / Birbaşa link sekmələri */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Çatdırılma Şəkli (POD Foto)
                </label>
                <div className="mb-3 grid grid-cols-2 gap-1.5 rounded bg-slate-100 dark:bg-slate-800/80 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPodPhotoTab('upload')
                      setPhotoFileError(null)
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      podPhotoTab === 'upload'
                        ? 'bg-white dark:bg-[#111827] text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Şəkil yüklə
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPodPhotoTab('url')
                      setPhotoFileError(null)
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      podPhotoTab === 'url'
                        ? 'bg-white dark:bg-[#111827] text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Və ya birbaşa şəkil linki
                  </button>
                </div>

                {podPhotoTab === 'upload' ? (
                  <div className="space-y-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />

                    {!selectedPhotoFile ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full flex-col items-center justify-center gap-1.5 rounded border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0F172A] px-4 py-6 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40"
                      >
                        <div className="flex h-10 w-10 items-center justify-center rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-400">
                          <Camera className="h-5 w-5" />
                        </div>
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Kompüterdən şəkil seçin
                        </span>
                        <span className="text-[11px] text-slate-400">
                          JPEG, PNG və ya WEBP · Maksimum 5 MB
                        </span>
                      </button>
                    ) : (
                      <div className="overflow-hidden rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/35">
                        {selectedPhotoPreviewUrl && (
                          <img
                            src={selectedPhotoPreviewUrl}
                            alt="Seçilmiş POD şəklinin önizləməsi"
                            className="max-h-48 w-full bg-slate-100 dark:bg-slate-800/80 object-contain"
                          />
                        )}
                        <div className="flex items-center justify-between gap-2 border-t border-emerald-100 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {selectedPhotoFile.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatFileSize(selectedPhotoFile.size)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                            >
                              Dəyiş
                            </button>
                            <button
                              type="button"
                              onClick={clearSelectedPhoto}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                              title="Seçilmiş şəkli sil"
                            >
                              <Trash2 className="h-3 w-3" />
                              Sil
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {photoFileError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{photoFileError}</p>
                    )}
                  </div>
                ) : (
                  <input
                    type="url"
                    placeholder="https://example.com/pod-photo.jpg"
                    value={deliveryPhotoUrl}
                    onChange={(e) => setDeliveryPhotoUrl(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetPodModal}
                  disabled={actionLoading === 'complete'}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={actionLoading === 'complete'}
                  className="inline-flex items-center gap-2 rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {actionLoading === 'complete' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {actionLoading === 'complete' ? 'Yüklənir...' : 'Tamamla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POD Şəkli Tam Ekran Lightbox Modalı */}
      {lightboxOpen &&
        shipment.deliveryPhotoUrl &&
        (isExternalHttpUrl(shipment.deliveryPhotoUrl)
          ? !externalPhotoError
          : Boolean(podBlobUrl)) && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
            onClick={() => setLightboxOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Çatdırılma şəkli tam ekran baxışı"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
              aria-label="Bağla"
            >
              <X className="h-6 w-6" />
            </button>

            <div
              className="flex max-h-[90vh] max-w-[92vw] flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={
                  isExternalHttpUrl(shipment.deliveryPhotoUrl)
                    ? shipment.deliveryPhotoUrl
                    : (podBlobUrl ?? '')
                }
                alt={`Çatdırılma sübutu — ${shipment.trackingNumber}`}
                className="max-h-[82vh] max-w-[90vw] rounded object-contain shadow-2xl"
              />
              <div className="rounded-full bg-slate-900/80 px-4 py-1.5 text-xs font-medium text-slate-200">
                {shipment.trackingNumber}
                {shipment.receiverName ? ` · Təhvil alan: ${shipment.receiverName}` : ''}
                {shipment.deliveredAt ? ` · ${formatDateTime(shipment.deliveredAt)}` : ''}
              </div>
            </div>
          </div>
        )}

      {/* Uğursuz Çatdırılma (Fail Delivery) Modalı */}
      {failModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-5 py-4">
              <h3 className="text-base font-bold text-rose-700 dark:text-rose-400">
                Çatdırılma Uğursuz Oldu
              </h3>
              <button
                type="button"
                onClick={() => setFailModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleFailDelivery} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Uğursuz olma səbəbi <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="Məs: Alıcı ünvanda tapılmadı / Telefon cavab vermədi"
                  value={failReason}
                  onChange={(e) => {
                    setFailReason(e.target.value)
                    if (failReasonError) setFailReasonError('')
                  }}
                  className={`w-full rounded border px-3.5 py-2 text-sm outline-none focus:ring-2 ${
                    failReasonError
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                      : 'border-slate-300 dark:border-slate-700 focus:border-rose-500 focus:ring-rose-100'
                  }`}
                />
                {failReasonError && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{failReasonError}</p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFailModalOpen(false)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={actionLoading === 'fail'}
                  className="inline-flex items-center gap-2 rounded bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {actionLoading === 'fail' && <Loader2 className="h-4 w-4 animate-spin" />}
                  Uğursuz qeyd et
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
