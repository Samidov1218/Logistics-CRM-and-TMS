import L from 'leaflet'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Coffee,
  Crosshair,
  ExternalLink,
  Flame,
  Globe2,
  GripVertical,
  Leaf,
  Loader2,
  MapPin,
  Package,
  Radio,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  Snowflake,
  Truck,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  getDriverLiveLocationsApi,
  getDriverOptimizedRouteApi,
  getDriversApi,
} from '../api/driversApi'
import { parseApiError } from '../api/errors'
import { assignDriverApi, getShipmentsApi } from '../api/shipmentsApi'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  DriverLiveLocation,
  DriverResponse,
  OptimizedRouteResponse,
  ShipmentResponse,
} from '../types/api'
import { PRIORITY_BADGE_STYLES, formatDateTime } from '../utils/shipmentStyles'

const DEFAULT_BAKU_CENTER: [number, number] = [40.4093, 49.8671]
const ACTIVE_LOAD_STATUSES = new Set([
  'SCHEDULED',
  'ON_ROUTE',
  'TRANSIT',
  'AT_BORDER',
  'CUSTOMS_CLEARANCE',
  'SERVICING',
])

type PendingEquipFilter = 'ALL' | 'REEFER' | 'ADR' | 'FOOD' | 'URGENT'

interface DriverLoadStats {
  activeWeight: number
  activeVolumeM3: number
  activePallets: number
  activeShipmentsCount: number
}

interface ToastState {
  type: 'success' | 'error'
  title: string
  message: string
}

