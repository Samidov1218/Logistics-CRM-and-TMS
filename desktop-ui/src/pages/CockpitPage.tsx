import {
  AlertCircle,
  CheckCircle2,
  Flame,
  Globe2,
  GripVertical,
  Layers,
  Leaf,
  Loader2,
  Package,
  Radio,
  Search,
  ShieldAlert,
  Snowflake,
  Truck,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  getDriverLiveLocationsApi,
  getDriverOptimizedRouteApi,
  getDriversApi,
} from '../api/driversApi'
import { parseApiError } from '../api/errors'
import {
  assignDriverApi,
  getDelayRisksApi,
  getShipmentsApi,
  getSuggestedDriversApi,
} from '../api/shipmentsApi'
import { endDriverRestApi, startDriverRestApi } from '../api/tachographApi'
import { CockpitDriverLane } from '../components/cockpit/CockpitDriverLane'
import { CockpitMap } from '../components/cockpit/CockpitMap'
import { CockpitTelemetryBar } from '../components/cockpit/CockpitTelemetryBar'
import { CreateLtlTripModal } from '../components/cockpit/CreateLtlTripModal'
import type { LtlCreationResult } from '../components/cockpit/CreateLtlTripModal'
import {
  ACTIVE_LOAD_STATUSES,
  MOVING_STATUSES,
  assessDriverForShipment,
} from '../components/cockpit/cockpitUtils'
import type {
  DriverDropAssessment,
  DriverLoadStats,
  DriverRiskSummary,
  PendingEquipFilter,
  TelemetryFilter,
} from '../components/cockpit/cockpitUtils'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  DriverLiveLocation,
  DriverResponse,
  EtaPrediction,
  OptimizedRouteResponse,
  ShipmentResponse,
  SuggestedDriver,
} from '../types/api'
import { PRIORITY_BADGE_STYLES } from '../utils/shipmentStyles'

const LAYOUT_STORAGE_KEY = 'tms_cockpit_layout'
const DEFAULT_LEFT_WIDTH_PX = 460
const DEFAULT_PENDING_HEIGHT_PCT = 48
const MIN_LEFT_WIDTH_PX = 320
const MAX_LEFT_WIDTH_RATIO = 0.6
const MIN_PENDING_HEIGHT_PCT = 25
const MAX_PENDING_HEIGHT_PCT = 75

interface CockpitLayoutState {
  leftWidthPx: number
  pendingHeightPct: number
}

interface ToastState {
  type: 'success' | 'error'
  title: string
  message: string
}

function loadSavedLayout(): CockpitLayoutState {
  if (typeof window === 'undefined') {
    return { leftWidthPx: DEFAULT_LEFT_WIDTH_PX, pendingHeightPct: DEFAULT_PENDING_HEIGHT_PCT }
  }
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY)
    if (!raw) {
      return { leftWidthPx: DEFAULT_LEFT_WIDTH_PX, pendingHeightPct: DEFAULT_PENDING_HEIGHT_PCT }
    }
    const parsed = JSON.parse(raw) as Partial<CockpitLayoutState>
    const leftWidthPx =
      typeof parsed.leftWidthPx === 'number' && Number.isFinite(parsed.leftWidthPx)
        ? Math.max(MIN_LEFT_WIDTH_PX, Math.min(900, Math.round(parsed.leftWidthPx)))
        : DEFAULT_LEFT_WIDTH_PX
    const pendingHeightPct =
      typeof parsed.pendingHeightPct === 'number' && Number.isFinite(parsed.pendingHeightPct)
        ? Math.max(MIN_PENDING_HEIGHT_PCT, Math.min(MAX_PENDING_HEIGHT_PCT, parsed.pendingHeightPct))
        : DEFAULT_PENDING_HEIGHT_PCT
    return { leftWidthPx, pendingHeightPct }
  } catch {
    return { leftWidthPx: DEFAULT_LEFT_WIDTH_PX, pendingHeightPct: DEFAULT_PENDING_HEIGHT_PCT }
  }
}

function computeDriverLoadStats(shipments: ShipmentResponse[]): Record<number, DriverLoadStats> {
  const loads: Record<number, DriverLoadStats> = {}
  for (const s of shipments) {
    if (!s.driver || !ACTIVE_LOAD_STATUSES.has(s.status)) continue
    const did = s.driver.id
    if (!loads[did]) {
      loads[did] = {
        activeWeight: 0,
        activeVolumeM3: 0,
        activePallets: 0,
        activeShipmentsCount: 0,
        activeShipments: [],
      }
    }
    loads[did].activeWeight += Number(s.weight ?? 0)
    loads[did].activeVolumeM3 += Number(s.volumeM3 ?? 0)
    loads[did].activePallets += Number(s.palletCount ?? 0)
    loads[did].activeShipmentsCount += 1
    loads[did].activeShipments.push(s)
  }
  return loads
}

