import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  ExternalLink,
  Gauge,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldAlert,
  Square,
  Timer,
  Truck,
  Warehouse,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getSimulatorStatus,
  pauseSimulator,
  resetSimulator,
  resumeSimulator,
  startSimulator,
} from '../api/demoSimulatorApi'
import type { SimulatorState, SimulatorStatusResponse } from '../api/demoSimulatorApi'
import {
  getDriverLiveLocationsApi,
  getDriverOptimizedRouteApi,
  getDriversApi,
  getMyOptimizedRouteApi,
  updateMyLocationApi,
} from '../api/driversApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  getShipmentByIdApi,
  startWaitingApi,
  stopWaitingApi,
} from '../api/shipmentsApi'
import { endMyRestApi, getMyTachographStatusApi } from '../api/tachographApi'
import { CompleteDeliveryModal } from '../components/CompleteDeliveryModal'
import { ErrorAlert } from '../components/ErrorAlert'
import { OptimizedRouteMap } from '../components/OptimizedRouteMap'
import type { OsrmMetrics } from '../components/OptimizedRouteMap'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  DriverLiveLocation,
  DriverLocationStatus,
  DriverResponse,
  OptimizedRouteResponse,
  ShipmentResponse,
} from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  formatTimeShort,
} from '../utils/shipmentStyles'

interface OptimizedRoutePageProps {
  mode: 'admin' | 'driver'
}

const SIMULATOR_POINTS_PER_LEG = 25
const COORD_DUPLICATE_EPS = 1e-6

function formatElapsedTime(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return 'indi'
  if (seconds < 5) return 'indi'
  if (seconds < 60) return `${seconds} san əvvəl`
  const mins = Math.floor(seconds / 60)
  if (mins < 60) return `${mins} dəq əvvəl`
  const hours = Math.floor(mins / 60)
  return `${hours} saat əvvəl`
}

