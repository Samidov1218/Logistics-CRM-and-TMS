import {
  AlertTriangle,
  Clock,
  Coffee,
  Crosshair,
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
  Truck,
  Warehouse,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getDriverLiveLocationsApi,
  getDriverOptimizedRouteApi,
  getDriversApi,
  getMyOptimizedRouteApi,
  updateMyLocationApi,
} from '../api/driversApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { endMyRestApi, getMyTachographStatusApi } from '../api/tachographApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { OptimizedRouteMap } from '../components/OptimizedRouteMap'
import type { OsrmMetrics } from '../components/OptimizedRouteMap'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  DriverLiveLocation,
  DriverResponse,
  OptimizedRouteResponse,
} from '../types/api'
import {
  PRIORITY_BADGE_STYLES,
  STATUS_BADGE_STYLES,
  formatTimeShort,
} from '../utils/shipmentStyles'

interface OptimizedRoutePageProps {
  mode: 'admin' | 'driver'
}

function formatElapsedTime(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return 'indi'
  if (seconds < 5) return 'indi'
  if (seconds < 60) return `${seconds} san əvvəl`
  const mins = Math.floor(seconds / 60)
  if (mins < 60) return `${mins} dəq əvvəl`
  const hours = Math.floor(mins / 60)
  return `${hours} saat əvvəl`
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null)
  const [osrmMetrics, setOsrmMetrics] = useState<OsrmMetrics>({
    source: 'none',
    distanceKm: null,
    durationMinutes: null,
    loading: false,
  })

  // Canlı GPS izləmə və auto-follow
  const [liveLocation, setLiveLocation] = useState<DriverLiveLocation | null>(null)
  const [autoFollow, setAutoFollow] = useState(false)

  // Sürücü: Real GPS paylaşımı və OSRM Marşrut Simulyatoru
  const [routePath, setRoutePath] = useState<Array<[number, number]>>([])
  const [gpsActive, setGpsActive] = useState(false)
  const [gpsError, setGpsError] = useState<string | null>(null)
  const [gpsInfo, setGpsInfo] = useState<string | null>(null)
  const watchIdRef = useRef<number | null>(null)
  const lastGpsSentAtRef = useRef<number>(0)

  const [simState, setSimState] = useState<'idle' | 'running' | 'paused'>('idle')
  const simStateRef = useRef<'idle' | 'running' | 'paused'>('idle')
  const [simIndex, setSimIndex] = useState(0)
  const simIndexRef = useRef(0)
  const simIntervalRef = useRef<number | null>(null)
  const [autoPausedByRest, setAutoPausedByRest] = useState(false)
  const autoPausedByRestRef = useRef(false)
  const lastRouteSignatureRef = useRef<string | null>(null)

  // AETR İstirahət statusu (həm sürücü kilidi, həm də admin xəritə statusu üçün)
  const [driverResting, setDriverResting] = useState(false)
  const prevDriverRestingRef = useRef<boolean | null>(null)
  const [endingRest, setEndingRest] = useState(false)
  const lastAdminRestingRef = useRef<boolean | null>(null)
  const pauseMovementForRestRef = useRef<() => void>(() => {})
  const autoResumeSimRef = useRef<() => void>(() => {})

  const updateSimState = useCallback((next: 'idle' | 'running' | 'paused') => {
    simStateRef.current = next
    setSimState(next)
  }, [])

  const updateAutoPausedByRest = useCallback((next: boolean) => {
    autoPausedByRestRef.current = next
    setAutoPausedByRest(next)
  }, [])

  const simulatorPath = useMemo<Array<[number, number]>>(() => {
    if (routePath.length >= 2) {
      return routePath
    }
    const baseLat = routeData?.startWarehouse?.latitude ?? 40.4093
    const baseLng = routeData?.startWarehouse?.longitude ?? 49.8671
    return buildFallbackDemoLoop(baseLat, baseLng)
  }, [routePath, routeData?.startWarehouse])

  const simulatorPathRef = useRef<Array<[number, number]>>(simulatorPath)
  simulatorPathRef.current = simulatorPath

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

      // Yalnız marşrutun dayanacaqları həqiqətən dəyişdikdə simIndex-i 0-a sıfırla
      const nextSignature = data.stops
        .map((s) => `${s.shipmentId}:${s.latitude}:${s.longitude}`)
        .join('|')
      if (
        lastRouteSignatureRef.current !== null &&
        lastRouteSignatureRef.current !== nextSignature
      ) {
        simIndexRef.current = 0
        setSimIndex(0)
      }
      lastRouteSignatureRef.current = nextSignature

      if (isDriverMode) {
        const resting = Boolean(data.resting)
        const wasResting = prevDriverRestingRef.current
        prevDriverRestingRef.current = resting
        setDriverResting(resting)
        if (resting) {
          pauseMovementForRestRef.current()
        } else if (wasResting === true && autoPausedByRestRef.current) {
          autoResumeSimRef.current()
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
  }, [canAccess, isDriverMode, selectedDriverId])

  useEffect(() => {
    void loadRoute()
  }, [loadRoute])

  // Admin / Dispetçer: seçilmiş sürücünün canlı konumunu hər 5 saniyədən bir polling et (tab gizlənəndə dayanır)
  useEffect(() => {
    if (isDriverMode || !canAccess || !selectedDriverId) {
      if (!isDriverMode) setLiveLocation(null)
      return
    }

    let cancelled = false
    let intervalId: number | null = null

    const fetchLiveLocation = async () => {
      if (document.hidden || cancelled) return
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
            if (lastAdminRestingRef.current !== null && lastAdminRestingRef.current !== locResting) {
              lastAdminRestingRef.current = locResting
              void loadRoute()
            } else {
              lastAdminRestingRef.current = locResting
            }
          }
        }
      } catch {
        // Arxa plan polling xətası əsas ekranı pozmasın
      }
    }

    const startPolling = () => {
      if (intervalId !== null) return
      intervalId = window.setInterval(() => {
        void fetchLiveLocation()
      }, 5000)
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
        void fetchLiveLocation()
        startPolling()
      }
    }

    if (!document.hidden) {
      void fetchLiveLocation()
      startPolling()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      cancelled = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isDriverMode, canAccess, selectedDriverId, loadRoute])

  // Sürücü: Real GPS və Simulyatorun təmiz dayandırılması
  const stopRealGps = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    setGpsActive(false)
  }, [])

  const clearSimulatorInterval = useCallback(() => {
    if (simIntervalRef.current !== null) {
      window.clearInterval(simIntervalRef.current)
      simIntervalRef.current = null
    }
  }, [])

  const pauseMovementForRest = useCallback(
    (message?: string, rollbackLastSimStep = false) => {
      const wasSimRunning =
        simStateRef.current === 'running' || simIntervalRef.current !== null
      clearSimulatorInterval()
      stopRealGps()
      setDriverResting(true)
      prevDriverRestingRef.current = true

      if (wasSimRunning) {
        if (rollbackLastSimStep && simIndexRef.current > 0) {
          simIndexRef.current -= 1
          setSimIndex(simIndexRef.current)
        }
        updateSimState('paused')
        updateAutoPausedByRest(true)
        const totalPts = simulatorPathRef.current.length
        const currentPt = Math.min(simIndexRef.current, totalPts)
        setGpsInfo(
          `İstirahət səbəbilə fasilədədir (Nöqtə ${currentPt} / ${totalPts}) — istirahət bitəndə avtomatik davam edəcək.`,
        )
      } else {
        setGpsInfo(null)
      }

      if (message) {
        setGpsError(message)
      }
    },
    [clearSimulatorInterval, stopRealGps, updateSimState, updateAutoPausedByRest],
  )

  const sendLocationUpdate = useCallback(
    async (lat: number, lng: number, speedKmh: number, fromSimulator = false) => {
      try {
        const updated = await updateMyLocationApi({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          speedKmh: Math.max(0, Number(speedKmh.toFixed(1))),
        })
        setLiveLocation(updated)
        setGpsError(null)
        if (updated.resting || updated.isResting) {
          pauseMovementForRest(undefined, fromSimulator)
        }
      } catch (err) {
        const parsed = parseApiError(err)
        if (parsed.status === 409) {
          pauseMovementForRest(
            parsed.message ||
              'Sürücü hazırda AETR istirahət rejimindədir. Hərəkətə davam etmək üçün əvvəlcə istirahəti bitirin.',
            fromSimulator,
          )
        } else {
          setGpsError(parsed.message || 'Konum serverə göndərilə bilmədi.')
        }
      }
    },
    [pauseMovementForRest],
  )

  const stepSimulatorOnce = useCallback(() => {
    const path = simulatorPathRef.current
    if (path.length === 0) return

    const idx = simIndexRef.current
    if (idx >= path.length) {
      clearSimulatorInterval()
      updateSimState('idle')
      updateAutoPausedByRest(false)
      setGpsInfo('Simulyasiya marşrutun son nöqtəsinə çatdı!')
      return
    }

    const [lat, lng] = path[idx]
    const speedKmh = 45 + ((idx * 5) % 16) // 45–60 km/saat arası real sürət
    void sendLocationUpdate(lat, lng, speedKmh, true)

    const nextIdx = idx + 1
    simIndexRef.current = nextIdx
    setSimIndex(nextIdx)

    if (nextIdx >= path.length) {
      clearSimulatorInterval()
      updateSimState('idle')
      updateAutoPausedByRest(false)
      setGpsInfo('Simulyasiya son dayanacağa çatdı!')
    }
  }, [clearSimulatorInterval, sendLocationUpdate, updateSimState, updateAutoPausedByRest])

  const startSimulatorEngine = useCallback(
    (bypassRestCheck = false, autoResumed = false) => {
      if (!bypassRestCheck && driverResting) return
      // Real GPS aktivdirsə dayandır
      stopRealGps()
      setGpsError(null)

      const path = simulatorPathRef.current
      if (path.length === 0) {
        setGpsError('Simulyasiya üçün marşrut nöqtələri tapılmadı.')
        return
      }

      if (simIndexRef.current >= path.length) {
        simIndexRef.current = 0
        setSimIndex(0)
      }

      updateAutoPausedByRest(false)
      updateSimState('running')
      setGpsInfo(
        autoResumed
          ? `İstirahət bitdi — simulyator qaldığı nöqtədən (${Math.min(simIndexRef.current + 1, path.length)} / ${path.length}) avtomatik davam edir.`
          : routePath.length >= 2
            ? 'Marşrut simulyatoru aktivdir (real OSRM / yol nöqtələri üzrə, hər 2 san).'
            : 'Demo dövrə simulyatoru aktivdir (anbar ətrafında, hər 2 san).',
      )

      stepSimulatorOnce()
      clearSimulatorInterval()
      simIntervalRef.current = window.setInterval(() => {
        stepSimulatorOnce()
      }, 2000)
    },
    [
      driverResting,
      stopRealGps,
      updateAutoPausedByRest,
      updateSimState,
      routePath.length,
      stepSimulatorOnce,
      clearSimulatorInterval,
    ],
  )

  // Ref-ləri loadRoute daxilində təhlükəsiz istifadə üçün sinxronlaşdır
  useEffect(() => {
    pauseMovementForRestRef.current = () => {
      pauseMovementForRest()
    }
    autoResumeSimRef.current = () => {
      updateAutoPausedByRest(false)
      startSimulatorEngine(true, true)
    }
  }, [pauseMovementForRest, updateAutoPausedByRest, startSimulatorEngine])

  // Sürücü rejimi: Yüngül AETR istirahət statusu polling-i (Admin istirahət başladarsa fasiləyə alsın, bitirərsə qaldığı yerdən davam etdirsin)
  useEffect(() => {
    if (!isDriverMode || !canAccess) return

    let cancelled = false
    let intervalId: number | null = null

    const checkMyRestStatus = async () => {
      if (document.hidden || cancelled) return
      try {
        const st = await getMyTachographStatusApi()
        if (cancelled) return
        const resting = Boolean(st.isResting)
        const wasResting = prevDriverRestingRef.current
        prevDriverRestingRef.current = resting
        setDriverResting(resting)

        if (resting) {
          pauseMovementForRest()
        } else if (wasResting === true) {
          // Admin paneldən istirahət bitirildi -> marşrutu yenilə və əgər avtomatik fasilədə idisə davam etdir
          setGpsError(null)
          if (autoPausedByRestRef.current) {
            updateAutoPausedByRest(false)
            startSimulatorEngine(true, true)
          } else {
            setGpsInfo('İstirahət bitirildi. Sürüş, GPS paylaşımı və simulyator yenidən aktivdir.')
          }
          void loadRoute()
        }
      } catch {
        // Arxa plan yoxlaması əsas səhifəni pozmasın
      }
    }

    const startPolling = () => {
      if (intervalId !== null) return
      intervalId = window.setInterval(() => {
        void checkMyRestStatus()
      }, 5000)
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
        void checkMyRestStatus()
        startPolling()
      }
    }

    if (!document.hidden) {
      void checkMyRestStatus()
      startPolling()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      cancelled = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [
    isDriverMode,
    canAccess,
    pauseMovementForRest,
    updateAutoPausedByRest,
    startSimulatorEngine,
    loadRoute,
  ])

  // Səhifədən çıxanda GPS və simulyatoru təmiz dayandır
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current)
        watchIdRef.current = null
      }
      if (simIntervalRef.current !== null) {
        window.clearInterval(simIntervalRef.current)
        simIntervalRef.current = null
      }
    }
  }, [])

  const handleEndMyRest = async () => {
    setEndingRest(true)
    setGpsError(null)
    try {
      await endMyRestApi()
      setDriverResting(false)
      prevDriverRestingRef.current = false
      const shouldAutoResume = autoPausedByRestRef.current
      if (shouldAutoResume) {
        updateAutoPausedByRest(false)
        startSimulatorEngine(true, true)
      } else {
        setGpsInfo('İstirahət bitirildi. Sürüş, GPS paylaşımı və simulyator yenidən aktivdir.')
      }
      await loadRoute()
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

    // Simulyator işləyirsə dayandır
    clearSimulatorInterval()
    updateSimState('idle')
    updateAutoPausedByRest(false)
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
        void sendLocationUpdate(position.coords.latitude, position.coords.longitude, speedKmh)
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

  const handleStartSimulator = () => {
    startSimulatorEngine(false, false)
  }

  const handlePauseSimulator = () => {
    clearSimulatorInterval()
    updateSimState('paused')
    updateAutoPausedByRest(false)
    setGpsInfo('Simulyasiya fasiləyə alındı.')
  }

  const handleResetSimulator = () => {
    clearSimulatorInterval()
    updateSimState('idle')
    updateAutoPausedByRest(false)
    simIndexRef.current = 0
    setSimIndex(0)
    setGpsInfo('Simulyasiya başlanğıc nöqtəsinə sıfırlandı.')
  }

  const handleDriverChange = (newId: number) => {
    setSelectedDriverId(newId)
    setLiveLocation(null)
    setSearchParams({ driverId: String(newId) }, { replace: true })
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            {isDriverMode
              ? 'Bu səhifə yalnız Sürücü hesabı üçündür'
              : 'Bu bölmə yalnız Admin və Dispetçer üçündür'}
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

  const stops = routeData?.stops ?? []
  const unroutable = routeData?.unroutableShipments ?? []
  const selectedDriverMeta = !isDriverMode
    ? drivers.find((d) => d.id === selectedDriverId)
    : undefined
  const effectiveIsResting = isDriverMode
    ? driverResting
    : Boolean(
        liveLocation?.resting ??
          liveLocation?.isResting ??
          routeData?.resting ??
          selectedDriverMeta?.isResting,
      )

  return (
    <div className="space-y-5">
      {/* Üst başlıq və sürücü seçici */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isDriverMode ? 'Mənim Optimal Marşrutum' : 'Optimal Marşrut və Canlı İzləmə'}
          </h2>
          <p className="text-xs text-slate-500">
            {routeData
              ? `${routeData.driverFullName} (${routeData.vehiclePlate}) · Anbardan başlayaraq ən optimal çatdırılma ardıcıllığı`
              : 'Aktiv (SCHEDULED / ON_ROUTE) yüklər üzrə ardıcıl marşrut planlaması və canlı GPS'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isDriverMode && (
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-slate-400" />
              <select
                value={selectedDriverId ?? ''}
                disabled={driversLoading || drivers.length === 0}
                onChange={(e) => handleDriverChange(Number(e.target.value))}
                className="min-w-[230px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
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
            onClick={() => void loadRoute()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>
        </div>
      </div>

      <ErrorAlert error={error} />

      {/* Sürücü AETR İstirahət Rejimi Xəbərdarlıq Banneri */}
      {isDriverMode && effectiveIsResting && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-800">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-950">
                Hazırda AETR istirahət rejimindəsiniz. Sürüş və simulyasiya bloklanıb.
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                {autoPausedByRest
                  ? `İstirahət səbəbilə fasilədədir (Nöqtə ${Math.min(simIndex, simulatorPath.length)} / ${simulatorPath.length}) — istirahət bitəndə avtomatik davam edəcək.`
                  : 'Yükləriniz və marşrut xətti xəritədə görünməyə davam edir. Hərəkətə davam etmək üçün istirahəti bitirin.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={endingRest}
            onClick={() => void handleEndMyRest()}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {endingRest ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            İstirahəti Bitir
          </button>
        </div>
      )}

      {/* Canlı GPS Status Paneli (Dispetçer) və ya GPS + Simulyator İdarəetmə Paneli (Sürücü) */}
      {routeData && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Sol: Canlı status nişanı + sürət */}
            <div className="flex flex-wrap items-center gap-2.5">
              {effectiveIsResting ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 ring-1 ring-amber-300 ring-inset">
                  <Coffee className="h-3.5 w-3.5 text-amber-700" />
                  İstirahətdədir (AETR Fasiləsi)
                </span>
              ) : liveLocation?.status === 'ONLINE' ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 ring-inset">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  Canlı — {formatElapsedTime(liveLocation.secondsSinceLastUpdate)}
                </span>
              ) : liveLocation?.status === 'STALE' ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-300 ring-inset">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  GPS siqnalı köhnəlib ({formatElapsedTime(liveLocation.secondsSinceLastUpdate)})
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  GPS siqnalı yoxdur
                </span>
              )}

              {!effectiveIsResting &&
                liveLocation?.currentSpeedKmh != null &&
                liveLocation.status !== 'OFFLINE' && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 tabular-nums">
                    <Gauge className="h-3.5 w-3.5" />
                    {liveLocation.currentSpeedKmh.toFixed(0)} km/saat
                  </span>
                )}

              {!isDriverMode && (
                <span className="text-[11px] text-slate-400">Hər 5 san yenilənir</span>
              )}
            </div>

            {/* Sağ: Auto-follow açarı (hər iki rejimdə) */}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 select-none hover:bg-slate-100">
              <input
                type="checkbox"
                checked={autoFollow}
                onChange={(e) => setAutoFollow(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <Crosshair className="h-3.5 w-3.5 text-blue-600" />
              Maşını izlə
            </label>
          </div>

          {/* Yalnız Sürücü üçün: Real GPS + Test Marşrut Simulyatoru */}
          {isDriverMode && (
            <div className="mt-3.5 space-y-2.5 border-t border-slate-100 pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* 1. Real GPS */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={effectiveIsResting && !gpsActive}
                    onClick={handleToggleRealGps}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-45 ${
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

                {/* 2. Test Hərəkəti (OSRM Marşrut Simulyatoru) */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">
                    Test Hərəkəti (Simulyator):
                  </span>

                  {simState !== 'running' ? (
                    <button
                      type="button"
                      disabled={effectiveIsResting}
                      onClick={handleStartSimulator}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {simState === 'paused' ? 'Davam Et' : 'Simulyasiyanı Başlat'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePauseSimulator}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Fasilə
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetSimulator}
                    disabled={simState === 'idle' && simIndex === 0}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-45"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Sıfırla
                  </button>

                  {simIndex > 0 && (
                    <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 tabular-nums">
                      Nöqtə {Math.min(simIndex, simulatorPath.length)} / {simulatorPath.length}
                    </span>
                  )}
                  {effectiveIsResting && autoPausedByRest && (
                    <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                      İstirahət səbəbilə fasilədədir — bitəndə avtomatik davam edəcək
                    </span>
                  )}
                </div>
              </div>

              {gpsError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{gpsError}</span>
                </div>
              )}

              {gpsInfo && !gpsError && (
                <p className="text-xs text-slate-500">{gpsInfo}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Xülasə KPI Kartları */}
      {routeData && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Çıxış Anbarı</span>
              <Warehouse className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-1.5 truncate text-base font-bold text-slate-900">
              {routeData.startWarehouse?.name || 'Şirkət Anbarı'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
              {routeData.startWarehouse
                ? `${routeData.startWarehouse.latitude.toFixed(4)}, ${routeData.startWarehouse.longitude.toFixed(4)}`
                : '—'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Ümumi Dayanacaq</span>
              <MapPin className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {routeData.totalStops}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {unroutable.length > 0
                ? `+ ${unroutable.length} koordinatsız yük`
                : 'Bütün aktiv yüklər xəritədədir'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Ümumi Marşrut Məsafəsi</span>
              <Route className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {osrmMetrics.source === 'osrm' && osrmMetrics.distanceKm != null
                ? `${osrmMetrics.distanceKm.toFixed(1)} km`
                : `${routeData.totalRouteDistanceKm.toFixed(1)} km`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {osrmMetrics.source === 'osrm'
                ? `OSRM real yol · Backend təxmini: ${routeData.totalRouteDistanceKm.toFixed(1)} km`
                : `Yol əmsalı: ×${routeData.roadFactor}`}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Təxmini Sürüş Müddəti</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {osrmMetrics.source === 'osrm' && osrmMetrics.durationMinutes != null
                ? `${osrmMetrics.durationMinutes} dəq`
                : `${routeData.estimatedTotalMinutes} dəq`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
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
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-amber-900">
                Xəritəyə əlavə edilə bilməyən yüklər ({unroutable.length})
              </h3>
              <p className="mt-0.5 text-xs text-amber-800">
                Aşağıdakı aktiv yüklərin koordinatları (enlik/uzunluq) daxil edilmədiyi üçün marşrut
                ardıcıllığına salınmayıb. Yükü redaktə edib xəritədən konum seçə bilərsiniz:
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {unroutable.map((u) => (
                  <div
                    key={u.shipmentId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{u.trackingNumber}</p>
                      <p className="truncate text-slate-600">{u.destination}</p>
                      <p className="text-[11px] text-amber-700">{u.reason}</p>
                    </div>
                    <Link
                      to={`/shipments/${u.shipmentId}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-200"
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
        <div className="flex min-h-[380px] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm text-slate-500">Optimal marşrut hesablanır...</p>
        </div>
      ) : !routeData ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-center">
          <Navigation className="h-11 w-11 text-slate-300" />
          <h3 className="mt-3 text-base font-bold text-slate-800">Marşrut məlumatı yoxdur</h3>
          <p className="mt-1 text-xs text-slate-500">
            {isDriverMode
              ? 'Hazırda sizə təyin edilmiş aktiv (SCHEDULED / ON_ROUTE) yük yoxdur.'
              : 'Marşrutu görmək üçün yuxarıdan bir sürücü seçin.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Sol 7 sütun: Xəritə */}
          <div className="space-y-2 lg:col-span-7">
            <OptimizedRouteMap
              warehouse={routeData.startWarehouse}
              stops={stops}
              selectedStopId={selectedStopId}
              liveLocation={liveLocation}
              isResting={effectiveIsResting}
              autoFollow={autoFollow}
              onSelectStop={setSelectedStopId}
              onOsrmMetricsChange={setOsrmMetrics}
              onRoutePathReady={setRoutePath}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Canlı Maşın
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-900" />
                  Anbar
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
                  Normal / Aşağı
                </span>
              </div>
              {osrmMetrics.source === 'fallback' && (
                <span className="font-medium text-amber-700">
                  Qırıq xətt: OSRM xidməti cavab vermədiyi üçün birbaşa xətt göstərilir
                </span>
              )}
            </div>
          </div>

          {/* Sağ 5 sütun: Ardıcıl dayanacaqlar siyahısı */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Ardıcıl Dayanacaqlar</h3>
                <p className="text-xs text-slate-500">
                  Xəritədə görmək üçün dayanacağa klikləyin
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 tabular-nums">
                {stops.length} dayanacaq
              </span>
            </div>

            {stops.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <Package className="h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  Xəritəlik aktiv dayanacaq yoxdur
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Sürücüyə koordinatlı yük təyin edildikdə optimal ardıcıllıq burada çıxacaq.
                </p>
              </div>
            ) : (
              <ol className="max-h-[440px] divide-y divide-slate-100 overflow-y-auto p-3">
                {stops.map((stop) => {
                  const isSelected = stop.shipmentId === selectedStopId
                  const priorityCode = stop.priority || 'NORMAL'
                  const priorityStyle =
                    PRIORITY_BADGE_STYLES[priorityCode] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'
                  const statusStyle =
                    STATUS_BADGE_STYLES[stop.status] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'

                  return (
                    <li key={stop.shipmentId} className="py-1.5 first:pt-0 last:pb-0">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedStopId(stop.shipmentId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedStopId(stop.shipmentId)
                          }
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 transition ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50/60 ring-1 ring-blue-500'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white">
                            {stop.stopOrder}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <Link
                                to={`/shipments/${stop.shipmentId}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-sm font-bold text-blue-700 hover:underline"
                              >
                                {stop.trackingNumber}
                              </Link>
                              <div className="flex items-center gap-1">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityStyle}`}
                                >
                                  {stop.priorityDisplayName || priorityCode}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${statusStyle}`}
                                >
                                  {stop.statusDisplayName || getStatusLabel(stop.status)}
                                </span>
                              </div>
                            </div>

                            <p className="mt-1 text-xs font-medium text-slate-800">
                              {stop.destination}
                            </p>
                            {stop.customerCompanyName && (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Müştəri: {stop.customerCompanyName}
                                {stop.weight != null ? ` · ${stop.weight} kq` : ''}
                              </p>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                              <span>
                                Mərhələ: <strong>{stop.legDistanceKm.toFixed(2)} km</strong>
                              </span>
                              <span>
                                Cəmi: <strong>{stop.cumulativeDistanceKm.toFixed(2)} km</strong>
                              </span>
                              {(stop.timeWindowStart || stop.timeWindowEnd) && (
                                <span className="inline-flex items-center gap-1 text-slate-500">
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
    </div>
  )
}