function escapeHtml(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function createFleetTruckIcon(
  status: DriverLiveLocation['status'],
  resting: boolean,
  selected: boolean,
): L.DivIcon {
  const isOnline = !resting && status === 'ONLINE'
  const bg = resting
    ? '#b45309'
    : isOnline
      ? '#059669'
      : status === 'STALE'
        ? '#d97706'
        : '#475569'
  const borderColor = selected ? '#2563eb' : '#ffffff'
  const shadow = selected
    ? '0 0 0 4px rgba(37,99,235,0.35), 0 6px 16px rgba(15,23,42,0.45)'
    : '0 4px 12px rgba(15,23,42,0.35)'

  return L.divIcon({
    className: 'tms-cockpit-truck-icon',
    html: `<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;">
      ${
        isOnline
          ? `<span class="tms-truck-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;background:rgba(16,185,129,0.4);"></span>`
          : ''
      }
      <div style="position:relative;width:34px;height:34px;border-radius:8px;background:${bg};border:2.5px solid ${borderColor};box-shadow:${shadow};display:flex;align-items:center;justify-content:center;color:#ffffff;">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
          <path d="M15 18H9"/>
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
          <circle cx="17" cy="18" r="2"/>
          <circle cx="7" cy="18" r="2"/>
        </svg>
        ${
          resting
            ? `<span style="position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:9999px;background:#fef3c7;border:2px solid #b45309;color:#b45309;font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;">P</span>`
            : ''
        }
      </div>
    </div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  })
}

function createWarehouseIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tms-cockpit-warehouse-icon',
    html: `<div style="display:flex;align-items:center;gap:4px;background:#0f172a;color:#ffffff;padding:3px 8px;border-radius:6px;border:2px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.4);font-size:10px;font-weight:700;white-space:nowrap;">
      <span style="display:inline-block;width:7px;height:7px;border-radius:9999px;background:#38bdf8;"></span>
      Anbar
    </div>`,
    iconSize: [68, 24],
    iconAnchor: [34, 12],
  })
}

function createStopIcon(stopOrder: number, priority: string | null | undefined): L.DivIcon {
  const bg =
    priority === 'URGENT'
      ? '#dc2626'
      : priority === 'HIGH'
        ? '#d97706'
        : priority === 'LOW'
          ? '#475569'
          : '#2563eb'
  return L.divIcon({
    className: 'tms-cockpit-stop-icon',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${bg};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-family:Inter,sans-serif;">${stopOrder}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function buildFleetPopupHtml(loc: DriverLiveLocation, resting: boolean): string {
  const statusLabel = resting
    ? '<span style="color:#b45309;font-weight:700;">İstirahətdədir (AETR)</span>'
    : loc.status === 'ONLINE'
      ? '<span style="color:#059669;font-weight:700;">ONLINE · Canlı GPS</span>'
      : loc.status === 'STALE'
        ? '<span style="color:#d97706;font-weight:700;">STALE · Köhnə siqnal</span>'
        : '<span style="color:#64748b;font-weight:700;">OFFLINE</span>'
  const speedText = resting
    ? '0.0 km/saat (Dayanıb)'
    : loc.currentSpeedKmh != null
      ? `${loc.currentSpeedKmh.toFixed(1)} km/saat`
      : '—'
  const updatedText = loc.lastLocationUpdatedAt ? formatDateTime(loc.lastLocationUpdatedAt) : '—'

  return `<div style="min-width:190px;font-family:Inter,sans-serif;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;">
      ${statusLabel}
      <span style="font-family:monospace;font-weight:700;color:#334155;">${escapeHtml(loc.vehiclePlate)}</span>
    </div>
    <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(loc.driverFullName)}</div>
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
      <div>Sürət: <strong>${speedText}</strong></div>
      <div>Son siqnal: <strong>${escapeHtml(updatedText)}</strong></div>
    </div>
  </div>`
}

interface CockpitFleetMapProps {
  liveLocations: DriverLiveLocation[]
  selectedDriverId: number | null
  focusedRoute: OptimizedRouteResponse | null
  onSelectDriver: (driverId: number) => void
  fitFleetTrigger: number
}

function CockpitFleetMap({
  liveLocations,
  selectedDriverId,
  focusedRoute,
  onSelectDriver,
  fitFleetTrigger,
}: CockpitFleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const driverMarkersRef = useRef<Map<number, { marker: L.Marker; iconKey: string }>>(new Map())
  const hasInitialFitRef = useRef(false)

  const onSelectDriverRef = useRef(onSelectDriver)
  onSelectDriverRef.current = onSelectDriver

  // Xəritəni yarat
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = L.map(container, {
      center: DEFAULT_BAKU_CENTER,
      zoom: 11,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    const routeGroup = L.layerGroup().addTo(map)
    mapRef.current = map
    routeLayerRef.current = routeGroup

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(container)

    const timer = window.setTimeout(() => map.invalidateSize(), 150)

    return () => {
      window.clearTimeout(timer)
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      routeLayerRef.current = null
      driverMarkersRef.current.clear()
      hasInitialFitRef.current = false
    }
  }, [])

  // Canlı sürücü markerlərini sinxronlaşdır (zoom/pan sıfırlamadan)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const validIds = new Set<number>()
    const allCoords: [number, number][] = []

    for (const loc of liveLocations) {
      if (typeof loc.currentLatitude !== 'number' || typeof loc.currentLongitude !== 'number') {
        continue
      }
      validIds.add(loc.driverId)
      const pos: [number, number] = [loc.currentLatitude, loc.currentLongitude]
      allCoords.push(pos)

      const resting = Boolean(loc.resting || loc.isResting)
      const isSelected = loc.driverId === selectedDriverId
      const iconKey = `${loc.status}:${resting}:${isSelected}`
      const popupHtml = buildFleetPopupHtml(loc, resting)

      const existing = driverMarkersRef.current.get(loc.driverId)
      if (!existing) {
        const marker = L.marker(pos, {
          icon: createFleetTruckIcon(loc.status, resting, isSelected),
          zIndexOffset: isSelected ? 1100 : 900,
        })
          .bindPopup(popupHtml)
          .addTo(map)

        marker.on('click', () => {
          onSelectDriverRef.current(loc.driverId)
        })

        driverMarkersRef.current.set(loc.driverId, { marker, iconKey })
      } else {
        existing.marker.setLatLng(pos)
        existing.marker.setZIndexOffset(isSelected ? 1100 : 900)
        if (existing.iconKey !== iconKey) {
          existing.marker.setIcon(createFleetTruckIcon(loc.status, resting, isSelected))
          existing.iconKey = iconKey
        }
        existing.marker.setPopupContent(popupHtml)
      }
    }

    // Artıq koordinatı olmayan markerləri sil
    for (const [drvId, entry] of driverMarkersRef.current.entries()) {
      if (!validIds.has(drvId)) {
        entry.marker.remove()
        driverMarkersRef.current.delete(drvId)
      }
    }

    // İlk yüklənmədə bütün donanmaya uyğunlaşdır
    if (!hasInitialFitRef.current && allCoords.length > 0 && !selectedDriverId) {
      hasInitialFitRef.current = true
      if (allCoords.length === 1) {
        map.setView(allCoords[0], 12)
      } else {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [50, 50], maxZoom: 13 })
      }
    }
  }, [liveLocations, selectedDriverId])

  // "Bütün Donanma" reset tetikləyicisi
  useEffect(() => {
    if (fitFleetTrigger === 0) return
    const map = mapRef.current
    if (!map) return
    const coords: [number, number][] = []
    for (const loc of liveLocations) {
      if (typeof loc.currentLatitude === 'number' && typeof loc.currentLongitude === 'number') {
        coords.push([loc.currentLatitude, loc.currentLongitude])
      }
    }
    if (coords.length === 1) {
      map.flyTo(coords[0], 12, { duration: 0.6 })
    } else if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [50, 50], maxZoom: 13 })
    } else {
      map.flyTo(DEFAULT_BAKU_CENTER, 11, { duration: 0.6 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitFleetTrigger])

  // Seçilmiş sürücünün aktiv marşrutunu və dayanacaqlarını xəritədə göstər
  useEffect(() => {
    const map = mapRef.current
    const group = routeLayerRef.current
    if (!map || !group) return

    group.clearLayers()

    if (!selectedDriverId) return

    const driverLoc = liveLocations.find((l) => l.driverId === selectedDriverId)
    const driverCoords: [number, number] | null =
      driverLoc &&
      typeof driverLoc.currentLatitude === 'number' &&
      typeof driverLoc.currentLongitude === 'number'
        ? [driverLoc.currentLatitude, driverLoc.currentLongitude]
        : null

    if (!focusedRoute) {
      if (driverCoords) {
        map.flyTo(driverCoords, 13, { duration: 0.6 })
        driverMarkersRef.current.get(selectedDriverId)?.marker.openPopup()
      }
      return
    }

    const waypoints: [number, number][] = []

    if (
      focusedRoute.startWarehouse &&
      typeof focusedRoute.startWarehouse.latitude === 'number' &&
      typeof focusedRoute.startWarehouse.longitude === 'number'
    ) {
      const whPos: [number, number] = [
        focusedRoute.startWarehouse.latitude,
        focusedRoute.startWarehouse.longitude,
      ]
      waypoints.push(whPos)
      L.marker(whPos, { icon: createWarehouseIcon(), zIndexOffset: 500 })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;">
            <div style="font-size:10px;color:#64748b;font-weight:600;text-transform:uppercase;">Başlanğıc Anbarı</div>
            <div style="font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(focusedRoute.startWarehouse.name)}</div>
          </div>`,
        )
        .addTo(group)
    }

    for (const stop of focusedRoute.stops) {
      if (typeof stop.latitude !== 'number' || typeof stop.longitude !== 'number') continue
      const sPos: [number, number] = [stop.latitude, stop.longitude]
      waypoints.push(sPos)
      L.marker(sPos, { icon: createStopIcon(stop.stopOrder, stop.priority), zIndexOffset: 400 })
        .bindPopup(
          `<div style="min-width:185px;font-family:Inter,sans-serif;">
            <div style="font-size:11px;font-weight:700;color:#2563eb;">Dayanacaq #${stop.stopOrder}</div>
            <div style="font-family:monospace;font-size:12px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(stop.trackingNumber)}</div>
            <div style="font-size:11px;color:#334155;margin-top:2px;">${escapeHtml(stop.destination)}</div>
            <div style="font-size:10px;color:#64748b;margin-top:4px;">Mərhələ: <strong>${stop.legDistanceKm.toFixed(1)} km</strong></div>
          </div>`,
        )
        .addTo(group)
    }

    const fitPoints: [number, number][] = [...waypoints]
    if (driverCoords) fitPoints.push(driverCoords)

    if (fitPoints.length === 1) {
      map.flyTo(fitPoints[0], 13, { duration: 0.6 })
    } else if (fitPoints.length > 1) {
      map.fitBounds(L.latLngBounds(fitPoints), { padding: [55, 55], maxZoom: 14 })
    }

    if (waypoints.length < 2) return

    const abortController = new AbortController()
    const timeoutId = window.setTimeout(() => abortController.abort(), 7000)

    const drawFallback = () => {
      if (!routeLayerRef.current) return
      L.polyline(waypoints, {
        color: '#475569',
        weight: 3.5,
        opacity: 0.85,
        dashArray: '7, 7',
      }).addTo(routeLayerRef.current)
    }

    const coordsString = waypoints.map(([lat, lng]) => `${lng},${lat}`).join(';')
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordsString}?overview=full&geometries=geojson`,
      { signal: abortController.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error('OSRM failed')
        return res.json()
      })
      .then(
        (data: {
          code?: string
          routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>
        }) => {
          if (abortController.signal.aborted || !routeLayerRef.current) return
          const coords = data?.routes?.[0]?.geometry?.coordinates
          if (data?.code !== 'Ok' || !coords || coords.length < 2) {
            drawFallback()
            return
          }
          const latLngs: [number, number][] = coords.map(([lng, lat]) => [lat, lng])
          L.polyline(latLngs, { color: '#ffffff', weight: 7, opacity: 0.75 }).addTo(
            routeLayerRef.current,
          )
          L.polyline(latLngs, { color: '#2563eb', weight: 4, opacity: 0.95 }).addTo(
            routeLayerRef.current,
          )
        },
      )
      .catch(() => {
        if (!abortController.signal.aborted) {
          drawFallback()
        }
      })
      .finally(() => window.clearTimeout(timeoutId))

    return () => {
      window.clearTimeout(timeoutId)
      abortController.abort()
    }
    // liveLocations yalnız fokus seçildikdə oxunur; hər 5 san pollingdə marşrutu yenidən çəkmirik
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDriverId, focusedRoute])

  return <div ref={containerRef} className="h-full w-full" style={{ zIndex: 1 }} />
}

export function CockpitPage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'

  const [pendingShipments, setPendingShipments] = useState<ShipmentResponse[]>([])
  const [drivers, setDrivers] = useState<DriverResponse[]>([])
  const [driverLoads, setDriverLoads] = useState<Record<number, DriverLoadStats>>({})
  const [liveLocations, setLiveLocations] = useState<DriverLiveLocation[]>([])

  const [loading, setLoading] = useState(true)
  const [assigningDriverId, setAssigningDriverId] = useState<number | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)

  // Filtrlər
  const [pendingSearch, setPendingSearch] = useState('')
  const [equipFilter, setEquipFilter] = useState<PendingEquipFilter>('ALL')
  const [driverSearch, setDriverSearch] = useState('')

  // Drag & Drop və sürətli kliklə təyinat
  const [draggingShipment, setDraggingShipment] = useState<ShipmentResponse | null>(null)
  const [dragOverDriverId, setDragOverDriverId] = useState<number | null>(null)
  const [quickAssignShipment, setQuickAssignShipment] = useState<ShipmentResponse | null>(null)

  // Xəritədə seçilmiş sürücü və aktiv marşrutu
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(null)
  const [focusedRoute, setFocusedRoute] = useState<OptimizedRouteResponse | null>(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [fitFleetTrigger, setFitFleetTrigger] = useState(0)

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
      next.type === 'error' ? 6500 : 4000,
    )
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const fetchCockpitData = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [pendingRes, allActiveRes, driversRes, liveRes] = await Promise.all([
        getShipmentsApi({ status: 'PENDING', page: 0, size: 100, sort: 'id,desc' }),
        getShipmentsApi({ page: 0, size: 200, sort: 'id,desc' }),
        getDriversApi({ page: 0, size: 100, sort: 'firstName,asc' }),
        getDriverLiveLocationsApi(),
      ])

      setPendingShipments(pendingRes.content.filter((s) => !s.driver))
      setDrivers(driversRes.content)
      setLiveLocations(liveRes)

      const loads: Record<number, DriverLoadStats> = {}
      for (const s of allActiveRes.content) {
        if (!s.driver || !ACTIVE_LOAD_STATUSES.has(s.status)) continue
        const did = s.driver.id
        if (!loads[did]) {
          loads[did] = {
            activeWeight: 0,
            activeVolumeM3: 0,
            activePallets: 0,
            activeShipmentsCount: 0,
          }
        }
        loads[did].activeWeight += Number(s.weight ?? 0)
        loads[did].activeVolumeM3 += Number(s.volumeM3 ?? 0)
        loads[did].activePallets += Number(s.palletCount ?? 0)
        loads[did].activeShipmentsCount += 1
      }
      setDriverLoads(loads)
    } catch (err) {
      const parsed = parseApiError(err)
      showToast({
        type: 'error',
        title: parsed.errorTitle || 'Məlumat yüklənə bilmədi',
        message: parsed.message,
      })
    } finally {
      setLoading(false)
    }
  }, [canAccess, showToast])

  useEffect(() => {
    void fetchCockpitData()
  }, [fetchCockpitData])

  // Canlı donanma mövqeyi polling (5 saniyə, tab gizlənəndə dayanır)
  useEffect(() => {
    if (!canAccess) return

    let cancelled = false
    let intervalId: number | null = null

    const pollLive = async () => {
      if (document.hidden || cancelled) return
      try {
        const list = await getDriverLiveLocationsApi()
        if (!cancelled) {
          setLiveLocations(list)
        }
      } catch {
        // Arxa plan polling xətası ekranı pozmasın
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

  const handleResetFleetView = () => {
    setSelectedDriverId(null)
    setFocusedRoute(null)
    setFitFleetTrigger((n) => n + 1)
  }

  // Yükü sürücüyə təyin et (Drag & Drop və ya Quick-Click)
  const executeAssign = useCallback(
    async (shipment: ShipmentResponse, driver: DriverResponse) => {
      setAssigningDriverId(driver.id)
      try {
        await assignDriverApi(shipment.id, driver.id)
        showToast({
          type: 'success',
          title: 'Təyinat uğurla tamamlandı',
          message: `${shipment.trackingNumber} → ${driver.firstName} ${driver.lastName} (${driver.vehiclePlate})`,
        })
        setQuickAssignShipment(null)
        await fetchCockpitData()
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
    [fetchCockpitData, loadFocusedDriverRoute, showToast],
  )

  const liveByDriverId = useMemo(() => {
    const map = new Map<number, DriverLiveLocation>()
    for (const loc of liveLocations) {
      map.set(loc.driverId, loc)
    }
    return map
  }, [liveLocations])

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

  const filteredDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase()
    return drivers.filter((d) => {
      if (!q) return true
      return (
        `${d.firstName} ${d.lastName}`.toLowerCase().includes(q) ||
        d.vehiclePlate.toLowerCase().includes(q)
      )
    })
  }, [drivers, driverSearch])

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

  const handleCardDragStart = (e: DragEvent<HTMLDivElement>, shipment: ShipmentResponse) => {
    e.dataTransfer.setData('text/plain', String(shipment.id))
    e.dataTransfer.effectAllowed = 'move'
    setDraggingShipment(shipment)
  }

  const handleCardDragEnd = () => {
    setDraggingShipment(null)
    setDragOverDriverId(null)
  }

  const handleLaneDragOver = (e: DragEvent<HTMLDivElement>, driverId: number) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverDriverId !== driverId) {
      setDragOverDriverId(driverId)
    }
  }

  const handleLaneDrop = (e: DragEvent<HTMLDivElement>, driver: DriverResponse) => {
    e.preventDefault()
    setDragOverDriverId(null)
    const rawId = e.dataTransfer.getData('text/plain')
    const shipment =
      draggingShipment ?? pendingShipments.find((s) => s.id === Number(rawId)) ?? null
    setDraggingShipment(null)
    if (!shipment) return
    void executeAssign(shipment, driver)
  }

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

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#F4F6F8] lg:flex-row dark:bg-[#0B1120]">
      {/* Üzən Toast Bildirişi (Uğur / Xəta — ADR, Reefer, Tutum, AETR İstirahət) */}
      {toast && (
        <div
          role="alert"
          className={`fixed top-14 right-4 z-[1000] flex max-w-md items-start gap-2.5 rounded-md border px-3.5 py-2.5 shadow-lg ${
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

      {/* SOL SÜTUN: Gözləyən Yüklər (üst) + Sürücü Zolaqları (alt) */}
      <div className="flex h-[56vh] w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:h-full lg:w-[440px] lg:border-r lg:border-b-0 xl:w-[480px] dark:border-[#1F2937] dark:bg-[#111827]">
        {/* SOL ÜST PANEL — Gözləyən Yüklər (PENDING) */}
        <section className="flex min-h-0 flex-1 flex-col border-b border-slate-200 dark:border-[#1F2937]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-[#1F2937] dark:bg-[#0F172A]">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-xs font-bold tracking-tight text-slate-900 uppercase dark:text-slate-100">
                Gözləyən Yüklər (PENDING)
              </h2>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 tabular-nums dark:bg-amber-950/80 dark:text-amber-300">
                {filteredPending.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void fetchCockpitData()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Yenilə
            </button>
          </div>

          {/* Axtarış + Avadanlıq filtr çipləri */}
          <div className="shrink-0 space-y-1.5 border-b border-slate-200 px-3 py-2 dark:border-[#1F2937]">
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
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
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
              <div className="flex items-center justify-between gap-2 rounded border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-900 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                <span className="truncate">
                  <strong className="font-mono">{quickAssignShipment.trackingNumber}</strong>{' '}
                  seçildi — aşağıdan sürücüyə klikləyin
                </span>
                <button
                  type="button"
                  onClick={() => setQuickAssignShipment(null)}
                  className="shrink-0 rounded p-0.5 hover:bg-blue-200/60 dark:hover:bg-blue-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Sürüklənən Yük Kartları */}
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {loading && pendingShipments.length === 0 ? (
              <div className="flex h-28 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                Yüklər yüklənir...
              </div>
            ) : filteredPending.length === 0 ? (
              <div className="flex h-28 flex-col items-center justify-center rounded border border-dashed border-slate-300 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                <Package className="mb-1 h-5 w-5 opacity-60" />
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

                return (
                  <div
                    key={s.id}
                    draggable
                    onDragStart={(e) => handleCardDragStart(e, s)}
                    onDragEnd={handleCardDragEnd}
                    className={`group cursor-grab rounded border p-2.5 transition active:cursor-grabbing ${
                      isBeingDragged
                        ? 'border-blue-500 bg-blue-50/70 opacity-60 dark:bg-blue-950/40'
                        : isQuickSelected
                          ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-500 dark:border-blue-500 dark:bg-blue-950/40'
                          : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-blue-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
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
                        onClick={() =>
                          setQuickAssignShipment((prev) => (prev?.id === s.id ? null : s))
                        }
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
                        <strong className="text-slate-700 dark:text-slate-200">{s.weight} kq</strong>
                        {s.volumeM3 != null ? ` · ${s.volumeM3} m³` : ''}
                        {s.palletCount != null ? ` · ${s.palletCount} palet` : ''}
                        {s.distanceKm != null ? ` · ${s.distanceKm} km` : ''}
                      </span>
                      {s.customerCompanyName && (
                        <span className="max-w-[140px] truncate">{s.customerCompanyName}</span>
                      )}
                    </div>

                    {(s.requiresRefrigeration ||
                      s.isHazmat ||
                      s.isFoodGrade ||
                      s.isInternational) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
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
        </section>

        {/* SOL ALT PANEL — Sürücü / TIR Zolaqları (Drop Zone) */}
        <section className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2 dark:border-[#1F2937] dark:bg-[#0F172A]">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-xs font-bold tracking-tight text-slate-900 uppercase dark:text-slate-100">
                Sürücü / TIR Zolaqları
              </h2>
              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                {filteredDrivers.length}
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              {draggingShipment || quickAssignShipment
                ? 'Sürücünün üzərinə buraxın / klikləyin'
                : 'Marşrut üçün klikləyin'}
            </span>
          </div>

          <div className="shrink-0 border-b border-slate-200 px-3 py-1.5 dark:border-[#1F2937]">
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

          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {filteredDrivers.length === 0 ? (
              <div className="flex h-24 items-center justify-center rounded border border-dashed border-slate-300 text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
                Sürücü tapılmadı
              </div>
            ) : (
              filteredDrivers.map((d) => {
                const loc = liveByDriverId.get(d.id)
                const isResting = Boolean(loc?.resting || loc?.isResting || d.isResting)
                const gpsStatus = loc?.status ?? 'OFFLINE'
                const stats = driverLoads[d.id] ?? {
                  activeWeight: 0,
                  activeVolumeM3: 0,
                  activePallets: 0,
                  activeShipmentsCount: 0,
                }
                const maxCap = Number(d.maxCapacity ?? 0)
                const weightPct =
                  maxCap > 0 ? Math.min(100, Math.round((stats.activeWeight / maxCap) * 100)) : 0
                const isDragOver = dragOverDriverId === d.id
                const isSelected = selectedDriverId === d.id
                const isAssigning = assigningDriverId === d.id

                const barColor =
                  weightPct >= 95
                    ? 'bg-rose-600'
                    : weightPct >= 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'

                return (
                  <div
                    key={d.id}
                    onDragOver={(e) => handleLaneDragOver(e, d.id)}
                    onDragLeave={() => {
                      if (dragOverDriverId === d.id) setDragOverDriverId(null)
                    }}
                    onDrop={(e) => handleLaneDrop(e, d)}
                    onClick={() => {
                      if (quickAssignShipment) {
                        void executeAssign(quickAssignShipment, d)
                      } else {
                        handleSelectDriver(d.id)
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        if (quickAssignShipment) {
                          void executeAssign(quickAssignShipment, d)
                        } else {
                          handleSelectDriver(d.id)
                        }
                      }
                    }}
                    className={`cursor-pointer rounded border p-2.5 transition ${
                      isDragOver
                        ? isResting
                          ? 'border-2 border-dashed border-amber-500 bg-amber-50 dark:border-amber-400 dark:bg-amber-950/60'
                          : 'border-2 border-dashed border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/50'
                        : isSelected
                          ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-500 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {d.firstName} {d.lastName}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {d.vehiclePlate}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isAssigning && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                        )}
                        {gpsStatus === 'ONLINE' ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            ONLINE
                          </span>
                        ) : gpsStatus === 'STALE' ? (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            STALE
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            OFFLINE
                          </span>
                        )}
                      </div>
                    </div>

                    {/* AETR İstirahət və Avadanlıq nişanları */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {isResting && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:ring-amber-700">
                          <Coffee className="h-2.5 w-2.5" />
                          İstirahətdədir (AETR)
                        </span>
                      )}
                      {d.hasRefrigeration && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70">
                          <Snowflake className="h-2.5 w-2.5" />
                          Reefer
                        </span>
                      )}
                      {d.adrCertified && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800/70">
                          <Flame className="h-2.5 w-2.5" />
                          ADR
                        </span>
                      )}
                      <span className="ml-auto text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                        {stats.activeShipmentsCount} aktiv yük
                      </span>
                    </div>

                    {/* Tutum doluluq barı */}
                    <div className="mt-2">
                      <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-600 tabular-nums dark:text-slate-400">
                        <span>
                          Çəki: <strong>{stats.activeWeight.toFixed(0)}</strong> /{' '}
                          {maxCap > 0 ? `${maxCap} kq` : '—'}
                        </span>
                        <span className="font-bold">{maxCap > 0 ? `${weightPct}%` : '—'}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full transition-all ${barColor}`}
                          style={{ width: `${weightPct}%` }}
                        />
                      </div>
                      {(d.maxVolumeM3 != null || d.maxPalletCount != null) && (
                        <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                          {d.maxVolumeM3 != null && (
                            <span>
                              Həcm: {stats.activeVolumeM3.toFixed(1)}/{d.maxVolumeM3} m³
                            </span>
                          )}
                          {d.maxPalletCount != null && (
                            <span>
                              Palet: {stats.activePallets}/{d.maxPalletCount}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Sürükləyərkən AETR xəbərdarlığı */}
                    {isDragOver && isResting && (
                      <div className="mt-2 flex items-center gap-1.5 rounded bg-amber-200/80 px-2 py-1 text-[11px] font-bold text-amber-950 dark:bg-amber-900/80 dark:text-amber-100">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Diqqət: Sürücü hazırda AETR istirahətindədir!
                      </div>
                    )}
                    {isDragOver && !isResting && (
                      <div className="mt-2 flex items-center gap-1.5 rounded bg-blue-100 px-2 py-1 text-[11px] font-bold text-blue-800 dark:bg-blue-900/80 dark:text-blue-100">
                        <Package className="h-3.5 w-3.5 shrink-0" />
                        Buraxıb {draggingShipment?.trackingNumber} yükünü təyin et
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </section>
      </div>

      {/* SAĞ PANEL: Canlı Donanma Xəritəsi */}
      <section className="relative flex min-h-[360px] min-w-0 flex-1 flex-col">
        {/* Xəritə üst status zolağı */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2 dark:border-[#1F2937] dark:bg-[#111827]">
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
                {fleetCounts.stale} Köhnə siqnal
              </span>
            )}
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-400">
              {fleetCounts.offline} Offline
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-slate-400 sm:inline">5 san. polling</span>
            {selectedDriverId && (
              <button
                type="button"
                onClick={handleResetFleetView}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Crosshair className="h-3 w-3" />
                Bütün Donanma
              </button>
            )}
          </div>
        </div>

        {/* Leaflet Xəritə sahəsi */}
        <div className="relative min-h-0 flex-1">
          <CockpitFleetMap
            liveLocations={liveLocations}
            selectedDriverId={selectedDriverId}
            focusedRoute={focusedRoute}
            onSelectDriver={handleSelectDriver}
            fitFleetTrigger={fitFleetTrigger}
          />

          {/* Fokuslanmış Sürücü Marşrut Kartı (Xəritə üzərində) */}
          {selectedDriverObj && (
            <div className="absolute right-3 bottom-3 z-[400] w-72 rounded-md border border-slate-300 bg-white/95 p-3 shadow-lg backdrop-blur-xs dark:border-slate-700 dark:bg-[#111827]/95">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                      {selectedDriverObj.firstName} {selectedDriverObj.lastName}
                    </p>
                    {Boolean(
                      liveByDriverId.get(selectedDriverObj.id)?.resting ||
                        liveByDriverId.get(selectedDriverObj.id)?.isResting ||
                        selectedDriverObj.isResting ||
                        focusedRoute?.resting,
                    ) && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:ring-amber-700">
                        <Coffee className="h-2.5 w-2.5" />
                        AETR Fasiləsində
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {selectedDriverObj.vehiclePlate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetFleetView}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  aria-label="Fokusu bağla"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {routeLoading ? (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  Aktiv marşrut yüklənir...
                </div>
              ) : focusedRoute ? (
                <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2 text-[11px] dark:border-slate-800">
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3 w-3 text-blue-600" />
                      Aktiv dayanacaq:
                    </span>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {focusedRoute.totalStops}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Route className="h-3 w-3 text-emerald-600" />
                      Marşrut məsafəsi:
                    </span>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {focusedRoute.totalRouteDistanceKm.toFixed(1)} km
                    </strong>
                  </div>
                  <Link
                    to={`/routes?driverId=${selectedDriverObj.id}`}
                    className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-700"
                  >
                    Tam Marşrutu Aç
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  Bu sürücü üçün aktiv marşrut tapılmadı.
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