export function CockpitPage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'

  // Əsas Kokpit məlumatları
  const [pendingShipments, setPendingShipments] = useState<ShipmentResponse[]>([])
  const [allActiveShipments, setAllActiveShipments] = useState<ShipmentResponse[]>([])
  const [drivers, setDrivers] = useState<DriverResponse[]>([])
  const [liveLocations, setLiveLocations] = useState<DriverLiveLocation[]>([])
  const [delayRisks, setDelayRisks] = useState<EtaPrediction[]>([])

  const [loading, setLoading] = useState(canAccess)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null)
  const [assigningDriverId, setAssigningDriverId] = useState<number | null>(null)
  const [togglingRestDriverId, setTogglingRestDriverId] = useState<number | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)

  // Filtrlər
  const [telemetryFilter, setTelemetryFilter] = useState<TelemetryFilter>('ALL')
  const [pendingSearch, setPendingSearch] = useState('')
  const [equipFilter, setEquipFilter] = useState<PendingEquipFilter>('ALL')
  const [driverSearch, setDriverSearch] = useState('')

  // Sürükləmə, Quick-Assign, Hədəf Pini & Smart Drop Preview
  const [draggingShipment, setDraggingShipment] = useState<ShipmentResponse | null>(null)
  const [quickAssignShipment, setQuickAssignShipment] = useState<ShipmentResponse | null>(null)
  const [hoveredPendingShipment, setHoveredPendingShipment] = useState<ShipmentResponse | null>(
    null,
  )
  const [dragOverDriverId, setDragOverDriverId] = useState<number | null>(null)
  const [hoveredDriverId, setHoveredDriverId] = useState<number | null>(null)

  // Suggested-drivers sessiya keşi (shipmentId -> SuggestedDriver[])
  const suggestedCacheRef = useRef<Map<number, SuggestedDriver[]>>(new Map())
  const [activeSuggestions, setActiveSuggestions] = useState<{
    shipmentId: number
    items: SuggestedDriver[]
  } | null>(null)
  const [loadingSuggestionsForId, setLoadingSuggestionsForId] = useState<number | null>(null)

  // Çoxlu seçimlə 1 klikdə LTL Reys yaratma
  const [selectedPendingIds, setSelectedPendingIds] = useState<Set<number>>(() => new Set())
  const [ltlModalOpen, setLtlModalOpen] = useState(false)

  // Xəritə fokus & Tam Ekran
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(null)
  const [focusedRoute, setFocusedRoute] = useState<OptimizedRouteResponse | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [fitFleetTrigger, setFitFleetTrigger] = useState(0)
  const [isMapExpanded, setIsMapExpanded] = useState(false)

  // Sürüşdürülən Panellər (Resizable Split Panes)
  const [layout, setLayout] = useState<CockpitLayoutState>(loadSavedLayout)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  )
  const [activeResizeAxis, setActiveResizeAxis] = useState<'horizontal' | 'vertical' | null>(null)
  const splitContainerRef = useRef<HTMLDivElement | null>(null)
  const leftColumnRef = useRef<HTMLDivElement | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)

  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((next: ToastState) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    setToast(next)
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null)
        toastTimerRef.current = null
      },
      next.type === 'error' ? 6500 : 4200,
    )
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
      if (resizeCleanupRef.current) {
        resizeCleanupRef.current()
        resizeCleanupRef.current = null
      }
    }
  }, [])

  // Ekran genişliyi (lg: 1024px) dəyişimini izlə ki, mobil düzülüş pozulmasın
  useEffect(() => {
    const onResize = () => {
      setIsDesktop(window.innerWidth >= 1024)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Layout ölçülərini localStorage-da yadda saxla
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout))
    } catch {
      // ignore storage quota/privacy errors
    }
  }, [layout])

  // Escape ilə aktiv sürükləmə / quick-assign önizləməsini təmizlə
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !ltlModalOpen) {
        setQuickAssignShipment(null)
        setDraggingShipment(null)
        setDragOverDriverId(null)
        setHoveredDriverId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [ltlModalOpen])

  const loadAllData = useCallback(async () => {
    const [pendingRes, allActiveRes, driversRes, liveRes, risksRes] = await Promise.all([
      getShipmentsApi({ status: 'PENDING', page: 0, size: 100, sort: 'id,desc' }),
      getShipmentsApi({ page: 0, size: 200, sort: 'id,desc' }),
      getDriversApi({ page: 0, size: 100, sort: 'firstName,asc' }),
      getDriverLiveLocationsApi(),
      getDelayRisksApi().catch(() => [] as EtaPrediction[]),
    ])

    const unassignedPending = pendingRes.content.filter((s) => !s.driver)
    const activeOnly = allActiveRes.content.filter((s) => ACTIVE_LOAD_STATUSES.has(s.status))

    setPendingShipments(unassignedPending)
    setAllActiveShipments(activeOnly)
    setDrivers(driversRes.content)
    setLiveLocations(liveRes)
    setDelayRisks(risksRes)
    setLastUpdatedAt(new Date())

    // Artıq PENDING olmayan yükləri çoxlu seçimdən təmizlə
    const pendingIdSet = new Set(unassignedPending.map((s) => s.id))
    setSelectedPendingIds((prev) => {
      if (prev.size === 0) return prev
      const next = new Set<number>()
      for (const id of prev) {
        if (pendingIdSet.has(id)) next.add(id)
      }
      return next.size === prev.size ? prev : next
    })
  }, [])

  // İlk açılışda məlumatları yüklə
  useEffect(() => {
    if (!canAccess) return
    let cancelled = false
    const init = async () => {
      try {
        await loadAllData()
      } catch (err) {
        if (!cancelled) {
          const parsed = parseApiError(err)
          showToast({
            type: 'error',
            title: parsed.errorTitle || 'Məlumat yüklənə bilmədi',
            message: parsed.message,
          })
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [canAccess, loadAllData, showToast])

  const handleManualRefresh = useCallback(async () => {
    if (!canAccess) return
    suggestedCacheRef.current.clear()
    setActiveSuggestions(null)
    setRefreshing(true)
    try {
      await loadAllData()
    } catch (err) {
      const parsed = parseApiError(err)
      showToast({
        type: 'error',
        title: parsed.errorTitle || 'Yenilənmə xətası',
        message: parsed.message,
      })
    } finally {
      setRefreshing(false)
    }
  }, [canAccess, loadAllData, showToast])

  // Canlı donanma mövqeyi polling (5 san) + gecikmə riskləri (hər 30 san), tab gizlənəndə dayanır
  useEffect(() => {
    if (!canAccess) return

    let cancelled = false
    let intervalId: number | null = null
    let tickCount = 0

    const pollLive = async () => {
      if (document.hidden || cancelled) return
      tickCount += 1
      try {
        const list = await getDriverLiveLocationsApi()
        if (!cancelled) {
          setLiveLocations(list)
          setLastUpdatedAt(new Date())
        }
        if (tickCount % 6 === 0) {
          const risks = await getDelayRisksApi().catch(() => null)
          if (!cancelled && risks) {
            setDelayRisks(risks)
          }
        }
      } catch {
        // Arxa plan polling xətası əsas ekranı pozmasın
      }
    }

    const startPolling = () => {
      if (intervalId !== null) return
      intervalId = window.setInterval(() => {
        void pollLive()
      }, 5000)
    }

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId)
        intervalId = null
      }
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        void pollLive()
        startPolling()
      }
    }

    if (!document.hidden) {
      startPolling()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      cancelled = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [canAccess])

  // Yalnız 1 dəfə (onDragStart / Quick-Select zamanı) suggested-drivers çağırışı + sessiya keşi
  const fetchSuggestionsForShipment = useCallback(async (shipmentId: number) => {
    const cached = suggestedCacheRef.current.get(shipmentId)
    if (cached) {
      setActiveSuggestions({ shipmentId, items: cached })
      setLoadingSuggestionsForId(null)
      return
    }
    setLoadingSuggestionsForId(shipmentId)
    try {
      const list = await getSuggestedDriversApi(shipmentId)
      suggestedCacheRef.current.set(shipmentId, list)
      setActiveSuggestions({ shipmentId, items: list })
    } catch {
      // Xəta olduqda lokal fallback qiymətləndirməsi işləyir
    } finally {
      setLoadingSuggestionsForId((curr) => (curr === shipmentId ? null : curr))
    }
  }, [])

  // Seçilmiş sürücünün aktiv marşrutunu yüklə
  const loadFocusedDriverRoute = useCallback(async (driverId: number) => {
    setRouteLoading(true)
    try {
      const data = await getDriverOptimizedRouteApi(driverId)
      setFocusedRoute(data)
    } catch {
      setFocusedRoute(null)
    } finally {
      setRouteLoading(false)
    }
  }, [])

  const handleSelectDriver = useCallback(
    (driverId: number) => {
      setSelectedDriverId(driverId)
      void loadFocusedDriverRoute(driverId)
    },
    [loadFocusedDriverRoute],
  )

  const handleResetFleetView = useCallback(() => {
    setSelectedDriverId(null)
    setFocusedRoute(null)
    setFitFleetTrigger((n) => n + 1)
  }, [])

  // Yükü sürücüyə təyin et (Drag & Drop və ya Quick-Click)
  const executeAssign = useCallback(
    async (shipment: ShipmentResponse, driver: DriverResponse) => {
      setAssigningDriverId(driver.id)
      try {
        await assignDriverApi(shipment.id, driver.id)
        suggestedCacheRef.current.clear()
        setActiveSuggestions(null)
        setQuickAssignShipment(null)
        setDraggingShipment(null)
        setDragOverDriverId(null)
        setHoveredDriverId(null)
        showToast({
          type: 'success',
          title: 'Təyinat uğurla tamamlandı',
          message: `${shipment.trackingNumber} → ${driver.firstName} ${driver.lastName} (${driver.vehiclePlate})`,
        })
        await loadAllData()
        setSelectedDriverId(driver.id)
        void loadFocusedDriverRoute(driver.id)
      } catch (err) {
        const parsed = parseApiError(err)
        showToast({
          type: 'error',
          title: parsed.errorTitle || 'Təyinat rədd edildi',
          message: parsed.message,
        })
      } finally {
        setAssigningDriverId(null)
      }
    },
    [loadAllData, loadFocusedDriverRoute, showToast],
  )

  // Sürücü zolağından birbaşa AETR İstirahətə Sal / Bitir -> xəritə anında yenilənir
  const handleToggleDriverRest = useCallback(
    async (driver: DriverResponse, currentlyResting: boolean) => {
      setTogglingRestDriverId(driver.id)
      try {
        if (currentlyResting) {
          await endDriverRestApi(driver.id)
        } else {
          await startDriverRestApi(driver.id)
        }
        suggestedCacheRef.current.clear()
        setActiveSuggestions(null)
        const [driversRes, liveRes] = await Promise.all([
          getDriversApi({ page: 0, size: 100, sort: 'firstName,asc' }),
          getDriverLiveLocationsApi(),
        ])
        setDrivers(driversRes.content)
        setLiveLocations(liveRes)
        setLastUpdatedAt(new Date())
        if (selectedDriverId === driver.id) {
          void loadFocusedDriverRoute(driver.id)
        }
        showToast({
          type: 'success',
          title: currentlyResting ? 'AETR istirahəti bitirildi' : 'Sürücü istirahətə salındı',
          message: `${driver.firstName} ${driver.lastName} (${driver.vehiclePlate})`,
        })
      } catch (err) {
        const parsed = parseApiError(err)
        showToast({
          type: 'error',
          title: parsed.errorTitle || 'AETR əməliyyatı uğursuz oldu',
          message: parsed.message,
        })
      } finally {
        setTogglingRestDriverId(null)
      }
    },
    [selectedDriverId, loadFocusedDriverRoute, showToast],
  )

  // LTL Reys yaradıldıqdan sonra kokpiti yenilə
  const handleLtlCreated = useCallback(
    (result: LtlCreationResult) => {
      suggestedCacheRef.current.clear()
      setActiveSuggestions(null)
      setSelectedPendingIds(new Set())
      if (result.failed.length === 0) {
        showToast({
          type: 'success',
          title: `LTL Reys yaradıldı (${result.trip.tripNumber})`,
          message: `${result.added.length} yük reysə uğurla əlavə edildi.`,
        })
      }
      void loadAllData()
      if (result.trip.driverId) {
        setSelectedDriverId(result.trip.driverId)
        void loadFocusedDriverRoute(result.trip.driverId)
      }
    },
    [loadAllData, loadFocusedDriverRoute, showToast],
  )

  // Sürüşdürülən panellər: Şaquli ayırıcı (Sol panel <-> Xəritə)
  const startHorizontalResize = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    const container = splitContainerRef.current
    if (!container) return

    const rect = container.getBoundingClientRect()
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    setActiveResizeAxis('horizontal')

    const onMouseMove = (ev: MouseEvent) => {
      const maxPx = Math.max(MIN_LEFT_WIDTH_PX, Math.floor(rect.width * MAX_LEFT_WIDTH_RATIO))
      const nextWidth = Math.max(MIN_LEFT_WIDTH_PX, Math.min(maxPx, Math.round(ev.clientX - rect.left)))
      setLayout((prev) =>
        prev.leftWidthPx === nextWidth ? prev : { ...prev, leftWidthPx: nextWidth },
      )
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', cleanup)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      setActiveResizeAxis(null)
      resizeCleanupRef.current = null
    }

    resizeCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', cleanup)
  }

  // Sürüşdürülən panellər: Üfüqi ayırıcı (Sol üst Yüklər <-> Sol alt Sürücülər)
  const startVerticalResize = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    const col = leftColumnRef.current
    if (!col) return

    const rect = col.getBoundingClientRect()
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'row-resize'
    setActiveResizeAxis('vertical')

    const onMouseMove = (ev: MouseEvent) => {
      if (rect.height <= 0) return
      const pct = ((ev.clientY - rect.top) / rect.height) * 100
      const clamped = Math.max(
        MIN_PENDING_HEIGHT_PCT,
        Math.min(MAX_PENDING_HEIGHT_PCT, Math.round(pct * 10) / 10),
      )
      setLayout((prev) =>
        prev.pendingHeightPct === clamped ? prev : { ...prev, pendingHeightPct: clamped },
      )
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', cleanup)
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      setActiveResizeAxis(null)
      resizeCleanupRef.current = null
    }

    resizeCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', cleanup)
  }

  // Hesablanmış map-lər və telemetriya sayğacları
  const driverLoads = useMemo(
    () => computeDriverLoadStats(allActiveShipments),
    [allActiveShipments],
  )

  const liveByDriverId = useMemo(() => {
    const map = new Map<number, DriverLiveLocation>()
    for (const loc of liveLocations) {
      map.set(loc.driverId, loc)
    }
    return map
  }, [liveLocations])

  const movingDriverIds = useMemo(() => {
    const set = new Set<number>()
    for (const sh of allActiveShipments) {
      if (sh.driver && MOVING_STATUSES.has(sh.status)) {
        set.add(sh.driver.id)
      }
    }
    return set
  }, [allActiveShipments])

  const activeDelayPredictions = useMemo(
    () => delayRisks.filter((p) => p.riskLevel === 'WILL_BE_LATE' || p.riskLevel === 'AT_RISK'),
    [delayRisks],
  )

  const driverRiskById = useMemo(() => {
    const map = new Map<number, DriverRiskSummary>()
    for (const pred of activeDelayPredictions) {
      if (pred.driverId == null) continue
      const riskLevel = pred.riskLevel === 'WILL_BE_LATE' ? 'WILL_BE_LATE' : 'AT_RISK'
      const existing = map.get(pred.driverId)
      const delayMins =
        typeof pred.predictedDelayMinutes === 'number' ? pred.predictedDelayMinutes : null
      if (!existing) {
        map.set(pred.driverId, {
          level: riskLevel,
          count: 1,
          maxDelayMinutes: delayMins,
          predictions: [pred],
        })
      } else {
        existing.count += 1
        existing.predictions.push(pred)
        if (riskLevel === 'WILL_BE_LATE') {
          existing.level = 'WILL_BE_LATE'
        }
        if (
          delayMins != null &&
          (existing.maxDelayMinutes == null || delayMins > existing.maxDelayMinutes)
        ) {
          existing.maxDelayMinutes = delayMins
        }
      }
    }
    return map
  }, [activeDelayPredictions])

  const fleetCounts = useMemo(() => {
    let online = 0
    let stale = 0
    let resting = 0
    let offline = 0
    for (const d of drivers) {
      const loc = liveByDriverId.get(d.id)
      const isRest = Boolean(loc?.resting || loc?.isResting || d.isResting)
      if (isRest) resting += 1
      if (loc?.status === 'ONLINE') online += 1
      else if (loc?.status === 'STALE') stale += 1
      else offline += 1
    }
    return { online, stale, resting, offline }
  }, [drivers, liveByDriverId])

  const onRouteShipmentsCount = useMemo(
    () => allActiveShipments.filter((s) => MOVING_STATUSES.has(s.status)).length,
    [allActiveShipments],
  )

  const filteredPending = useMemo(() => {
    const q = pendingSearch.trim().toLowerCase()
    return pendingShipments.filter((s) => {
      if (equipFilter === 'REEFER' && !s.requiresRefrigeration) return false
      if (equipFilter === 'ADR' && !s.isHazmat) return false
      if (equipFilter === 'FOOD' && !s.isFoodGrade) return false
      if (equipFilter === 'URGENT' && s.priority !== 'URGENT') return false
      if (!q) return true
      return (
        s.trackingNumber.toLowerCase().includes(q) ||
        s.origin.toLowerCase().includes(q) ||
        s.destination.toLowerCase().includes(q) ||
        (s.customerCompanyName || '').toLowerCase().includes(q)
      )
    })
  }, [pendingShipments, pendingSearch, equipFilter])

  // Aktiv təyinat önizləməsi (dragging və ya quick-assign seçimi)
  const activeAssignShipment = draggingShipment ?? quickAssignShipment
  // Xəritə hədəf pini (sürükləmə > quick-assign > hover)
  const mapPreviewShipment = activeAssignShipment ?? hoveredPendingShipment
  // Xəyalı marşrut üçün hədəf sürücü (drag-over > mouse-hover during quick-assign)
  const ghostRouteDriverId = dragOverDriverId ?? (activeAssignShipment ? hoveredDriverId : null)

  // Smart Drop Preview qiymətləndirməsi
  const driverAssessments = useMemo(() => {
    const map = new Map<number, DriverDropAssessment>()
    if (!activeAssignShipment) return map

    const apiItems =
      activeSuggestions && activeSuggestions.shipmentId === activeAssignShipment.id
        ? activeSuggestions.items
        : null
    const suggestedById = new Map<number, SuggestedDriver>()
    let topEligibleId: number | null = null
    let topScore = -Infinity

    if (apiItems) {
      for (const item of apiItems) {
        suggestedById.set(item.driverId, item)
        const loc = liveByDriverId.get(item.driverId)
        const resting = Boolean(loc?.resting || loc?.isResting || item.isResting)
        if (item.eligible && !resting && item.score > topScore) {
          topScore = item.score
          topEligibleId = item.driverId
        }
      }
    }

    for (const d of drivers) {
      const loc = liveByDriverId.get(d.id)
      const isResting = Boolean(loc?.resting || loc?.isResting || d.isResting)
      const stats = driverLoads[d.id] ?? {
        activeWeight: 0,
        activeVolumeM3: 0,
        activePallets: 0,
        activeShipmentsCount: 0,
        activeShipments: [],
      }
      const assessment = assessDriverForShipment(
        d,
        stats,
        activeAssignShipment,
        isResting,
        suggestedById.get(d.id),
        topEligibleId,
      )
      map.set(d.id, assessment)
    }
    return map
  }, [activeAssignShipment, activeSuggestions, drivers, liveByDriverId, driverLoads])

  const filteredDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase()
    const base = drivers.filter((d) => {
      if (q) {
        const matchesQuery =
          `${d.firstName} ${d.lastName}`.toLowerCase().includes(q) ||
          d.vehiclePlate.toLowerCase().includes(q)
        if (!matchesQuery) return false
      }
      if (telemetryFilter === 'RESTING') {
        const loc = liveByDriverId.get(d.id)
        return Boolean(loc?.resting || loc?.isResting || d.isResting)
      }
      if (telemetryFilter === 'ON_ROUTE') {
        return movingDriverIds.has(d.id)
      }
      if (telemetryFilter === 'DELAY_RISK') {
        return driverRiskById.has(d.id)
      }
      return true
    })

    if (activeAssignShipment) {
      return [...base].sort((a, b) => {
        const aa = driverAssessments.get(a.id)
        const bb = driverAssessments.get(b.id)
        const aElig = aa?.eligible ? 1 : 0
        const bElig = bb?.eligible ? 1 : 0
        if (aElig !== bElig) return bElig - aElig
        return (bb?.score ?? -1) - (aa?.score ?? -1)
      })
    }

    if (telemetryFilter === 'DELAY_RISK') {
      return [...base].sort((a, b) => {
        const ra = driverRiskById.get(a.id)
        const rb = driverRiskById.get(b.id)
        const scoreA = ra?.level === 'WILL_BE_LATE' ? 2 : ra?.level === 'AT_RISK' ? 1 : 0
        const scoreB = rb?.level === 'WILL_BE_LATE' ? 2 : rb?.level === 'AT_RISK' ? 1 : 0
        if (scoreA !== scoreB) return scoreB - scoreA
        return (rb?.maxDelayMinutes ?? 0) - (ra?.maxDelayMinutes ?? 0)
      })
    }

    return base
  }, [
    drivers,
    driverSearch,
    telemetryFilter,
    liveByDriverId,
    movingDriverIds,
    driverRiskById,
    activeAssignShipment,
    driverAssessments,
  ])

  // Seçilmiş gözləyən yüklər (LTL üçün)
  const selectedPendingShipments = useMemo(
    () => pendingShipments.filter((s) => selectedPendingIds.has(s.id)),
    [pendingShipments, selectedPendingIds],
  )

  const selectedTotals = useMemo(() => {
    let weight = 0
    let volumeM3 = 0
    let pallets = 0
    for (const s of selectedPendingShipments) {
      weight += Number(s.weight ?? 0)
      volumeM3 += Number(s.volumeM3 ?? 0)
      pallets += Number(s.palletCount ?? 0)
    }
    return { weight, volumeM3, pallets }
  }, [selectedPendingShipments])

  const toggleSelectPending = (shipmentId: number) => {
    setSelectedPendingIds((prev) => {
      const next = new Set(prev)
      if (next.has(shipmentId)) {
        next.delete(shipmentId)
      } else {
        next.add(shipmentId)
      }
      return next
    })
  }

  // Drag & Drop idarəediciləri
  const handleCardDragStart = (e: DragEvent<HTMLDivElement>, shipment: ShipmentResponse) => {
    e.dataTransfer.setData('text/plain', String(shipment.id))
    e.dataTransfer.effectAllowed = 'move'
    setDraggingShipment(shipment)
    void fetchSuggestionsForShipment(shipment.id)
  }

  const handleCardDragEnd = () => {
    setDraggingShipment(null)
    setDragOverDriverId(null)
    setHoveredDriverId(null)
  }

  const handleQuickAssignToggle = (shipment: ShipmentResponse) => {
    if (quickAssignShipment?.id === shipment.id) {
      setQuickAssignShipment(null)
      setHoveredDriverId(null)
      return
    }
    setQuickAssignShipment(shipment)
    void fetchSuggestionsForShipment(shipment.id)
  }

  const handleLaneDragEnterOrOver = useCallback(
    (e: DragEvent<HTMLDivElement>, driverId: number) => {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setDragOverDriverId((prev) => (prev === driverId ? prev : driverId))
    },
    [],
  )

  const handleLaneDragLeave = useCallback((driverId: number) => {
    setDragOverDriverId((prev) => (prev === driverId ? null : prev))
  }, [])

  const handleLaneDrop = useCallback(
    (e: DragEvent<HTMLDivElement>, driver: DriverResponse) => {
      e.preventDefault()
      setDragOverDriverId(null)
      setHoveredDriverId(null)
      const rawId = e.dataTransfer.getData('text/plain')
      const shipment =
        draggingShipment ?? pendingShipments.find((s) => s.id === Number(rawId)) ?? null
      setDraggingShipment(null)
      if (!shipment) return
      void executeAssign(shipment, driver)
    },
    [draggingShipment, pendingShipments, executeAssign],
  )

  const handleClickLane = useCallback(
    (driver: DriverResponse) => {
      if (quickAssignShipment) {
        void executeAssign(quickAssignShipment, driver)
      } else {
        handleSelectDriver(driver.id)
      }
    },
    [quickAssignShipment, executeAssign, handleSelectDriver],
  )

  if (!canAccess) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md rounded-md border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#111827]">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            Transportation Cockpit yalnız Admin və Dispetçer üçündür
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

  const selectedDriverObj = drivers.find((d) => d.id === selectedDriverId) ?? null
  const allFilteredSelected =
    filteredPending.length > 0 && filteredPending.every((s) => selectedPendingIds.has(s.id))

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#F4F6F8] dark:bg-[#0B1120]">
      {/* Üzən Toast Bildirişi */}
      {toast && (
        <div
          role="alert"
          className={`fixed top-14 right-4 z-[1050] flex max-w-md items-start gap-2.5 rounded-md border px-3.5 py-2.5 shadow-lg ${
            toast.type === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/95 dark:text-rose-100'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-100'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-bold">{toast.title}</p>
            <p className="mt-0.5 leading-snug opacity-90">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label="Bildirişi bağla"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. Üst Canlı Telemetriya & Gecikmə Radarı Zolağı (~38px) */}
      <CockpitTelemetryBar
        pendingCount={pendingShipments.length}
        onRouteCount={onRouteShipmentsCount}
        restingCount={fleetCounts.resting}
        delayRiskCount={activeDelayPredictions.length}
        activeFilter={telemetryFilter}
        onFilterChange={setTelemetryFilter}
        lastUpdatedAt={lastUpdatedAt}
        refreshing={loading || refreshing}
        onRefresh={() => void handleManualRefresh()}
      />

      {/* Əsas 3 Panelli Sürüşdürülən İş Sahəsi */}
      <div
        ref={splitContainerRef}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
      >
        {/* SOL SÜTUN: Gözləyən Yüklər (üst) + Sürücü Zolaqları (alt) */}
        {!isMapExpanded && (
          <div
            ref={leftColumnRef}
            style={isDesktop ? { width: `${layout.leftWidthPx}px` } : undefined}
            className="flex h-[56vh] w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:border-r-0 lg:border-b-0 dark:border-[#1F2937] dark:bg-[#111827]"
          >
            {/* SOL ÜST PANEL — Gözləyən Yüklər (PENDING) */}
            <section
              style={isDesktop ? { height: `${layout.pendingHeightPct}%` } : undefined}
              className={`flex min-h-0 flex-col ${isDesktop ? 'shrink-0' : 'flex-1'} ${
                telemetryFilter === 'PENDING' ? 'ring-1 ring-amber-400/70 ring-inset' : ''
              }`}
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 dark:border-[#1F2937] dark:bg-[#0F172A]">
                <div className="flex items-center gap-2">
                  <Package className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-[11px] font-bold tracking-tight text-slate-900 uppercase dark:text-slate-100">
                    Gözləyən Yüklər
                  </h2>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 tabular-nums dark:bg-amber-950/80 dark:text-amber-300">
                    {filteredPending.length}
                  </span>
                </div>

                {filteredPending.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (allFilteredSelected) {
                        setSelectedPendingIds(new Set())
                      } else {
                        setSelectedPendingIds(new Set(filteredPending.map((s) => s.id)))
                      }
                    }}
                    className="text-[10px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {allFilteredSelected ? 'Seçimi sil' : 'Hamısını seç'}
                  </button>
                )}
              </div>

              {/* Axtarış + Avadanlıq filtr çipləri */}
              <div className="shrink-0 space-y-1.5 border-b border-slate-200 px-2.5 py-1.5 dark:border-[#1F2937]">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={pendingSearch}
                    onChange={(e) => setPendingSearch(e.target.value)}
                    placeholder="Kod, marşrut və ya müştəri axtar..."
                    className="w-full rounded border border-slate-300 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { key: 'ALL', label: 'Hamısı' },
                      { key: 'URGENT', label: 'Təcili' },
                      { key: 'REEFER', label: 'Reefer' },
                      { key: 'ADR', label: 'ADR' },
                      { key: 'FOOD', label: 'Qida' },
                    ] as { key: PendingEquipFilter; label: string }[]
                  ).map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setEquipFilter(chip.key)}
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                        equipFilter === chip.key
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {quickAssignShipment && (
                  <div className="flex items-center justify-between gap-2 rounded border border-blue-300 bg-blue-50 px-2.5 py-1 text-[11px] text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                    <span className="truncate">
                      <strong className="font-mono">{quickAssignShipment.trackingNumber}</strong>{' '}
                      seçildi — aşağıdan uyğun sürücüyə klikləyin
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAssignShipment(null)
                        setHoveredDriverId(null)
                      }}
                      className="shrink-0 rounded p-0.5 hover:bg-blue-200/60 dark:hover:bg-blue-900"
                      aria-label="Təyinat seçimini ləğv et"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Sürüklənən Yük Kartları */}
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
                {loading && pendingShipments.length === 0 ? (
                  <div className="flex h-24 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    Yüklər yüklənir...
                  </div>
                ) : filteredPending.length === 0 ? (
                  <div className="flex h-24 flex-col items-center justify-center rounded border border-dashed border-slate-300 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                    <Package className="mb-1 h-4 w-4 opacity-60" />
                    Gözləyən (təyinatsız) yük yoxdur
                  </div>
                ) : (
                  filteredPending.map((s) => {
                    const priorityCode = s.priority || 'NORMAL'
                    const priorityStyle =
                      PRIORITY_BADGE_STYLES[priorityCode] ??
                      'bg-slate-100 text-slate-700 ring-slate-200'
                    const isQuickSelected = quickAssignShipment?.id === s.id
                    const isBeingDragged = draggingShipment?.id === s.id
                    const isChecked = selectedPendingIds.has(s.id)

                    return (
                      <div
                        key={s.id}
                        draggable
                        onDragStart={(e) => handleCardDragStart(e, s)}
                        onDragEnd={handleCardDragEnd}
                        onMouseEnter={() => setHoveredPendingShipment(s)}
                        onMouseLeave={() =>
                          setHoveredPendingShipment((curr) => (curr?.id === s.id ? null : curr))
                        }
                        className={`group cursor-grab rounded border p-2 transition active:cursor-grabbing ${
                          isBeingDragged
                            ? 'border-blue-500 bg-blue-50/70 opacity-60 dark:bg-blue-950/40'
                            : isQuickSelected
                              ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-500 dark:border-blue-500 dark:bg-blue-950/40'
                              : isChecked
                                ? 'border-violet-400 bg-violet-50/35 dark:border-violet-700 dark:bg-violet-950/25'
                                : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-blue-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectPending(s.id)}
                              onClick={(e) => e.stopPropagation()}
                              onMouseDown={(e) => e.stopPropagation()}
                              aria-label={`${s.trackingNumber} yükünü LTL üçün seç`}
                              className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-slate-300 text-violet-600 accent-violet-600 focus:ring-violet-500"
                            />
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-blue-500" />
                            <Link
                              to={`/shipments/${s.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="truncate font-mono text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
                            >
                              {s.trackingNumber}
                            </Link>
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                            >
                              {s.priorityDisplayName || priorityCode}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleQuickAssignToggle(s)
                            }}
                            className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                              isQuickSelected
                                ? 'bg-blue-600 text-white'
                                : 'border border-slate-300 bg-slate-50 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-300'
                            }`}
                          >
                            {isQuickSelected ? 'Seçildi' : 'Təyin et'}
                          </button>
                        </div>

                        <p className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {s.origin} → {s.destination}
                        </p>

                        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          <span>
                            <strong className="text-slate-700 dark:text-slate-200">
                              {s.weight} kq
                            </strong>
                            {s.volumeM3 != null ? ` · ${s.volumeM3} m³` : ''}
                            {s.palletCount != null ? ` · ${s.palletCount} palet` : ''}
                            {s.distanceKm != null ? ` · ${s.distanceKm} km` : ''}
                          </span>
                          {s.customerCompanyName && (
                            <span className="max-w-[130px] truncate">{s.customerCompanyName}</span>
                          )}
                        </div>

                        {(s.requiresRefrigeration ||
                          s.isHazmat ||
                          s.isFoodGrade ||
                          s.isInternational) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {s.isInternational && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/70">
                                <Globe2 className="h-2.5 w-2.5" />
                                Beynəl.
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
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>

              {/* Çoxlu Seçim LTL Əməliyyat Zolağı */}
              {selectedPendingShipments.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] dark:border-violet-800/80 dark:bg-violet-950/60">
                  <div className="min-w-0 font-semibold text-violet-950 tabular-nums dark:text-violet-100">
                    <strong>{selectedPendingShipments.length}</strong> yük seçilib •{' '}
                    {selectedTotals.weight.toFixed(0)} kq
                    {selectedTotals.volumeM3 > 0
                      ? ` / ${selectedTotals.volumeM3.toFixed(1)} m³`
                      : ''}
                    {selectedTotals.pallets > 0 ? ` / ${selectedTotals.pallets} palet` : ''}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLtlModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-violet-700"
                    >
                      <Layers className="h-3 w-3" />
                      LTL Reys Yarat
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPendingIds(new Set())}
                      className="rounded border border-violet-300 bg-white px-2 py-1 text-[11px] font-semibold text-violet-800 transition hover:bg-violet-100 dark:border-violet-700 dark:bg-[#111827] dark:text-violet-200 dark:hover:bg-violet-900/50"
                    >
                      Təmizlə
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Üfüqi Ayırıcı (Sol Üst <-> Sol Alt) */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Yüklər və sürücülər panelini ölçüləndir"
              onMouseDown={isDesktop ? startVerticalResize : undefined}
              className={`group hidden h-1.5 shrink-0 cursor-row-resize items-center justify-center border-y border-slate-200 bg-slate-100 transition hover:bg-blue-100 lg:flex dark:border-[#1F2937] dark:bg-[#0F172A] dark:hover:bg-blue-950/70 ${
                activeResizeAxis === 'vertical' ? 'bg-blue-200 dark:bg-blue-900/80' : ''
              }`}
            >
              <span className="h-0.5 w-10 rounded-full bg-slate-300 transition group-hover:bg-blue-500 dark:bg-slate-700 dark:group-hover:bg-blue-400" />
            </div>

            {/* SOL ALT PANEL — Sürücü / TIR Zolaqları (Smart Drop Zone + Inline Accordion) */}
            <section className="flex min-h-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 dark:border-[#1F2937] dark:bg-[#0F172A]">
                <div className="flex items-center gap-2">
                  <Truck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-[11px] font-bold tracking-tight text-slate-900 uppercase dark:text-slate-100">
                    Sürücü / TIR Zolaqları
                  </h2>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                    {filteredDrivers.length}
                  </span>
                </div>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  {activeAssignShipment
                    ? 'İşıqfor aktivdir — sürücüyə buraxın'
                    : 'Marşrut üçün klikləyin'}
                </span>
              </div>

              <div className="shrink-0 border-b border-slate-200 px-2.5 py-1.5 dark:border-[#1F2937]">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                    placeholder="Sürücü adı və ya nömrə nişanı axtar..."
                    className="w-full rounded border border-slate-300 bg-white py-1 pr-2.5 pl-8 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
                {filteredDrivers.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded border border-dashed border-slate-300 px-3 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                    {telemetryFilter === 'DELAY_RISK'
                      ? 'Hazırda gecikmə riski daşıyan sürücü yoxdur'
                      : telemetryFilter === 'RESTING'
                        ? 'Hazırda AETR istirahətində olan sürücü yoxdur'
                        : telemetryFilter === 'ON_ROUTE'
                          ? 'Hazırda yolda olan sürücü yoxdur'
                          : 'Sürücü tapılmadı'}
                  </div>
                ) : (
                  filteredDrivers.map((d) => {
                    const stats = driverLoads[d.id] ?? {
                      activeWeight: 0,
                      activeVolumeM3: 0,
                      activePallets: 0,
                      activeShipmentsCount: 0,
                      activeShipments: [],
                    }
                    return (
                      <CockpitDriverLane
                        key={d.id}
                        driver={d}
                        liveLocation={liveByDriverId.get(d.id)}
                        stats={stats}
                        riskSummary={driverRiskById.get(d.id)}
                        isSelected={selectedDriverId === d.id}
                        isDragOver={dragOverDriverId === d.id}
                        isAssigning={assigningDriverId === d.id}
                        isTogglingRest={togglingRestDriverId === d.id}
                        activePreviewShipment={activeAssignShipment}
                        assessment={driverAssessments.get(d.id) ?? null}
                        loadingSuggestions={
                          activeAssignShipment != null &&
                          loadingSuggestionsForId === activeAssignShipment.id
                        }
                        onDragEnterOrOver={handleLaneDragEnterOrOver}
                        onDragLeave={handleLaneDragLeave}
                        onDrop={handleLaneDrop}
                        onClickLane={handleClickLane}
                        onHoverDriverChange={setHoveredDriverId}
                        onToggleRest={handleToggleDriverRest}
                      />
                    )
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* Şaquli Ayırıcı (Sol Panel <-> Sağ Xəritə) */}
        {!isMapExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Sol panel və xəritə genişliyini ölçüləndir"
            onMouseDown={isDesktop ? startHorizontalResize : undefined}
            className={`group hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x border-slate-200 bg-slate-100 transition hover:bg-blue-100 lg:flex dark:border-[#1F2937] dark:bg-[#0F172A] dark:hover:bg-blue-950/70 ${
              activeResizeAxis === 'horizontal' ? 'bg-blue-200 dark:bg-blue-900/80' : ''
            }`}
          >
            <span className="h-10 w-0.5 rounded-full bg-slate-300 transition group-hover:bg-blue-500 dark:bg-slate-700 dark:group-hover:bg-blue-400" />
          </div>
        )}

        {/* SAĞ PANEL: Canlı Donanma Xəritəsi + Qatlar + Xəyalı Marşrut */}
        <section className="relative flex min-h-[360px] min-w-0 flex-1 flex-col">
          {/* Xəritə üst status zolağı */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Canlı Donanma Xəritəsi
              </span>
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                {fleetCounts.online} Online
              </span>
              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums dark:bg-amber-950/60 dark:text-amber-300">
                {fleetCounts.resting} İstirahətdə (P)
              </span>
              {fleetCounts.stale > 0 && (
                <span className="rounded bg-amber-50/70 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 tabular-nums dark:bg-amber-950/40 dark:text-amber-400">
                  {fleetCounts.stale} Köhnə
                </span>
              )}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-400">
                {fleetCounts.offline} Offline
              </span>
            </div>

            <span className="hidden text-[11px] text-slate-400 sm:inline">5 san. polling</span>
          </div>

          <CockpitMap
            liveLocations={liveLocations}
            selectedDriverId={selectedDriverId}
            selectedDriverObj={selectedDriverObj}
            focusedRoute={focusedRoute}
            routeLoading={routeLoading}
            telemetryFilter={telemetryFilter}
            driverRiskById={driverRiskById}
            movingDriverIds={movingDriverIds}
            previewShipment={mapPreviewShipment}
            hoveredDriverId={ghostRouteDriverId}
            isMapExpanded={isMapExpanded}
            onToggleMapExpanded={() => setIsMapExpanded((prev) => !prev)}
            onSelectDriver={handleSelectDriver}
            onResetFleetView={handleResetFleetView}
            fitFleetTrigger={fitFleetTrigger}
          />
        </section>
      </div>

      {/* 1 Klikdə LTL Reys Yaratma Modalı */}
      <CreateLtlTripModal
        open={ltlModalOpen}
        selectedShipments={selectedPendingShipments}
        drivers={drivers}
        onClose={() => setLtlModalOpen(false)}
        onCompleted={handleLtlCreated}
      />
    </div>
  )
}