function formatLiveWaitingElapsed(startedAt: string, nowMs: number): string {
  const startMs = new Date(startedAt).getTime()
  if (Number.isNaN(startMs)) return '0 dəq'
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000))
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${mins} dəq ${String(secs).padStart(2, '0')} san`
}

function approxDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const cosLat = Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180)
  const dLat = (lat2 - lat1) * 111.32
  const dLng = (lng2 - lng1) * 111.32 * cosLat
  return Math.hypot(dLat, dLng)
}

function isSameCoord(a: [number, number], b: [number, number]): boolean {
  return (
    Math.abs(a[0] - b[0]) <= COORD_DUPLICATE_EPS &&
    Math.abs(a[1] - b[1]) <= COORD_DUPLICATE_EPS
  )
}

function pushUniqueCoord(target: Array<[number, number]>, pt: [number, number]): void {
  const rounded: [number, number] = [Number(pt[0].toFixed(6)), Number(pt[1].toFixed(6))]
  const prev = target[target.length - 1]
  if (!prev || !isSameCoord(prev, rounded)) {
    target.push(rounded)
  }
}

function findStopSplitIndex(
  rawPath: Array<[number, number]>,
  searchFromIdx: number,
  targetLat: number,
  targetLng: number,
): number {
  let globalBestIdx = searchFromIdx
  let globalBestDist = Infinity

  for (let i = searchFromIdx; i < rawPath.length; i++) {
    const d = approxDistanceKm(rawPath[i][0], rawPath[i][1], targetLat, targetLng)
    if (d < globalBestDist) {
      globalBestDist = d
      globalBestIdx = i
    }
  }

  // Dairəvi və ya təkrar keçidli marşrutlarda eyni dayanacaqdan İLK keçiddəki lokal minimumu tap
  if (globalBestDist <= 10.0) {
    const enterThreshold = Math.max(globalBestDist * 2.5, 5.0)
    const exitThreshold = Math.max(globalBestDist * 4.0, 15.0)
    let entered = false
    let localBestIdx = globalBestIdx
    let localBestDist = Infinity
    for (let i = searchFromIdx; i < rawPath.length; i++) {
      const d = approxDistanceKm(rawPath[i][0], rawPath[i][1], targetLat, targetLng)
      if (!entered) {
        if (d <= enterThreshold) {
          entered = true
          localBestDist = d
          localBestIdx = i
        }
      } else {
        if (d < localBestDist) {
          localBestDist = d
          localBestIdx = i
        } else if (d > exitThreshold) {
          return localBestIdx
        }
      }
    }
    if (entered) return localBestIdx
  }

  return globalBestIdx
}

/**
 * OSRM marşrut xəttini Başlanğıc -> Dayanacaq 1 -> Dayanacaq 2 ... mərhələlərinə bölür,
 * hər mərhələni ayrıca seyrəldir (~25 nöqtə) və hər mərhələnin sonuna dayanacağın DƏQİQ
 * (stop.latitude, stop.longitude) koordinatını məcburi daxil edir.
 */
function buildSegmentedSimulatorPath(
  rawPath: Array<[number, number]>,
  startPoint: { latitude: number; longitude: number } | null,
  stops: OptimizedRouteResponse['stops'],
  pointsPerLeg = SIMULATOR_POINTS_PER_LEG,
): Array<[number, number]> {
  const stopCoords: Array<[number, number]> = []
  for (const stop of stops) {
    if (typeof stop.latitude === 'number' && typeof stop.longitude === 'number') {
      pushUniqueCoord(stopCoords, [stop.latitude, stop.longitude])
    }
  }

  if (stopCoords.length === 0) {
    if (rawPath.length >= 2) {
      const targetMax = pointsPerLeg * 2
      if (rawPath.length <= targetMax) return rawPath
      const sampled: Array<[number, number]> = []
      const lastIdx = rawPath.length - 1
      for (let i = 0; i < targetMax; i++) {
        const idx = Math.round((i * lastIdx) / (targetMax - 1))
        pushUniqueCoord(sampled, rawPath[idx])
      }
      return sampled
    }
    const baseLat = startPoint?.latitude ?? 40.4093
    const baseLng = startPoint?.longitude ?? 49.8671
    return buildFallbackDemoLoop(baseLat, baseLng)
  }

  const result: Array<[number, number]> = []
  if (
    startPoint &&
    typeof startPoint.latitude === 'number' &&
    typeof startPoint.longitude === 'number'
  ) {
    pushUniqueCoord(result, [startPoint.latitude, startPoint.longitude])
  } else if (rawPath.length > 0) {
    pushUniqueCoord(result, rawPath[0])
  }

  // OSRM xətti hələ hazır deyilsə: hər mərhələni düz xətlə interpolasiya et + dəqiq dayanacaq nöqtəsi
  if (rawPath.length < 2) {
    for (const stopCoord of stopCoords) {
      const prev = result[result.length - 1]
      if (prev && !isSameCoord(prev, stopCoord)) {
        const steps = Math.max(10, Math.min(pointsPerLeg, 20))
        for (let s = 1; s < steps; s++) {
          const t = s / steps
          pushUniqueCoord(result, [
            prev[0] + (stopCoord[0] - prev[0]) * t,
            prev[1] + (stopCoord[1] - prev[1]) * t,
          ])
        }
      }
      pushUniqueCoord(result, stopCoord)
    }
    return result
  }

  let searchFromIdx = 0
  for (let k = 0; k < stopCoords.length; k++) {
    const [targetLat, targetLng] = stopCoords[k]
    const isLastStop = k === stopCoords.length - 1
    const splitIdx = isLastStop
      ? rawPath.length - 1
      : findStopSplitIndex(rawPath, searchFromIdx, targetLat, targetLng)

    const rawSegment = rawPath.slice(searchFromIdx, splitIdx + 1)
    if (rawSegment.length > 2) {
      const interiorCount = Math.min(pointsPerLeg - 1, rawSegment.length - 2)
      const segLastIdx = rawSegment.length - 1
      for (let j = 1; j <= interiorCount; j++) {
        const idx = Math.round((j * segLastIdx) / (interiorCount + 1))
        pushUniqueCoord(result, rawSegment[idx])
      }
    }

    // Məcburi: hər mərhələnin son nöqtəsi dəqiq dayanacaq koordinatıdır (0.00 km sapma)
    pushUniqueCoord(result, [targetLat, targetLng])
    searchFromIdx = splitIdx
  }

  return result
}

function buildFallbackDemoLoop(centerLat: number, centerLng: number): Array<[number, number]> {
  const points: Array<[number, number]> = []
  const steps = 16
  const radiusLat = 0.008
  const radiusLng = 0.011
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2
    points.push([
      Number((centerLat + Math.sin(angle) * radiusLat).toFixed(6)),
      Number((centerLng + Math.cos(angle) * radiusLng).toFixed(6)),
    ])
  }
  return points
}

function buildStopTopologyKey(route: OptimizedRouteResponse | null): string {
  if (!route) return ''
  const stopsSig = route.stops
    .map((s) => `${s.stopOrder}:${s.shipmentId}:${s.stopType ?? ''}:${s.latitude}:${s.longitude}`)
    .join('|')
  return `${route.driverId}:${route.totalStops}:${stopsSig}`
}

function buildStopStatusKey(route: OptimizedRouteResponse | null): string {
  if (!route) return ''
  return route.stops.map((s) => `${s.shipmentId}:${s.status}`).join('|')
}

function toLiveLocationFromSimulator(
  sim: SimulatorStatusResponse,
  route: OptimizedRouteResponse | null,
): DriverLiveLocation | null {
  if (sim.currentLatitude == null || sim.currentLongitude == null) {
    return null
  }
  let secondsSince: number | null = null
  let status: DriverLocationStatus = 'ONLINE'
  if (sim.lastLocationUpdatedAt) {
    const updatedMs = new Date(sim.lastLocationUpdatedAt).getTime()
    if (!Number.isNaN(updatedMs)) {
      secondsSince = Math.max(0, Math.floor((Date.now() - updatedMs) / 1000))
      status = secondsSince <= 120 ? 'ONLINE' : 'STALE'
    }
  } else {
    status = 'STALE'
  }
  return {
    driverId: sim.driverId,
    driverFullName: route?.driverFullName ?? 'Sürücü',
    vehiclePlate: route?.vehiclePlate ?? '',
    isResting: sim.driverResting,
    resting: sim.driverResting,
    currentLatitude: sim.currentLatitude,
    currentLongitude: sim.currentLongitude,
    currentSpeedKmh: sim.currentSpeedKmh,
    lastLocationUpdatedAt: sim.lastLocationUpdatedAt,
    secondsSinceLastUpdate: secondsSince,
    status,
  }
}

export function OptimizedRoutePage({ mode }: OptimizedRoutePageProps) {
  const { role, getStatusLabel } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const isDriverMode = mode === 'driver'
  const canAccess = isDriverMode
    ? role === 'DRIVER'
    : role === 'ADMIN' || role === 'DISPATCHER'

  const [drivers, setDrivers] = useState<DriverResponse[]>([])
  const [driversLoading, setDriversLoading] = useState(!isDriverMode)
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(() => {
    const param = searchParams.get('driverId')
    const parsed = param ? Number(param) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  })

  const [routeData, setRouteData] = useState<OptimizedRouteResponse | null>(null)
  const routeDataRef = useRef<OptimizedRouteResponse | null>(null)
  routeDataRef.current = routeData

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null)
  const [osrmMetrics, setOsrmMetrics] = useState<OsrmMetrics>({
    source: 'none',
    distanceKm: null,
    durationMinutes: null,
    loading: false,
  })

  // Canlı GPS izləmə və auto-follow (xəritənin sağ aşağı künc ikonu ilə idarə olunur)
  const [liveLocation, setLiveLocation] = useState<DriverLiveLocation | null>(null)
  const [autoFollow, setAutoFollow] = useState(false)

  // Sürücü: Real GPS paylaşımı
  const [routePath, setRoutePath] = useState<Array<[number, number]>>([])
  const [gpsActive, setGpsActive] = useState(false)
  const [gpsError, setGpsError] = useState<string | null>(null)
  const [gpsInfo, setGpsInfo] = useState<string | null>(null)
  const watchIdRef = useRef<number | null>(null)
  const lastGpsSentAtRef = useRef<number>(0)

  // Backend Demo Simulyator vəziyyəti (server yaddaşında işləyir, tab bağlansa belə dayanmır)
  const [simulatorAvailable, setSimulatorAvailable] = useState<boolean | null>(null)
  const [simStatus, setSimStatus] = useState<SimulatorStatusResponse | null>(null)
  const [simActionBusy, setSimActionBusy] = useState(false)
  const [podModalTarget, setPodModalTarget] = useState<{
    shipmentId: number
    trackingNumber?: string | null
    destination?: string | null
    waitingStartedAt?: string | null
    waitingEndedAt?: string | null
  } | null>(null)
  const [awaitingShipments, setAwaitingShipments] = useState<Record<number, ShipmentResponse>>({})
  const [waitingActionShipmentId, setWaitingActionShipmentId] = useState<number | null>(null)
  const [waitingNowMs, setWaitingNowMs] = useState(() => Date.now())
  const prevSimStateRef = useRef<SimulatorState | null>(null)
  const completedViaModalRef = useRef(false)

  // AETR İstirahət statusu
  const [driverResting, setDriverResting] = useState(false)
  const prevDriverRestingRef = useRef<boolean | null>(null)
  const [endingRest, setEndingRest] = useState(false)
  const lastAdminRestingRef = useRef<boolean | null>(null)

  const effectiveStartPoint = useMemo(() => {
    const lat = routeData?.startLatitude ?? routeData?.startWarehouse?.latitude
    const lng = routeData?.startLongitude ?? routeData?.startWarehouse?.longitude
    const name = routeData?.startPointName ?? routeData?.startWarehouse?.name
    if (typeof lat === 'number' && typeof lng === 'number') {
      return { name: name || 'Başlanğıc', latitude: lat, longitude: lng }
    }
    return routeData?.startWarehouse ?? null
  }, [routeData])

  const simulatorPath = useMemo<Array<[number, number]>>(() => {
    return buildSegmentedSimulatorPath(
      routePath,
      effectiveStartPoint,
      routeData?.stops ?? [],
      SIMULATOR_POINTS_PER_LEG,
    )
  }, [routePath, effectiveStartPoint, routeData])

  // Admin / Dispetçer üçün sürücü siyahısını çək
  useEffect(() => {
    if (isDriverMode || !canAccess) return
    let cancelled = false
    setDriversLoading(true)

    getDriversApi({ page: 0, size: 50, sort: 'firstName,asc' })
      .then((res) => {
        if (cancelled) return
        setDrivers(res.content)
        setSelectedDriverId((prev) => {
          if (prev && res.content.some((d) => d.id === prev)) return prev
          return res.content[0]?.id ?? null
        })
      })
      .catch((err) => {
        if (!cancelled) setError(parseApiError(err))
      })
      .finally(() => {
        if (!cancelled) setDriversLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isDriverMode, canAccess])

  // Sürücü: Real GPS paylaşımını təmiz dayandır
  const stopRealGps = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    setGpsActive(false)
  }, [])

  const loadRoute = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    if (!isDriverMode && !selectedDriverId) {
      setRouteData(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setSelectedStopId(null)
    try {
      const data = isDriverMode
        ? await getMyOptimizedRouteApi()
        : await getDriverOptimizedRouteApi(selectedDriverId!)
      setRouteData(data)

      if (isDriverMode) {
        const resting = Boolean(data.resting)
        prevDriverRestingRef.current = resting
        setDriverResting(resting)
        if (resting) {
          stopRealGps()
        }
      } else {
        lastAdminRestingRef.current = Boolean(data.resting)
      }
    } catch (err) {
      setError(parseApiError(err))
      setRouteData(null)
    } finally {
      setLoading(false)
    }
  }, [canAccess, isDriverMode, selectedDriverId, stopRealGps])

  const refreshRouteSilently = useCallback(async () => {
    if (!canAccess) return
    if (!isDriverMode && !selectedDriverId) return
    try {
      const data = isDriverMode
        ? await getMyOptimizedRouteApi()
        : await getDriverOptimizedRouteApi(selectedDriverId!)
      const prev = routeDataRef.current
      if (!prev || buildStopTopologyKey(prev) !== buildStopTopologyKey(data)) {
        // Yük çatdırıldı / dayanacaq sayı və ya ardıcıllığı dəyişdi -> marşrutu 1 dəfə yenidən çək (Cari Mövqe -> növbəti ünvan)
        setRouteData(data)
        return
      }
      if (buildStopStatusKey(prev) !== buildStopStatusKey(data) || prev.resting !== data.resting) {
        // Yalnız status və ya resting yeniləndi -> startLatitude/startLongitude dəyişmədən (OSRM-i spam etmədən) statusları yenilə
        const nextStatusById = new Map(data.stops.map((s) => [s.shipmentId, s]))
        setRouteData((curr) => {
          if (!curr) return data
          return {
            ...curr,
            resting: data.resting,
            stops: curr.stops.map((stop) => {
              const updated = nextStatusById.get(stop.shipmentId)
              if (!updated) return stop
              return {
                ...stop,
                status: updated.status,
                statusDisplayName: updated.statusDisplayName,
              }
            }),
          }
        })
      }
    } catch {
      // Arxa plan marşrut yenilənməsi xətası əsas ekranı pozmasın
    }
  }, [canAccess, isDriverMode, selectedDriverId])

  useEffect(() => {
    void loadRoute()
  }, [loadRoute])

  // Yalnız DRIVER rejimində backend simulyator statusunu sorğula (Admin/Dispetçer heç vaxt çağırış etmir)
  const syncSimulatorStatus = useCallback(async () => {
    if (!canAccess || !isDriverMode) return

    try {
      const st = await getSimulatorStatus()
      if (!st.enabled) {
        setSimulatorAvailable(false)
        setSimStatus(null)
        return
      }
      const prevState = prevSimStateRef.current
      prevSimStateRef.current = st.state

      setSimulatorAvailable(true)
      setSimStatus(st)

      // PAUSED_AT_STOP -> RUNNING / COMPLETED keçidində (məs. çatdırılma başqa tab-da təsdiqlənəndə) marşrut xəttini 1 dəfə yenilə
      if (prevState === 'PAUSED_AT_STOP' && (st.state === 'RUNNING' || st.state === 'COMPLETED')) {
        if (completedViaModalRef.current) {
          completedViaModalRef.current = false
        } else {
          void loadRoute()
        }
      }

      const resting = Boolean(st.driverResting)
      const wasResting = prevDriverRestingRef.current
      prevDriverRestingRef.current = resting
      setDriverResting(resting)
      if (resting) {
        stopRealGps()
      } else if (wasResting === true) {
        setGpsError(null)
        void loadRoute()
      }

      const derivedLoc = toLiveLocationFromSimulator(st, routeDataRef.current)
      if (derivedLoc) {
        setLiveLocation(derivedLoc)
      }
    } catch (err) {
      const parsed = parseApiError(err)
      if (parsed.status === 404 || parsed.status === 403) {
        setSimulatorAvailable(false)
        setSimStatus(null)
      }
      // Digər arxa plan sorğu xətaları əsas ekranı pozmasın
    }
  }, [canAccess, isDriverMode, stopRealGps, loadRoute])

  // Yalnız DRIVER rejimində səhifə açılan kimi arxa plandakı backend simulyator statusunu oxu
  useEffect(() => {
    if (!canAccess || !isDriverMode) return
    void syncSimulatorStatus()
  }, [canAccess, isDriverMode, syncSimulatorStatus])

  const isSimPollingFast =
    isDriverMode &&
    (simStatus?.state === 'RUNNING' ||
      simStatus?.state === 'AUTO_PAUSED_BY_REST' ||
      simStatus?.state === 'PAUSED_AT_STOP')

  // Canlı UI polling:
  // - DRIVER rejimində simulyasiya aktivdirsə hər 2 san (əks halda 5 san)
  // - ADMIN/DISPATCHER rejimində yalnız /api/drivers/live-locations hər 5 san (simulyatora heç bir sorğu getmir)
  // Tab gizlənəndə və ya başqa səhifəyə keçəndə YALNIZ UI polling dayanır — backend simulyatoru işləməyə davam edir!
  useEffect(() => {
    if (!canAccess) return
    if (!isDriverMode && !selectedDriverId) {
      setLiveLocation(null)
      return
    }

    let cancelled = false
    let intervalId: number | null = null
    let pollTickCount = 0
    const intervalMs = isSimPollingFast ? 2000 : 5000

    const pollOnce = async () => {
      if (document.hidden || cancelled) return
      pollTickCount += 1

      if (!isDriverMode && selectedDriverId) {
        try {
          const list = await getDriverLiveLocationsApi(selectedDriverId)
          if (!cancelled) {
            const loc = list[0] ?? null
            setLiveLocation(loc)
            if (loc) {
              const locResting = Boolean(loc.resting || loc.isResting)
              setDrivers((prev) =>
                prev.map((d) => (d.id === selectedDriverId ? { ...d, isResting: locResting } : d)),
              )
              if (
                lastAdminRestingRef.current !== null &&
                lastAdminRestingRef.current !== locResting
              ) {
                lastAdminRestingRef.current = locResting
                void refreshRouteSilently()
              } else {
                lastAdminRestingRef.current = locResting
                if (pollTickCount % 2 === 0) {
                  void refreshRouteSilently()
                }
              }
            }
          }
        } catch {
          // Arxa plan polling xətası əsas ekranı pozmasın
        }
        return
      }

      // DRIVER rejimi
      if (simulatorAvailable !== false) {
        await syncSimulatorStatus()
        if (pollTickCount % 3 === 0) {
          void refreshRouteSilently()
        }
        return
      }

      // Simulyator deaktivdirsə sürücünün AETR istirahət statusunu yoxla
      try {
        const st = await getMyTachographStatusApi()
        if (cancelled) return
        const resting = Boolean(st.isResting)
        const wasResting = prevDriverRestingRef.current
        prevDriverRestingRef.current = resting
        setDriverResting(resting)
        if (resting) {
          stopRealGps()
        } else if (wasResting === true) {
          setGpsError(null)
          setGpsInfo('İstirahət bitirildi. Sürüş və canlı GPS paylaşımı yenidən aktivdir.')
          void loadRoute()
        }
      } catch {
        // Arxa plan yoxlaması əsas səhifəni pozmasın
      }
    }

    const startPolling = () => {
      if (intervalId !== null) return
      intervalId = window.setInterval(() => {
        void pollOnce()
      }, intervalMs)
    }

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId)
        intervalId = null
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        void pollOnce()
        startPolling()
      }
    }

    if (!document.hidden) {
      if (!isDriverMode) {
        void pollOnce()
      }
      startPolling()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      cancelled = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [
    canAccess,
    isDriverMode,
    selectedDriverId,
    isSimPollingFast,
    simulatorAvailable,
    syncSimulatorStatus,
    refreshRouteSilently,
    loadRoute,
    stopRealGps,
  ])

  // Səhifədən çıxanda YALNIZ real brauzer GPS izləməsini dayandır (backend simulyatorunu DAYANDIRMA!)
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current)
        watchIdRef.current = null
      }
    }
  }, [])

  const sendRealLocationUpdate = useCallback(
    async (lat: number, lng: number, speedKmh: number) => {
      try {
        const updated = await updateMyLocationApi({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          speedKmh: Math.max(0, Number(speedKmh.toFixed(1))),
        })
        setLiveLocation(updated)
        setGpsError(null)
        if (updated.resting || updated.isResting) {
          stopRealGps()
          setDriverResting(true)
          prevDriverRestingRef.current = true
        }
      } catch (err) {
        const parsed = parseApiError(err)
        if (parsed.status === 409) {
          stopRealGps()
          setDriverResting(true)
          prevDriverRestingRef.current = true
          setGpsError(
            parsed.message ||
              'Sürücü hazırda AETR istirahət rejimindədir. Hərəkətə davam etmək üçün əvvəlcə istirahəti bitirin.',
          )
        } else {
          setGpsError(parsed.message || 'Konum serverə göndərilə bilmədi.')
        }
      }
    },
    [stopRealGps],
  )

  const handleEndMyRest = async () => {
    setEndingRest(true)
    setGpsError(null)
    try {
      await endMyRestApi()
      setDriverResting(false)
      prevDriverRestingRef.current = false
      if (simStatus?.state === 'AUTO_PAUSED_BY_REST') {
        setGpsInfo(
          'İstirahət bitirildi — backend simulyatoru qaldığı nöqtədən avtomatik davam edəcək.',
        )
      } else {
        setGpsInfo('İstirahət bitirildi. Sürüş, GPS paylaşımı və simulyator yenidən aktivdir.')
      }
      await Promise.all([loadRoute(), syncSimulatorStatus()])
    } catch (err) {
      setGpsError(parseApiError(err).message)
    } finally {
      setEndingRest(false)
    }
  }

  const handleToggleRealGps = () => {
    if (driverResting) return
    if (gpsActive) {
      stopRealGps()
      setGpsInfo('Canlı GPS paylaşımı dayandırıldı.')
      return
    }

    setGpsError(null)
    setGpsInfo(null)

    if (!('geolocation' in navigator)) {
      setGpsError('Bu brauzer GPS konum xidmətini dəstəkləmir.')
      return
    }

    lastGpsSentAtRef.current = 0
    setGpsActive(true)
    setGpsInfo('GPS siqnalı gözlənilir...')

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const nowMs = Date.now()
        if (nowMs - lastGpsSentAtRef.current < 4800) {
          return
        }
        lastGpsSentAtRef.current = nowMs
        const speedMs = position.coords.speed
        const speedKmh =
          typeof speedMs === 'number' && Number.isFinite(speedMs) && speedMs >= 0
            ? speedMs * 3.6
            : 0
        setGpsInfo('Real GPS aktivdir — konum hər ~5 saniyədən bir paylaşılır.')
        void sendRealLocationUpdate(position.coords.latitude, position.coords.longitude, speedKmh)
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsError(
            'Brauzer məkan icazəsini rədd etdi. Ünvan sətrində məkan icazəsini aktiv edib yenidən cəhd edin.',
          )
          stopRealGps()
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setGpsError('GPS mövqeyi müəyyən edilə bilmədi. Cihazın konum xidmətini yoxlayın.')
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setGpsError('GPS siqnalı gözləmə müddəti bitdi. Açıq məkanda yenidən cəhd edin.')
        } else {
          setGpsError('GPS məlumatı oxunarkən xəta baş verdi.')
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      },
    )
  }

  // Yalnız DRIVER üçün Backend Demo Simulyator əməliyyatları
  const handleStartOrResumeSimulator = async () => {
    if (!isDriverMode || simActionBusy) return
    stopRealGps()
    setSimActionBusy(true)
    setGpsError(null)

    try {
      // Yalnız aralıq PICKUP dayanacaqlarını qısa pauza üçün göndər; DELIVERY dayanacaqları PAUSED_AT_STOP ilə gözləyir
      const pickupStopCoords = (routeDataRef.current?.stops ?? [])
        .filter(
          (s) =>
            s.stopType === 'PICKUP' &&
            typeof s.latitude === 'number' &&
            typeof s.longitude === 'number',
        )
        .map((s) => ({ lat: s.latitude, lng: s.longitude }))
      const isResuming = simStatus?.state === 'PAUSED' || simStatus?.state === 'PAUSED_AT_STOP'
      const nextStatus = isResuming
        ? await resumeSimulator()
        : await startSimulator({
            points: simulatorPath.map(([lat, lng]) => ({ lat, lng })),
            stopPoints: pickupStopCoords,
          })
      prevSimStateRef.current = nextStatus.state
      setSimStatus(nextStatus)
      setSimulatorAvailable(true)
      setGpsInfo(
        isResuming
          ? 'Simulyasiya növbəti dayanacağa davam etdirildi.'
          : routePath.length >= 2
            ? 'Backend marşrut simulyatoru işləyir (OSRM / yol nöqtələri üzrə, başqa səhifəyə keçsəniz də davam edəcək).'
            : 'Backend demo simulyatoru işləyir (anbar ətrafında, başqa səhifəyə keçsəniz də davam edəcək).',
      )
      const loc = toLiveLocationFromSimulator(nextStatus, routeDataRef.current)
      if (loc) setLiveLocation(loc)
    } catch (err) {
      const parsed = parseApiError(err)
      if (parsed.status === 404 || parsed.status === 403) {
        setSimulatorAvailable(false)
        setSimStatus(null)
      } else {
        setGpsError(parsed.message || 'Simulyator başladılarkən xəta baş verdi.')
      }
    } finally {
      setSimActionBusy(false)
    }
  }

  const handleOpenCompleteModal = (shipmentId: number) => {
    if (!isDriverMode || waitingActionShipmentId !== null) return
    const matchingStop = (routeDataRef.current?.stops ?? []).find(
      (s) => s.shipmentId === shipmentId && s.stopType !== 'PICKUP',
    )
    const shipmentDetail = awaitingShipments[shipmentId]
    setGpsError(null)
    setPodModalTarget({
      shipmentId,
      trackingNumber: matchingStop?.trackingNumber ?? shipmentDetail?.trackingNumber ?? null,
      destination: matchingStop?.destination ?? shipmentDetail?.destination ?? null,
      waitingStartedAt: shipmentDetail?.waitingStartedAt ?? null,
      waitingEndedAt: shipmentDetail?.waitingEndedAt ?? null,
    })
  }

  const handlePodCompleted = async (
    updated: ShipmentResponse,
    meta: { photoUploaded: boolean },
  ) => {
    const remainingAwaiting = (simStatus?.awaitingDeliveryShipmentIds ?? []).filter(
      (id) => id !== updated.id,
    )
    if (remainingAwaiting.length === 0) {
      completedViaModalRef.current = true
    }
    setPodModalTarget(null)
    setAwaitingShipments((prev) => {
      const next = { ...prev }
      delete next[updated.id]
      return next
    })
    setGpsInfo(
      meta.photoUploaded
        ? 'Çatdırılma şəkli yükləndi və çatdırılma təsdiqləndi — marşrut cari mövqedən yeniləndi, simulyator növbəti dayanacağa davam edəcək.'
        : 'Çatdırılma təsdiqləndi — marşrut cari mövqedən yeniləndi və simulyator növbəti dayanacağa davam edəcək.',
    )
    await Promise.all([loadRoute(), syncSimulatorStatus()])
  }

  const handleStartWaitingAtStop = async (shipmentId: number) => {
    if (!isDriverMode || waitingActionShipmentId !== null) return
    setWaitingActionShipmentId(shipmentId)
    setGpsError(null)
    try {
      const updated = await startWaitingApi(shipmentId)
      setAwaitingShipments((prev) => ({ ...prev, [shipmentId]: updated }))
      setWaitingNowMs(Date.now())
      setGpsInfo('Boşdayanma (gözləmə) taymeri başladıldı.')
    } catch (err) {
      setGpsError(parseApiError(err).message || 'Gözləmə taymeri başladılarkən xəta baş verdi.')
    } finally {
      setWaitingActionShipmentId(null)
    }
  }

  const handleStopWaitingAtStop = async (shipmentId: number) => {
    if (!isDriverMode || waitingActionShipmentId !== null) return
    setWaitingActionShipmentId(shipmentId)
    setGpsError(null)
    try {
      const updated = await stopWaitingApi(shipmentId)
      setAwaitingShipments((prev) => ({ ...prev, [shipmentId]: updated }))
      setGpsInfo(
        `Boşdayanma taymeri bitirildi (${updated.waitingMinutes ?? 0} dəq qeydə alındı).`,
      )
    } catch (err) {
      setGpsError(parseApiError(err).message || 'Gözləmə taymeri bitirilərkən xəta baş verdi.')
    } finally {
      setWaitingActionShipmentId(null)
    }
  }

  const handlePauseSimulator = async () => {
    if (!isDriverMode || simActionBusy) return
    setSimActionBusy(true)
    setGpsError(null)
    try {
      const nextStatus = await pauseSimulator()
      prevSimStateRef.current = nextStatus.state
      setSimStatus(nextStatus)
      setGpsInfo('Simulyasiya fasiləyə alındı (manual fasilə).')
    } catch (err) {
      setGpsError(parseApiError(err).message)
    } finally {
      setSimActionBusy(false)
    }
  }

  const handleResetSimulator = async () => {
    if (!isDriverMode || simActionBusy) return
    setSimActionBusy(true)
    setGpsError(null)
    try {
      const nextStatus = await resetSimulator()
      prevSimStateRef.current = nextStatus.state
      setSimStatus(nextStatus)
      setGpsInfo('Simulyasiya sıfırlandı.')
    } catch (err) {
      setGpsError(parseApiError(err).message)
    } finally {
      setSimActionBusy(false)
    }
  }

  // PAUSED_AT_STOP zamanı gözləyən yüklərin boşdayanma (waiting) vəziyyətini çək
  const awaitingDeliveryIdsKey =
    isDriverMode && simStatus?.state === 'PAUSED_AT_STOP'
      ? (simStatus.awaitingDeliveryShipmentIds ?? []).join(',')
      : ''

  useEffect(() => {
    if (!awaitingDeliveryIdsKey) {
      setAwaitingShipments({})
      return
    }
    const ids = awaitingDeliveryIdsKey
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)
    if (ids.length === 0) return

    let cancelled = false
    Promise.all(ids.map((id) => getShipmentByIdApi(id).catch(() => null))).then((results) => {
      if (cancelled) return
      const next: Record<number, ShipmentResponse> = {}
      results.forEach((sh) => {
        if (sh) next[sh.id] = sh
      })
      setAwaitingShipments(next)
    })
    return () => {
      cancelled = true
    }
  }, [awaitingDeliveryIdsKey])

  // Aktiv boşdayanma taymeri varsa hər saniyə canlı dəqiqə/saniyəni yenilə
  const hasActiveAwaitingTimer = useMemo(() => {
    if (!awaitingDeliveryIdsKey) return false
    return Object.values(awaitingShipments).some(
      (sh) => Boolean(sh.waitingStartedAt && !sh.waitingEndedAt),
    )
  }, [awaitingDeliveryIdsKey, awaitingShipments])

  useEffect(() => {
    if (!hasActiveAwaitingTimer) return
    setWaitingNowMs(Date.now())
    const timer = window.setInterval(() => setWaitingNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasActiveAwaitingTimer])

  const handleDriverChange = (newId: number) => {
    setSelectedDriverId(newId)
    setLiveLocation(null)
    setSimStatus(null)
    setGpsError(null)
    setGpsInfo(null)
    setSearchParams({ driverId: String(newId) }, { replace: true })
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 bg-white p-6 text-center dark:border-[#1F2937] dark:bg-[#111827]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
            {isDriverMode
              ? 'Bu səhifə yalnız Sürücü hesabı üçündür'
              : 'Bu bölmə yalnız Admin və Dispetçer üçündür'}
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

  const stops = routeData?.stops ?? []
  const unroutable = routeData?.unroutableShipments ?? []
  const selectedDriverMeta = !isDriverMode
    ? drivers.find((d) => d.id === selectedDriverId)
    : undefined
  const effectiveIsResting = isDriverMode
    ? Boolean(simStatus?.driverResting ?? driverResting)
    : Boolean(
        liveLocation?.resting ??
          liveLocation?.isResting ??
          routeData?.resting ??
          selectedDriverMeta?.isResting,
      )

  const simState = simStatus?.state ?? 'IDLE'
  const simCurrentIndex = simStatus?.currentIndex ?? 0
  const simTotalPoints = simStatus?.totalPoints ?? 0
  const isAutoPausedByRest = isDriverMode && simState === 'AUTO_PAUSED_BY_REST'
  const isPausedAtStop = isDriverMode && simState === 'PAUSED_AT_STOP'
  const awaitingDeliveryIds = simStatus?.awaitingDeliveryShipmentIds ?? []
  const pausedAtStopLabel = simStatus?.pausedAtStopLabel || 'Təyinat məntəqəsi'
  const showSimulatorControls = isDriverMode && simulatorAvailable === true

  return (
    <div className="space-y-4">
      {/* Üst başlıq və sürücü seçici */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isDriverMode ? 'Mənim Optimal Marşrutum' : 'Optimal Marşrut və Canlı İzləmə'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {routeData ? (
              <>
                {routeData.driverFullName} (
                <span className="font-mono font-semibold">{routeData.vehiclePlate}</span>) ·{' '}
                {routeData.startSource === 'CURRENT_LOCATION'
                  ? 'Cari canlı GPS mövqeyindən qalan dayanacaqlara optimal marşrut'
                  : routeData.startSource === 'ORIGIN_PICKUP'
                    ? `${effectiveStartPoint?.name || 'Yükləmə nöqtəsi'} başlanğıcından ən optimal yükləmə/boşaltma ardıcıllığı`
                    : 'Anbardan başlayaraq ən optimal çatdırılma ardıcıllığı'}
              </>
            ) : (
              'Aktiv (SCHEDULED / ON_ROUTE) yüklər üzrə ardıcıl marşrut planlaması və canlı GPS'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDriverMode && (
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-slate-400" />
              <select
                value={selectedDriverId ?? ''}
                disabled={driversLoading || drivers.length === 0}
                onChange={(e) => handleDriverChange(Number(e.target.value))}
                className="min-w-[230px] rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                {drivers.length === 0 ? (
                  <option value="">
                    {driversLoading ? 'Sürücülər yüklənir...' : 'Sürücü tapılmadı'}
                  </option>
                ) : (
                  drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.firstName} {d.lastName} ({d.vehiclePlate})
                      {d.isResting ? ' — (İstirahətdə)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              void loadRoute()
              if (isDriverMode && simulatorAvailable !== false) {
                void syncSimulatorStatus()
              }
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>
        </div>
      </div>

      <ErrorAlert error={error} />

      {/* Sürücü AETR İstirahət Rejimi Xəbərdarlıq Banneri */}
      {isDriverMode && effectiveIsResting && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800/80 dark:bg-amber-950/50">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-amber-200/80 text-amber-800 dark:bg-amber-900/70 dark:text-amber-300">
              <Coffee className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                Hazırda AETR istirahət rejimindəsiniz. Sürüş və simulyasiya bloklanıb.
              </p>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200/90">
                {isAutoPausedByRest
                  ? `İstirahət səbəbilə fasilədədir (Nöqtə ${simCurrentIndex} / ${simTotalPoints}) — istirahət bitəndə avtomatik davam edəcək.`
                  : 'Yükləriniz və marşrut xətti xəritədə görünməyə davam edir. Hərəkətə davam etmək üçün istirahəti bitirin.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={endingRest}
            onClick={() => void handleEndMyRest()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {endingRest ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            İstirahəti Bitir
          </button>
        </div>
      )}

      {/* Təyinat Dayanacağında Boşaltma Gözləmə Banneri (PAUSED_AT_STOP) */}
      {isPausedAtStop && (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3.5 dark:border-emerald-800/80 dark:bg-emerald-950/45">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-emerald-600 text-white">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                  Təyinat məntəqəsinə çatdı ({pausedAtStopLabel}) — boşaltma gözlənilir.
                </p>
                <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-200/90">
                  Çatdırılma təsdiqlənəndə növbəti dayanacağa avtomatik davam edəcək.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={simActionBusy || effectiveIsResting}
              onClick={() => void handleStartOrResumeSimulator()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded border border-emerald-400 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-[#111827] dark:text-emerald-200 dark:hover:bg-emerald-900/50"
            >
              {simActionBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Davam Et (Ötür)
            </button>
          </div>

          {awaitingDeliveryIds.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-emerald-200 pt-2.5 dark:border-emerald-800/70">
              {awaitingDeliveryIds.map((shId) => {
                const matchingStop = stops.find(
                  (s) => s.shipmentId === shId && s.stopType !== 'PICKUP',
                )
                const shipmentDetail = awaitingShipments[shId]
                const isWaitingActive = Boolean(
                  shipmentDetail?.waitingStartedAt && !shipmentDetail?.waitingEndedAt,
                )
                const hasCompletedWaiting = Boolean(
                  shipmentDetail?.waitingStartedAt && shipmentDetail?.waitingEndedAt,
                )
                const isWaitingBusy = waitingActionShipmentId === shId
                return (
                  <div
                    key={shId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-200/90 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#111827]"
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {matchingStop?.trackingNumber ??
                          shipmentDetail?.trackingNumber ??
                          `Yük #${shId}`}
                      </span>
                      {(matchingStop?.destination || shipmentDetail?.destination) && (
                        <span className="text-slate-600 dark:text-slate-300">
                          {matchingStop?.destination ?? shipmentDetail?.destination}
                        </span>
                      )}
                      {isWaitingActive && shipmentDetail?.waitingStartedAt && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 tabular-nums ring-1 ring-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-700/80">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-600 dark:bg-amber-400" />
                          Gözləmə: {formatLiveWaitingElapsed(shipmentDetail.waitingStartedAt, waitingNowMs)}
                        </span>
                      )}
                      {!isWaitingActive && hasCompletedWaiting && (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                          <Timer className="h-3 w-3" />
                          Gözləmə qeydə alınıb: {shipmentDetail?.waitingMinutes ?? 0} dəq
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isWaitingActive ? (
                        <button
                          type="button"
                          disabled={waitingActionShipmentId !== null || podModalTarget !== null}
                          onClick={() => void handleStopWaitingAtStop(shId)}
                          className="inline-flex items-center gap-1.5 rounded bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                        >
                          {isWaitingBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Square className="h-3 w-3 fill-current" />
                          )}
                          Gözləməni Bitir
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={waitingActionShipmentId !== null || podModalTarget !== null}
                          onClick={() => void handleStartWaitingAtStop(shId)}
                          className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-60"
                        >
                          {isWaitingBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Timer className="h-3.5 w-3.5" />
                          )}
                          Gözləməni Başlat
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={podModalTarget !== null || waitingActionShipmentId !== null}
                        onClick={() => handleOpenCompleteModal(shId)}
                        className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Çatdırılmanı Tamamla
                      </button>

                      <Link
                        to={`/shipments/${shId}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Yükə Keç
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Canlı GPS Status Paneli + Backend Demo Simulyator İdarəetmə Paneli */}
      {routeData && (
        <div className="rounded-md border border-slate-200 bg-white p-3.5 dark:border-[#1F2937] dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Sol: Canlı status nişanı + sürət */}
            <div className="flex flex-wrap items-center gap-2">
              {effectiveIsResting ? (
                <span className="inline-flex items-center gap-1.5 rounded bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 ring-1 ring-amber-300 ring-inset dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800">
                  <Coffee className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                  İstirahətdədir (AETR Fasiləsi)
                </span>
              ) : liveLocation?.status === 'ONLINE' ? (
                <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 ring-inset dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  Canlı — {formatElapsedTime(liveLocation.secondsSinceLastUpdate)}
                </span>
              ) : liveLocation?.status === 'STALE' ? (
                <span className="inline-flex items-center gap-1.5 rounded bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-300 ring-inset dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  GPS siqnalı köhnəlib ({formatElapsedTime(liveLocation.secondsSinceLastUpdate)})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  GPS siqnalı yoxdur
                </span>
              )}

              {!effectiveIsResting &&
                liveLocation?.currentSpeedKmh != null &&
                liveLocation.status !== 'OFFLINE' && (
                  <span className="inline-flex items-center gap-1.5 rounded bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 tabular-nums dark:bg-blue-950/60 dark:text-blue-300">
                    <Gauge className="h-3.5 w-3.5" />
                    {liveLocation.currentSpeedKmh.toFixed(0)} km/saat
                  </span>
                )}

              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {isSimPollingFast ? 'Hər 2 san yenilənir' : 'Hər 5 san yenilənir'}
              </span>
            </div>

            {autoFollow && (
              <span className="inline-flex items-center gap-1.5 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800/70">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                Xəritə maşına kilidlidir
              </span>
            )}
          </div>

          {/* Yalnız Sürücü üçün: Real GPS + Backend Demo Simulyator (Admin/Dispetçerdə tam gizlidir) */}
          {isDriverMode && (
            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* 1. Real GPS */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={effectiveIsResting && !gpsActive}
                    onClick={handleToggleRealGps}
                    className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      gpsActive
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {gpsActive ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" />
                        Canlı GPS-i Dayandır
                      </>
                    ) : (
                      <>
                        <Radio className="h-3.5 w-3.5" />
                        Canlı GPS-i Başlat
                      </>
                    )}
                  </button>
                </div>

                {/* 2. Backend Demo Simulyatoru (app.demo-simulator.enabled=false olduqda tam gizlənir) */}
                {showSimulatorControls && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Demo Simulyator (Server):
                    </span>

                    {simState !== 'RUNNING' ? (
                      <button
                        type="button"
                        disabled={
                          effectiveIsResting || simActionBusy || isAutoPausedByRest
                        }
                        onClick={() => void handleStartOrResumeSimulator()}
                        className="inline-flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {simActionBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {simState === 'PAUSED_AT_STOP'
                          ? 'Davam Et (Ötür)'
                          : simState === 'PAUSED'
                            ? 'Davam Et'
                            : simState === 'COMPLETED'
                              ? 'Yenidən Başlat'
                              : 'Simulyasiyanı Başlat'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={simActionBusy}
                        onClick={() => void handlePauseSimulator()}
                        className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
                      >
                        {simActionBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Pause className="h-3.5 w-3.5" />
                        )}
                        Fasilə
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleResetSimulator()}
                      disabled={simActionBusy || (simState === 'IDLE' && simCurrentIndex === 0)}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Sıfırla
                    </button>

                    {simTotalPoints > 0 && (
                      <span className="rounded bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 tabular-nums dark:bg-indigo-950/60 dark:text-indigo-300">
                        Nöqtə {Math.min(simCurrentIndex, simTotalPoints)} / {simTotalPoints}
                      </span>
                    )}

                    {simState === 'RUNNING' && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                        Arxa planda işləyir
                      </span>
                    )}

                    {simState === 'COMPLETED' && (
                      <span className="rounded bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        Son dayanacağa çatdı
                      </span>
                    )}

                    {isPausedAtStop && (
                      <span className="rounded bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300">
                        Boşaltma gözlənilir ({pausedAtStopLabel})
                      </span>
                    )}

                    {isAutoPausedByRest && (
                      <span className="rounded bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-300">
                        İstirahət səbəbilə fasilədədir (Nöqtə {simCurrentIndex} / {simTotalPoints})
                        — istirahət bitəndə avtomatik davam edəcək
                      </span>
                    )}
                  </div>
                )}
              </div>

              {gpsError && (
                <div className="flex items-start gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{gpsError}</span>
                </div>
              )}

              {gpsInfo && !gpsError && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{gpsInfo}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Xülasə KPI Kartları */}
      {routeData && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-slate-200 bg-white p-3.5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>
                {routeData.startSource === 'CURRENT_LOCATION'
                  ? 'Başlanğıc (Cari Mövqe)'
                  : routeData.startSource === 'ORIGIN_PICKUP'
                    ? 'Başlanğıc (Yükləmə)'
                    : 'Çıxış Anbarı'}
              </span>
              {routeData.startSource === 'CURRENT_LOCATION' ? (
                <Navigation className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              ) : routeData.startSource === 'ORIGIN_PICKUP' ? (
                <MapPin className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Warehouse className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              )}
            </div>
            <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
              {effectiveStartPoint?.name ||
                (routeData.startSource === 'CURRENT_LOCATION'
                  ? 'Cari Mövqe (Canlı GPS)'
                  : routeData.startSource === 'ORIGIN_PICKUP'
                    ? 'Yükləmə Nöqtəsi'
                    : 'Şirkət Anbarı')}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {effectiveStartPoint
                ? `${effectiveStartPoint.latitude.toFixed(4)}, ${effectiveStartPoint.longitude.toFixed(4)}`
                : '—'}
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-3.5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Ümumi Dayanacaq</span>
              <MapPin className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {routeData.totalStops}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {unroutable.length > 0
                ? `+ ${unroutable.length} koordinatsız yük`
                : 'Bütün aktiv yüklər xəritədədir'}
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-3.5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Ümumi Marşrut Məsafəsi</span>
              <Route className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {osrmMetrics.source === 'osrm' && osrmMetrics.distanceKm != null
                ? `${osrmMetrics.distanceKm.toFixed(1)} km`
                : `${routeData.totalRouteDistanceKm.toFixed(1)} km`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {osrmMetrics.source === 'osrm'
                ? `OSRM real yol · Backend təxmini: ${routeData.totalRouteDistanceKm.toFixed(1)} km`
                : `Yol əmsalı: ×${routeData.roadFactor}`}
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-3.5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Təxmini Sürüş Müddəti</span>
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {osrmMetrics.source === 'osrm' && osrmMetrics.durationMinutes != null
                ? `${osrmMetrics.durationMinutes} dəq`
                : `${routeData.estimatedTotalMinutes} dəq`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {osrmMetrics.loading
                ? 'OSRM real yol hesablanır...'
                : osrmMetrics.source === 'osrm'
                  ? 'OSRM avtomobil yolu üzrə'
                  : osrmMetrics.source === 'fallback'
                    ? 'Düz xətt rejimi (OSRM cavab vermədi)'
                    : 'Sistem təxmini'}
            </p>
          </div>
        </div>
      )}

      {/* Koordinatsız yüklər xəbərdarlığı */}
      {unroutable.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800/80 dark:bg-amber-950/40">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Xəritəyə əlavə edilə bilməyən yüklər ({unroutable.length})
              </h3>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200/85">
                Aşağıdakı aktiv yüklərin koordinatları (enlik/uzunluq) daxil edilmədiyi üçün marşrut
                ardıcıllığına salınmayıb. Yükü redaktə edib xəritədən konum seçə bilərsiniz:
              </p>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {unroutable.map((u) => (
                  <div
                    key={u.shipmentId}
                    className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-white px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-[#111827]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-bold text-slate-900 dark:text-slate-100">
                        {u.trackingNumber}
                      </p>
                      <p className="truncate text-slate-600 dark:text-slate-300">{u.destination}</p>
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">{u.reason}</p>
                    </div>
                    <Link
                      to={`/shipments/${u.shipmentId}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-2 py-1 font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-200 dark:hover:bg-amber-900"
                    >
                      Bax
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Əsas 2 sütunlu xəritə + dayanacaqlar siyahısı */}
      {loading && !routeData ? (
        <div className="flex min-h-[380px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 bg-white dark:border-[#1F2937] dark:bg-[#111827]">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">Optimal marşrut hesablanır...</p>
        </div>
      ) : !routeData ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-md border border-slate-200 bg-white px-6 text-center dark:border-[#1F2937] dark:bg-[#111827]">
          <Navigation className="h-10 w-10 text-slate-300 dark:text-slate-600" />
          <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
            Marşrut məlumatı yoxdur
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isDriverMode
              ? 'Hazırda sizə təyin edilmiş aktiv (SCHEDULED / ON_ROUTE) yük yoxdur.'
              : 'Marşrutu görmək üçün yuxarıdan bir sürücü seçin.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Sol 7 sütun: Xəritə */}
          <div className="space-y-2 lg:col-span-7">
            <OptimizedRouteMap
              warehouse={effectiveStartPoint}
              startSource={routeData.startSource}
              stops={stops}
              selectedStopId={selectedStopId}
              liveLocation={liveLocation}
              isResting={effectiveIsResting}
              autoFollow={autoFollow}
              onAutoFollowChange={setAutoFollow}
              onSelectStop={setSelectedStopId}
              onOsrmMetricsChange={setOsrmMetrics}
              onRoutePathReady={setRoutePath}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Canlı Maşın
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-700" />
                  Yükləmə (Pickup)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-900 dark:bg-slate-200" />
                  {routeData.startSource === 'ORIGIN_PICKUP' ? 'Başlanğıc' : 'Anbar'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Təcili
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
                  Yüksək
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                  Boşaltma (Normal)
                </span>
              </div>
              {osrmMetrics.source === 'fallback' && (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Qırıq xətt: OSRM xidməti cavab vermədiyi üçün birbaşa xətt göstərilir
                </span>
              )}
            </div>
          </div>

          {/* Sağ 5 sütun: Ardıcıl dayanacaqlar siyahısı */}
          <div className="flex flex-col rounded-md border border-slate-200 bg-white lg:col-span-5 dark:border-[#1F2937] dark:bg-[#111827]">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#1F2937]">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase dark:text-slate-100">
                  Ardıcıl Dayanacaqlar
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Xəritədə görmək üçün dayanacağa klikləyin
                </p>
              </div>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 tabular-nums dark:bg-blue-950/60 dark:text-blue-300">
                {stops.length} dayanacaq
              </span>
            </div>

            {stops.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <Package className="h-9 w-9 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Xəritəlik aktiv dayanacaq yoxdur
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Sürücüyə koordinatlı yük təyin edildikdə optimal ardıcıllıq burada çıxacaq.
                </p>
              </div>
            ) : (
              <ol className="max-h-[440px] space-y-1.5 overflow-y-auto p-2.5">
                {stops.map((stop) => {
                  const isSelected = stop.stopOrder === selectedStopId
                  const isPickup = stop.stopType === 'PICKUP'
                  const priorityCode = stop.priority || 'NORMAL'
                  const priorityStyle =
                    PRIORITY_BADGE_STYLES[priorityCode] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'
                  const statusStyle =
                    STATUS_BADGE_STYLES[stop.status] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'

                  return (
                    <li key={`${stop.stopOrder}-${stop.shipmentId}`}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedStopId(stop.stopOrder)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedStopId(stop.stopOrder)
                          }
                        }}
                        className={`cursor-pointer rounded border p-3 transition ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50/60 ring-1 ring-blue-500 dark:border-blue-500 dark:bg-blue-950/35'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`flex h-6 w-6 shrink-0 items-center justify-center text-[11px] font-extrabold text-white tabular-nums ${
                              isPickup ? 'rounded bg-emerald-600' : 'rounded-full bg-blue-600'
                            }`}
                          >
                            {stop.stopOrder}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <Link
                                  to={`/shipments/${stop.shipmentId}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="font-mono text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
                                >
                                  {stop.trackingNumber}
                                </Link>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset ${
                                    isPickup
                                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70'
                                      : 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800/70'
                                  }`}
                                >
                                  {isPickup ? 'Yükləmə' : 'Boşaltma'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                                >
                                  {stop.priorityDisplayName || priorityCode}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${statusStyle}`}
                                >
                                  {stop.statusDisplayName || getStatusLabel(stop.status)}
                                </span>
                              </div>
                            </div>

                            <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                              {stop.destination}
                            </p>
                            {stop.customerCompanyName && (
                              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                Müştəri: {stop.customerCompanyName}
                                {stop.weight != null ? ` · ${stop.weight} kq` : ''}
                              </p>
                            )}

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                              <span>
                                Mərhələ:{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {stop.legDistanceKm.toFixed(2)} km
                                </strong>
                              </span>
                              <span>
                                Cəmi:{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {stop.cumulativeDistanceKm.toFixed(2)} km
                                </strong>
                              </span>
                              {(stop.timeWindowStart || stop.timeWindowEnd) && (
                                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                  <Clock className="h-3 w-3" />
                                  {formatTimeShort(stop.timeWindowStart)}–
                                  {formatTimeShort(stop.timeWindowEnd)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </div>
      )}

      {/* Ortaq Çatdırılma Tamamlama (POD) Modalı */}
      <CompleteDeliveryModal
        open={podModalTarget !== null}
        shipmentId={podModalTarget?.shipmentId ?? null}
        trackingNumber={podModalTarget?.trackingNumber}
        destination={podModalTarget?.destination}
        waitingStartedAt={
          podModalTarget
            ? (awaitingShipments[podModalTarget.shipmentId]?.waitingStartedAt ??
              podModalTarget.waitingStartedAt)
            : null
        }
        waitingEndedAt={
          podModalTarget
            ? (awaitingShipments[podModalTarget.shipmentId]?.waitingEndedAt ??
              podModalTarget.waitingEndedAt)
            : null
        }
        onClose={() => setPodModalTarget(null)}
        onCompleted={(updated, meta) => {
          void handlePodCompleted(updated, meta)
        }}
      />
    </div>
  )
}
