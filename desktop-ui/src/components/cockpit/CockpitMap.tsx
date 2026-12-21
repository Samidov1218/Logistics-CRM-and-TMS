import L from 'leaflet'
import {
  Coffee,
  Crosshair,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Route,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import type {
  DriverLiveLocation,
  DriverResponse,
  OptimizedRouteResponse,
  ShipmentResponse,
} from '../../types/api'
import { formatDateTime } from '../../utils/shipmentStyles'
import { haversineKm } from './cockpitUtils'
import type { DriverRiskSummary, MapLayerMode, TelemetryFilter } from './cockpitUtils'

const DEFAULT_BAKU_CENTER: [number, number] = [40.4093, 49.8671]

const TILE_CONFIGS = {
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
    maxNativeZoom: 18,
    maxZoom: 19,
  },
} as const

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
  riskLevel: 'WILL_BE_LATE' | 'AT_RISK' | null,
  dimmed: boolean,
): L.DivIcon {
  const isOnline = !resting && status === 'ONLINE'
  const bg = resting
    ? '#b45309'
    : riskLevel === 'WILL_BE_LATE'
      ? '#dc2626'
      : isOnline
        ? '#059669'
        : status === 'STALE'
          ? '#d97706'
          : '#475569'
  const borderColor = selected
    ? '#2563eb'
    : riskLevel === 'WILL_BE_LATE'
      ? '#fecaca'
      : riskLevel === 'AT_RISK'
        ? '#fde68a'
        : '#ffffff'
  const shadow = selected
    ? '0 0 0 4px rgba(37,99,235,0.4), 0 6px 16px rgba(15,23,42,0.5)'
    : riskLevel === 'WILL_BE_LATE'
      ? '0 0 0 3px rgba(220,38,38,0.38), 0 4px 12px rgba(15,23,42,0.4)'
      : '0 4px 12px rgba(15,23,42,0.35)'

  const opacityStyle = dimmed ? 'opacity:0.4;' : ''
  const pulseBg =
    riskLevel === 'WILL_BE_LATE'
      ? 'rgba(239,68,68,0.45)'
      : isOnline
        ? 'rgba(16,185,129,0.4)'
        : ''

  const cornerBadge = resting
    ? `<span style="position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:9999px;background:#fef3c7;border:2px solid #b45309;color:#b45309;font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;">P</span>`
    : riskLevel
      ? `<span style="position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:9999px;background:${riskLevel === 'WILL_BE_LATE' ? '#dc2626' : '#f59e0b'};border:2px solid #ffffff;color:#ffffff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;">!</span>`
      : ''

  return L.divIcon({
    className: 'tms-cockpit-truck-icon',
    html: `<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;${opacityStyle}">
      ${
        pulseBg && !dimmed
          ? `<span class="tms-truck-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;background:${pulseBg};"></span>`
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
        ${cornerBadge}
      </div>
    </div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  })
}

function createWarehouseIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: 'tms-cockpit-warehouse-icon',
    html: `<div style="display:flex;align-items:center;gap:4px;background:#0f172a;color:#ffffff;padding:3px 8px;border-radius:6px;border:2px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.45);font-size:10px;font-weight:700;white-space:nowrap;">
      <span style="display:inline-block;width:7px;height:7px;border-radius:9999px;background:#38bdf8;"></span>
      ${escapeHtml(label)}
    </div>`,
    iconSize: [74, 24],
    iconAnchor: [37, 12],
  })
}

function createStopIcon(
  stopOrder: number,
  priority: string | null | undefined,
  isPickup: boolean,
): L.DivIcon {
  const bg = isPickup
    ? '#059669'
    : priority === 'URGENT'
      ? '#dc2626'
      : priority === 'HIGH'
        ? '#d97706'
        : priority === 'LOW'
          ? '#475569'
          : '#2563eb'
  const radius = isPickup ? '6px' : '9999px'
  return L.divIcon({
    className: 'tms-cockpit-stop-icon',
    html: `<div style="width:26px;height:26px;border-radius:${radius};background:${bg};color:#ffffff;border:2.5px solid #ffffff;box-shadow:0 3px 8px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;font-family:Inter,sans-serif;">${stopOrder}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function createTargetPinIcon(kind: 'origin' | 'destination', trackingNumber: string): L.DivIcon {
  const isOrigin = kind === 'origin'
  const bg = isOrigin ? '#059669' : '#2563eb'
  const ring = isOrigin ? 'rgba(16,185,129,0.38)' : 'rgba(37,99,235,0.42)'
  const badgeText = isOrigin ? 'Çıxış' : trackingNumber

  return L.divIcon({
    className: 'tms-cockpit-target-pin',
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${bg};color:#ffffff;font-family:Inter,sans-serif;font-size:10px;font-weight:800;padding:2px 7px;border-radius:5px;border:1.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.45);white-space:nowrap;">
        ${escapeHtml(badgeText)}
      </div>
      <div style="position:relative;margin-top:3px;width:16px;height:16px;display:flex;align-items:center;justify-content:center;">
        <span class="tms-truck-pulse-ring" style="position:absolute;inset:-4px;border-radius:9999px;background:${ring};"></span>
        <span style="position:relative;width:12px;height:12px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);"></span>
      </div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function createDistanceBadgeIcon(km: number): L.DivIcon {
  const formatted = km >= 10 ? Math.round(km).toString() : km.toFixed(1)
  return L.divIcon({
    className: 'tms-ghost-distance-badge',
    html: `<div style="transform:translate(-50%,-50%);background:#0f172a;color:#f8fafc;border:1.5px solid #38bdf8;border-radius:6px;padding:2px 7px;font-family:JetBrains Mono,monospace;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(15,23,42,0.5);">+${formatted} km</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function buildFleetPopupHtml(
  loc: DriverLiveLocation,
  resting: boolean,
  risk: DriverRiskSummary | undefined,
): string {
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

  const riskHtml = risk
    ? `<div style="margin-top:6px;padding:4px 6px;border-radius:4px;background:${
        risk.level === 'WILL_BE_LATE' ? '#fef2f2' : '#fffbeb'
      };border:1px solid ${
        risk.level === 'WILL_BE_LATE' ? '#fecaca' : '#fde68a'
      };color:${
        risk.level === 'WILL_BE_LATE' ? '#b91c1c' : '#b45309'
      };font-size:10px;font-weight:700;">
        ${risk.level === 'WILL_BE_LATE' ? 'GECİKMƏ RİSKİ (YÜKSƏK)' : 'RİSK ALTINDA'} · ${risk.count} yük${
          risk.maxDelayMinutes != null && risk.maxDelayMinutes > 0
            ? ` (+${risk.maxDelayMinutes} dəq)`
            : ''
        }
      </div>`
    : ''

  return `<div style="min-width:195px;font-family:Inter,sans-serif;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;">
      ${statusLabel}
      <span style="font-family:monospace;font-weight:700;color:#334155;">${escapeHtml(loc.vehiclePlate)}</span>
    </div>
    <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(loc.driverFullName)}</div>
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
      <div>Sürət: <strong>${speedText}</strong></div>
      <div>Son siqnal: <strong>${escapeHtml(updatedText)}</strong></div>
    </div>
    ${riskHtml}
  </div>`
}

export interface CockpitMapProps {
  liveLocations: DriverLiveLocation[]
  selectedDriverId: number | null
  selectedDriverObj: DriverResponse | null
  focusedRoute: OptimizedRouteResponse | null
  routeLoading: boolean
  telemetryFilter: TelemetryFilter
  driverRiskById: Map<number, DriverRiskSummary>
  movingDriverIds: Set<number>
  previewShipment: ShipmentResponse | null
  hoveredDriverId: number | null
  isMapExpanded: boolean
  onToggleMapExpanded: () => void
  onSelectDriver: (driverId: number) => void
  onResetFleetView: () => void
  fitFleetTrigger: number
}

export function CockpitMap({
  liveLocations,
  selectedDriverId,
  selectedDriverObj,
  focusedRoute,
  routeLoading,
  telemetryFilter,
  driverRiskById,
  movingDriverIds,
  previewShipment,
  hoveredDriverId,
  isMapExpanded,
  onToggleMapExpanded,
  onSelectDriver,
  onResetFleetView,
  fitFleetTrigger,
}: CockpitMapProps) {
  const { isDark } = useTheme()
  const [layerMode, setLayerMode] = useState<MapLayerMode>('auto')

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const previewLayerRef = useRef<L.LayerGroup | null>(null)
  const driverMarkersRef = useRef<Map<number, { marker: L.Marker; iconKey: string }>>(new Map())
  const hasInitialFitRef = useRef(false)

  const onSelectDriverRef = useRef(onSelectDriver)
  const liveLocationsRef = useRef(liveLocations)

  useEffect(() => {
    onSelectDriverRef.current = onSelectDriver
  }, [onSelectDriver])

  useEffect(() => {
    liveLocationsRef.current = liveLocations
  }, [liveLocations])

  // Leaflet xəritəsini yarat + ResizeObserver ilə ölçü dəyişimlərində invalidateSize()
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const markersMap = driverMarkersRef.current
    const map = L.map(container, {
      center: DEFAULT_BAKU_CENTER,
      zoom: 11,
      zoomControl: true,
    })

    const routeGroup = L.layerGroup().addTo(map)
    const previewGroup = L.layerGroup().addTo(map)
    mapRef.current = map
    routeLayerRef.current = routeGroup
    previewLayerRef.current = previewGroup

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
      tileLayerRef.current = null
      routeLayerRef.current = null
      previewLayerRef.current = null
      markersMap.clear()
      hasInitialFitRef.current = false
    }
  }, [])

  const effectiveLayer: 'dark' | 'light' | 'satellite' =
    layerMode === 'auto' ? (isDark ? 'dark' : 'light') : layerMode
  const tileSourceKey: keyof typeof TILE_CONFIGS =
    effectiveLayer === 'satellite' ? 'satellite' : 'osm'
  const isDarkOsm = effectiveLayer === 'dark'

  // Xəritə qatını yalnız 'osm' <-> 'satellite' dəyişəndə yenilə (light <-> dark 0ms CSS keçididir)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
      tileLayerRef.current = null
    }

    const nextTile =
      tileSourceKey === 'satellite'
        ? L.tileLayer(TILE_CONFIGS.satellite.url, {
            attribution: TILE_CONFIGS.satellite.attribution,
            maxNativeZoom: TILE_CONFIGS.satellite.maxNativeZoom,
            maxZoom: TILE_CONFIGS.satellite.maxZoom,
          })
        : L.tileLayer(TILE_CONFIGS.osm.url, {
            attribution: TILE_CONFIGS.osm.attribution,
            maxZoom: TILE_CONFIGS.osm.maxZoom,
          })

    nextTile.addTo(map)
    nextTile.bringToBack()
    tileLayerRef.current = nextTile

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize()
    })

    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [tileSourceKey])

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
      const risk = driverRiskById.get(loc.driverId)
      const riskLevel = risk?.level ?? null

      let dimmed = false
      if (telemetryFilter === 'DELAY_RISK') {
        dimmed = !risk
      } else if (telemetryFilter === 'RESTING') {
        dimmed = !resting
      } else if (telemetryFilter === 'ON_ROUTE') {
        dimmed = !movingDriverIds.has(loc.driverId)
      }

      const iconKey = `${loc.status}:${resting}:${isSelected}:${riskLevel ?? 'none'}:${dimmed}`
      const popupHtml = buildFleetPopupHtml(loc, resting, risk)
      const zOffset = isSelected ? 1200 : risk && !dimmed ? 1050 : dimmed ? 700 : 900

      const existing = driverMarkersRef.current.get(loc.driverId)
      if (!existing) {
        const marker = L.marker(pos, {
          icon: createFleetTruckIcon(loc.status, resting, isSelected, riskLevel, dimmed),
          zIndexOffset: zOffset,
        })
          .bindPopup(popupHtml)
          .addTo(map)

        marker.on('click', () => {
          onSelectDriverRef.current(loc.driverId)
        })

        driverMarkersRef.current.set(loc.driverId, { marker, iconKey })
      } else {
        existing.marker.setLatLng(pos)
        existing.marker.setZIndexOffset(zOffset)
        if (existing.iconKey !== iconKey) {
          existing.marker.setIcon(
            createFleetTruckIcon(loc.status, resting, isSelected, riskLevel, dimmed),
          )
          existing.iconKey = iconKey
        }
        existing.marker.setPopupContent(popupHtml)
      }
    }

    for (const [drvId, entry] of driverMarkersRef.current.entries()) {
      if (!validIds.has(drvId)) {
        entry.marker.remove()
        driverMarkersRef.current.delete(drvId)
      }
    }

    if (!hasInitialFitRef.current && allCoords.length > 0 && !selectedDriverId) {
      hasInitialFitRef.current = true
      if (allCoords.length === 1) {
        map.setView(allCoords[0], 12)
      } else {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [50, 50], maxZoom: 13 })
      }
    }
  }, [liveLocations, selectedDriverId, telemetryFilter, driverRiskById, movingDriverIds])

  // "Bütün Donanmanı Sığdır" tetikləyicisi
  const handleFitFleetNow = () => {
    const map = mapRef.current
    if (!map) return
    const coords: [number, number][] = []
    for (const loc of liveLocationsRef.current) {
      if (typeof loc.currentLatitude === 'number' && typeof loc.currentLongitude === 'number') {
        coords.push([loc.currentLatitude, loc.currentLongitude])
      }
    }
    if (coords.length === 1) {
      map.flyTo(coords[0], 12, { duration: 0.55 })
    } else if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [50, 50], maxZoom: 13 })
    } else {
      map.flyTo(DEFAULT_BAKU_CENTER, 11, { duration: 0.55 })
    }
  }

  useEffect(() => {
    if (fitFleetTrigger === 0) return
    const map = mapRef.current
    if (!map) return
    const coords: [number, number][] = []
    for (const loc of liveLocationsRef.current) {
      if (typeof loc.currentLatitude === 'number' && typeof loc.currentLongitude === 'number') {
        coords.push([loc.currentLatitude, loc.currentLongitude])
      }
    }
    if (coords.length === 1) {
      map.flyTo(coords[0], 12, { duration: 0.55 })
    } else if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [50, 50], maxZoom: 13 })
    } else {
      map.flyTo(DEFAULT_BAKU_CENTER, 11, { duration: 0.55 })
    }
  }, [fitFleetTrigger])

  // Seçilmiş sürücünün aktiv marşrutunu və dayanacaqlarını göstər
  useEffect(() => {
    const map = mapRef.current
    const group = routeLayerRef.current
    if (!map || !group) return

    group.clearLayers()
    if (!selectedDriverId) return

    const driverLoc = liveLocationsRef.current.find((l) => l.driverId === selectedDriverId)
    const driverCoords: [number, number] | null =
      driverLoc &&
      typeof driverLoc.currentLatitude === 'number' &&
      typeof driverLoc.currentLongitude === 'number'
        ? [driverLoc.currentLatitude, driverLoc.currentLongitude]
        : null

    if (!focusedRoute) {
      if (driverCoords) {
        map.flyTo(driverCoords, 13, { duration: 0.55 })
        driverMarkersRef.current.get(selectedDriverId)?.marker.openPopup()
      }
      return
    }

    const waypoints: [number, number][] = []
    const startLat = focusedRoute.startLatitude ?? focusedRoute.startWarehouse?.latitude
    const startLng = focusedRoute.startLongitude ?? focusedRoute.startWarehouse?.longitude
    const startName =
      focusedRoute.startPointName ?? focusedRoute.startWarehouse?.name ?? 'Başlanğıc'

    if (typeof startLat === 'number' && typeof startLng === 'number') {
      const whPos: [number, number] = [startLat, startLng]
      waypoints.push(whPos)
      L.marker(whPos, {
        icon: createWarehouseIcon(
          focusedRoute.startSource === 'CURRENT_LOCATION'
            ? 'Cari Mövqe'
            : focusedRoute.startSource === 'ORIGIN_PICKUP'
              ? 'Yükləmə'
              : 'Anbar',
        ),
        zIndexOffset: 500,
      })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;">
            <div style="font-size:10px;color:#64748b;font-weight:600;text-transform:uppercase;">Başlanğıc</div>
            <div style="font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(startName)}</div>
          </div>`,
        )
        .addTo(group)
    }

    for (const stop of focusedRoute.stops) {
      if (typeof stop.latitude !== 'number' || typeof stop.longitude !== 'number') continue
      const sPos: [number, number] = [stop.latitude, stop.longitude]
      waypoints.push(sPos)
      const isPickup = stop.stopType === 'PICKUP'
      L.marker(sPos, {
        icon: createStopIcon(stop.stopOrder, stop.priority, isPickup),
        zIndexOffset: 400,
      })
        .bindPopup(
          `<div style="min-width:185px;font-family:Inter,sans-serif;">
            <div style="font-size:11px;font-weight:700;color:${isPickup ? '#059669' : '#2563eb'};">Dayanacaq #${stop.stopOrder} (${isPickup ? 'Yükləmə' : 'Boşaltma'})</div>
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
      map.flyTo(fitPoints[0], 13, { duration: 0.55 })
    } else if (fitPoints.length > 1) {
      map.fitBounds(L.latLngBounds(fitPoints), { padding: [55, 55], maxZoom: 14 })
    }

    if (waypoints.length < 2) return

    const abortController = new AbortController()
    const timeoutId = window.setTimeout(() => abortController.abort(), 7000)

    const drawFallback = () => {
      if (!routeLayerRef.current) return
      L.polyline(waypoints, {
        color: '#64748b',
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
          L.polyline(latLngs, { color: '#ffffff', weight: 7, opacity: 0.7 }).addTo(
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
  }, [selectedDriverId, focusedRoute])

  // Hədəf Pini və "Xəyalı Marşrut" (Ghost Route Preview) qatı
  useEffect(() => {
    const group = previewLayerRef.current
    if (!group) return

    group.clearLayers()
    if (!previewShipment) return

    const hasOrigin =
      typeof previewShipment.originLatitude === 'number' &&
      typeof previewShipment.originLongitude === 'number'
    const hasDest =
      typeof previewShipment.latitude === 'number' &&
      typeof previewShipment.longitude === 'number'

    if (hasOrigin) {
      L.marker([previewShipment.originLatitude!, previewShipment.originLongitude!], {
        icon: createTargetPinIcon('origin', previewShipment.trackingNumber),
        zIndexOffset: 1300,
        interactive: false,
      }).addTo(group)
    }

    if (hasDest) {
      L.marker([previewShipment.latitude!, previewShipment.longitude!], {
        icon: createTargetPinIcon('destination', previewShipment.trackingNumber),
        zIndexOffset: 1350,
        interactive: false,
      }).addTo(group)
    }

    // Sürücü üstündə saxlanıbsa və sürücünün canlı GPS koordinatı varsa -> Xəyalı Marşrut + Haversine məsafə
    if (hoveredDriverId != null && hasDest) {
      const drvLoc = liveLocationsRef.current.find((l) => l.driverId === hoveredDriverId)
      if (
        drvLoc &&
        typeof drvLoc.currentLatitude === 'number' &&
        typeof drvLoc.currentLongitude === 'number'
      ) {
        const ghostPoints: [number, number][] = [[drvLoc.currentLatitude, drvLoc.currentLongitude]]
        if (hasOrigin) {
          ghostPoints.push([previewShipment.originLatitude!, previewShipment.originLongitude!])
        }
        ghostPoints.push([previewShipment.latitude!, previewShipment.longitude!])

        let totalKm = 0
        for (let i = 0; i < ghostPoints.length - 1; i++) {
          totalKm += haversineKm(
            ghostPoints[i][0],
            ghostPoints[i][1],
            ghostPoints[i + 1][0],
            ghostPoints[i + 1][1],
          )
        }

        // Glow underlay + qırıq-qırıq xəyalı marşrut xətti
        L.polyline(ghostPoints, {
          color: '#ffffff',
          weight: 6,
          opacity: 0.45,
          dashArray: '8, 8',
          interactive: false,
        }).addTo(group)
        L.polyline(ghostPoints, {
          color: '#0284c7',
          weight: 3.5,
          opacity: 0.95,
          dashArray: '8, 8',
          interactive: false,
        }).addTo(group)

        // Orta nöqtədə "+X km" badge
        const midLegIdx = ghostPoints.length === 3 ? 1 : 0
        const midLat = (ghostPoints[midLegIdx][0] + ghostPoints[midLegIdx + 1][0]) / 2
        const midLng = (ghostPoints[midLegIdx][1] + ghostPoints[midLegIdx + 1][1]) / 2

        L.marker([midLat, midLng], {
          icon: createDistanceBadgeIcon(totalKm),
          zIndexOffset: 1400,
          interactive: false,
        }).addTo(group)
      }
    } else if (hasOrigin && hasDest) {
      // Hələ sürücü üstündə deyil, amma xüsusi çıxış + təyinat var -> incə xəttlə bağla
      L.polyline(
        [
          [previewShipment.originLatitude!, previewShipment.originLongitude!],
          [previewShipment.latitude!, previewShipment.longitude!],
        ],
        {
          color: '#6366f1',
          weight: 2.5,
          opacity: 0.7,
          dashArray: '5, 6',
          interactive: false,
        },
      ).addTo(group)
    }
  }, [previewShipment, hoveredDriverId])

  const selectedDriverLoc = selectedDriverObj
    ? liveLocations.find((l) => l.driverId === selectedDriverObj.id)
    : undefined
  const selectedDriverIsResting = Boolean(
    selectedDriverLoc?.resting ||
      selectedDriverLoc?.isResting ||
      selectedDriverObj?.isResting ||
      focusedRoute?.resting,
  )

  return (
    <div
      className={`tms-managed-map relative min-h-0 flex-1 ${
        isDarkOsm ? 'tms-dark-osm-tiles' : ''
      }`}
    >
      <div ref={containerRef} className="h-full w-full" style={{ zIndex: 1 }} />

      {/* Sağ üst: Kompakt Xəritə Qatı Seçici */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-0.5 rounded-md border border-slate-300/90 bg-white/95 p-0.5 shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-[#111827]/95">
        <span className="hidden items-center px-1.5 text-slate-400 sm:inline-flex">
          <Layers className="h-3.5 w-3.5" />
        </span>
        {(
          [
            { key: 'auto', label: 'Avto' },
            { key: 'dark', label: 'Tünd' },
            { key: 'light', label: 'Açıq' },
            { key: 'satellite', label: 'Peyk' },
          ] as { key: MapLayerMode; label: string }[]
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setLayerMode(item.key)}
            className={`rounded px-2 py-1 text-[11px] font-semibold transition ${
              layerMode === item.key
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Sağ aşağı: Bütün Donanmanı Sığdır & Tam Ekran düymələri */}
      <div className="absolute right-3 bottom-6 z-[400] flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={handleFitFleetNow}
          title="Bütün donanmanı xəritəyə sığdır"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-md backdrop-blur-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827]/95 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Crosshair className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          Bütün Donanmanı Sığdır
        </button>

        <button
          type="button"
          onClick={onToggleMapExpanded}
          title={isMapExpanded ? 'Sol paneli geri gətir' : 'Xəritəni tam ekrana böyüt'}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-md backdrop-blur-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827]/95 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          {isMapExpanded ? (
            <>
              <Minimize2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Paneli Göstər
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Xəritəni Böyüt
            </>
          )}
        </button>
      </div>

      {/* Sol aşağı: Fokuslanmış Sürücü Marşrut Kartı */}
      {selectedDriverObj && (
        <div className="absolute bottom-6 left-3 z-[400] w-72 rounded-md border border-slate-300 bg-white/95 p-3 shadow-lg backdrop-blur-xs dark:border-slate-700 dark:bg-[#111827]/95">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {selectedDriverObj.firstName} {selectedDriverObj.lastName}
                </p>
                {selectedDriverIsResting && (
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
              onClick={onResetFleetView}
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
  )
}
