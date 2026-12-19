import L from 'leaflet'
import { LocateFixed } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { DriverLiveLocation, RouteStop, WarehousePoint } from '../types/api'
import { formatDateTime } from '../utils/shipmentStyles'

const DEFAULT_BAKU_CENTER: [number, number] = [40.4093, 49.8671]

export interface OsrmMetrics {
  source: 'osrm' | 'fallback' | 'none'
  distanceKm: number | null
  durationMinutes: number | null
  loading: boolean
}

interface OptimizedRouteMapProps {
  warehouse: WarehousePoint | null
  startSource?: 'WAREHOUSE' | 'ORIGIN_PICKUP' | 'CURRENT_LOCATION' | string
  stops: RouteStop[]
  selectedStopId: number | null
  liveLocation?: DriverLiveLocation | null
  isResting?: boolean
  autoFollow?: boolean
  onAutoFollowChange?: (next: boolean) => void
  onSelectStop?: (stopOrder: number) => void
  onOsrmMetricsChange?: (metrics: OsrmMetrics) => void
  onRoutePathReady?: (path: Array<[number, number]>) => void
}

function escapeHtml(text: string | null | undefined): string {
  if (!text) return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function getStopPinColor(priority: string | null | undefined): string {
  switch (priority) {
    case 'URGENT':
      return '#dc2626'
    case 'HIGH':
      return '#d97706'
    case 'LOW':
      return '#475569'
    default:
      return '#2563eb'
  }
}

function createStartPointIcon(
  label: string,
  startSource: 'WAREHOUSE' | 'ORIGIN_PICKUP' | 'CURRENT_LOCATION' | string,
): L.DivIcon {
  if (startSource === 'CURRENT_LOCATION') {
    // Canlı GPS maşın markerinin üstünü örtməyən yığcam neytral başlanğıc nöqtəsi
    return L.divIcon({
      className: 'tms-route-current-start-icon',
      html: `<div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    })
  }
  const isOriginPickup = startSource === 'ORIGIN_PICKUP'
  const shortLabel = label.length > 18 ? `${label.slice(0, 17)}…` : label
  const bg = isOriginPickup ? '#065f46' : '#0f172a'
  const dot = isOriginPickup ? '#34d399' : '#38bdf8'
  const text = isOriginPickup ? `Başlanğıc: ${escapeHtml(shortLabel)}` : 'Anbar'
  const approxWidth = Math.max(74, Math.min(185, text.length * 6.8 + 26))
  return L.divIcon({
    className: 'tms-route-warehouse-icon',
    html: `<div style="display:flex;align-items:center;gap:5px;background:${bg};color:#ffffff;padding:4px 9px;border-radius:8px;border:2px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.4);font-size:11px;font-weight:700;white-space:nowrap;">
      <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${dot};flex-shrink:0;"></span>
      <span>${text}</span>
    </div>`,
    iconSize: [approxWidth, 28],
    iconAnchor: [approxWidth / 2, 14],
  })
}

function createNumberedStopIcon(
  stopOrder: number,
  priority: string | null | undefined,
  stopType: string | null | undefined,
  selected: boolean,
): L.DivIcon {
  const isPickup = stopType === 'PICKUP'
  const bg = isPickup ? '#059669' : getStopPinColor(priority)
  const size = selected ? 36 : 30
  const radius = isPickup ? '8px' : '9999px'
  const ring = selected
    ? '0 0 0 4px rgba(37,99,235,0.28), 0 6px 14px rgba(15,23,42,0.35)'
    : '0 4px 10px rgba(15,23,42,0.3)'
  return L.divIcon({
    className: 'tms-route-stop-icon',
    html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:${radius};background:${bg};color:#ffffff;border:3px solid #ffffff;box-shadow:${ring};display:flex;align-items:center;justify-content:center;font-size:${selected ? 14 : 12}px;font-weight:800;font-family:Inter,sans-serif;">
      ${stopOrder}
      ${
        isPickup
          ? `<span style="position:absolute;top:-7px;right:-7px;width:15px;height:15px;border-radius:9999px;background:#ecfdf5;border:1.5px solid #059669;color:#047857;font-size:8px;font-weight:900;display:flex;align-items:center;justify-content:center;">Y</span>`
          : ''
      }
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function createLiveTruckIcon(status: DriverLiveLocation['status'], resting: boolean): L.DivIcon {
  const isOnline = !resting && status === 'ONLINE'
  const bg = resting ? '#b45309' : isOnline ? '#059669' : '#d97706'
  const ringColor = 'rgba(16,185,129,0.45)'

  return L.divIcon({
    className: 'tms-live-truck-icon',
    html: `<div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
      ${
        isOnline
          ? `<span class="tms-truck-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;background:${ringColor};"></span>`
          : ''
      }
      <div style="position:relative;width:36px;height:36px;border-radius:12px;background:${bg};border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;color:#ffffff;">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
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
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}

function buildTruckPopupHtml(loc: DriverLiveLocation, resting: boolean): string {
  const statusLabel = resting
    ? '<span style="color:#b45309;font-weight:700;">İstirahətdədir (AETR Fasiləsi)</span>'
    : loc.status === 'ONLINE'
      ? '<span style="color:#059669;font-weight:700;">Canlı GPS</span>'
      : '<span style="color:#d97706;font-weight:700;">Siqnal köhnəlib</span>'
  const speedText = resting
    ? '0.0 km/saat (Dayanıb)'
    : loc.currentSpeedKmh != null
      ? `${loc.currentSpeedKmh.toFixed(1)} km/saat`
      : '—'
  const updatedText = loc.lastLocationUpdatedAt ? formatDateTime(loc.lastLocationUpdatedAt) : '—'

  return `<div style="min-width:190px;font-family:Inter,sans-serif;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;">
      ${statusLabel}
      <span style="font-weight:700;color:#334155;">${escapeHtml(loc.vehiclePlate)}</span>
    </div>
    <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(loc.driverFullName)}</div>
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
      <div>Sürət: <strong>${speedText}</strong></div>
      <div>Son yenilənmə: <strong>${escapeHtml(updatedText)}</strong></div>
    </div>
  </div>`
}

/**
 * OSRM olmadıqda dayanacaqlar arasında hamar interpolasiya olunmuş simulyasiya nöqtələri yaradır.
 */
function interpolateWaypoints(waypoints: Array<[number, number]>, stepsPerSegment = 12): Array<[number, number]> {
  if (waypoints.length <= 1) return waypoints
  const result: Array<[number, number]> = []
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lat1, lng1] = waypoints[i]
    const [lat2, lng2] = waypoints[i + 1]
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment
      result.push([
        Number((lat1 + (lat2 - lat1) * t).toFixed(6)),
        Number((lng1 + (lng2 - lng1) * t).toFixed(6)),
      ])
    }
  }
  result.push(waypoints[waypoints.length - 1])
  return result
}

/**
 * Çox sıx OSRM yol koordinatlarını simulyasiya üçün rahat görünən addımlara (~25-80 nöqtə) endirir.
 */
function downsamplePathForSimulator(path: Array<[number, number]>, targetMaxPoints = 60): Array<[number, number]> {
  if (path.length <= targetMaxPoints) return path
  const step = Math.ceil(path.length / targetMaxPoints)
  const sampled: Array<[number, number]> = []
  for (let i = 0; i < path.length; i += step) {
    sampled.push(path[i])
  }
  const last = path[path.length - 1]
  const lastSampled = sampled[sampled.length - 1]
  if (lastSampled[0] !== last[0] || lastSampled[1] !== last[1]) {
    sampled.push(last)
  }
  return sampled
}

export function OptimizedRouteMap({
  warehouse,
  startSource = 'WAREHOUSE',
  stops,
  selectedStopId,
  liveLocation,
  isResting = false,
  autoFollow = false,
  onAutoFollowChange,
  onSelectStop,
  onOsrmMetricsChange,
  onRoutePathReady,
}: OptimizedRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layersGroupRef = useRef<L.LayerGroup | null>(null)
  const stopMarkersRef = useRef<Map<number, L.Marker>>(new Map())
  const truckMarkerRef = useRef<L.Marker | null>(null)
  const truckIconKeyRef = useRef<string | null>(null)
  const skipNextPanRef = useRef(false)
  const fittedGeometryKeyRef = useRef<string | null>(null)

  const autoFollowRef = useRef(autoFollow)
  autoFollowRef.current = autoFollow

  const onAutoFollowChangeRef = useRef(onAutoFollowChange)
  onAutoFollowChangeRef.current = onAutoFollowChange

  const onSelectStopRef = useRef(onSelectStop)
  onSelectStopRef.current = onSelectStop

  const onOsrmMetricsRef = useRef(onOsrmMetricsChange)
  onOsrmMetricsRef.current = onOsrmMetricsChange

  const onRoutePathReadyRef = useRef(onRoutePathReady)
  onRoutePathReadyRef.current = onRoutePathReady

  // Xəritə instansiyasını yarat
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

    const group = L.layerGroup().addTo(map)
    mapRef.current = map
    layersGroupRef.current = group

    // İstifadəçi xəritəni siçanla/barmaqla kənara çəkəndə izləmə kilidini avtomatik aç
    map.on('dragstart', () => {
      if (autoFollowRef.current) {
        onAutoFollowChangeRef.current?.(false)
      }
    })

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(container)

    const timer = window.setTimeout(() => map.invalidateSize(), 120)

    return () => {
      window.clearTimeout(timer)
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      layersGroupRef.current = null
      stopMarkersRef.current.clear()
      truckMarkerRef.current = null
      truckIconKeyRef.current = null
      fittedGeometryKeyRef.current = null
    }
  }, [])

  // Anbar + dayanacaq markerləri + OSRM real yol xətti (fallback ilə)
  useEffect(() => {
    const map = mapRef.current
    const group = layersGroupRef.current
    if (!map || !group) return

    group.clearLayers()
    stopMarkersRef.current.clear()

    const waypoints: [number, number][] = []

    const isOriginPickupStart = startSource === 'ORIGIN_PICKUP'
    const isCurrentLocationStart = startSource === 'CURRENT_LOCATION'

    if (
      warehouse &&
      typeof warehouse.latitude === 'number' &&
      typeof warehouse.longitude === 'number'
    ) {
      const whLatLng: [number, number] = [warehouse.latitude, warehouse.longitude]
      waypoints.push(whLatLng)

      const startLabel =
        warehouse.name ||
        (isCurrentLocationStart
          ? 'Cari Mövqe (Canlı GPS)'
          : isOriginPickupStart
            ? 'Yükləmə Nöqtəsi'
            : 'Şirkət Anbarı')
      const popupTitle = isCurrentLocationStart
        ? 'Marşrut Başlanğıcı (Cari Mövqe)'
        : isOriginPickupStart
          ? 'Başlanğıc (Yükləmə)'
          : 'Başlanğıc Anbarı'
      const popupTitleColor = isCurrentLocationStart
        ? '#2563eb'
        : isOriginPickupStart
          ? '#059669'
          : '#64748b'

      L.marker(whLatLng, {
        icon: createStartPointIcon(startLabel, startSource),
        zIndexOffset: isCurrentLocationStart ? 100 : 500,
      })
        .bindPopup(
          `<div style="min-width:170px;font-family:Inter,sans-serif;">
            <div style="font-size:11px;color:${popupTitleColor};font-weight:700;text-transform:uppercase;">${popupTitle}</div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(startLabel)}</div>
            <div style="font-size:11px;color:#475569;margin-top:4px;">${warehouse.latitude.toFixed(4)}, ${warehouse.longitude.toFixed(4)}</div>
          </div>`,
        )
        .addTo(group)
    }

    stops.forEach((stop) => {
      if (typeof stop.latitude !== 'number' || typeof stop.longitude !== 'number') return
      const stopLatLng: [number, number] = [stop.latitude, stop.longitude]
      waypoints.push(stopLatLng)

      const isPickup = stop.stopType === 'PICKUP'
      const stopTypeLabel = isPickup ? 'Yükləmə' : 'Boşaltma'
      const stopTypeColor = isPickup ? '#059669' : '#2563eb'

      const marker = L.marker(stopLatLng, {
        icon: createNumberedStopIcon(
          stop.stopOrder,
          stop.priority,
          stop.stopType,
          stop.stopOrder === selectedStopId,
        ),
        zIndexOffset: 200 + stop.stopOrder,
      })
        .bindPopup(
          `<div style="min-width:210px;font-family:Inter,sans-serif;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span style="font-size:11px;font-weight:700;color:${stopTypeColor};">${stopTypeLabel} · Dayanacaq #${stop.stopOrder}</span>
              <span style="font-size:11px;font-weight:600;color:#475569;">${escapeHtml(stop.priorityDisplayName || stop.priority || 'Normal')}</span>
            </div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:4px;font-family:monospace;">${escapeHtml(stop.trackingNumber)}</div>
            <div style="font-size:12px;color:#334155;margin-top:3px;">${escapeHtml(stop.destination)}</div>
            ${stop.customerCompanyName ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">Müştəri: ${escapeHtml(stop.customerCompanyName)}</div>` : ''}
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#334155;">
              <div>Bu mərhələ: <strong>${stop.legDistanceKm.toFixed(2)} km</strong></div>
              <div>Cəmi məsafə: <strong>${stop.cumulativeDistanceKm.toFixed(2)} km</strong></div>
            </div>
          </div>`,
        )
        .addTo(group)

      marker.on('click', () => {
        onSelectStopRef.current?.(stop.stopOrder)
      })

      stopMarkersRef.current.set(stop.stopOrder, marker)
    })

    const geometryKey = `${startSource}:${warehouse?.latitude ?? ''},${warehouse?.longitude ?? ''}|${stops
      .map((s) => `${s.stopOrder}:${s.stopType ?? ''}:${s.latitude},${s.longitude}`)
      .join('|')}`

    if (fittedGeometryKeyRef.current !== geometryKey) {
      fittedGeometryKeyRef.current = geometryKey
      if (waypoints.length === 1) {
        map.setView(waypoints[0], 12)
      } else if (waypoints.length > 1) {
        map.fitBounds(L.latLngBounds(waypoints), { padding: [45, 45], maxZoom: 14 })
      } else {
        map.setView(DEFAULT_BAKU_CENTER, 11)
      }
    }

    if (waypoints.length < 2) {
      onOsrmMetricsRef.current?.({
        source: 'none',
        distanceKm: null,
        durationMinutes: null,
        loading: false,
      })
      onRoutePathReadyRef.current?.(waypoints)
      return
    }

    // OSRM real avtomobil yolu sorğusu (xəta olduqda avtomatik qırıq düz xətt fallback)
    const abortController = new AbortController()
    const timeoutId = window.setTimeout(() => abortController.abort(), 8000)

    const drawFallbackPolyline = () => {
      if (!layersGroupRef.current) return
      L.polyline(waypoints, {
        color: '#64748b',
        weight: 4,
        opacity: 0.85,
        dashArray: '8, 8',
      }).addTo(layersGroupRef.current)
      onOsrmMetricsRef.current?.({
        source: 'fallback',
        distanceKm: null,
        durationMinutes: null,
        loading: false,
      })
      onRoutePathReadyRef.current?.(interpolateWaypoints(waypoints, 12))
    }

    onOsrmMetricsRef.current?.({
      source: 'none',
      distanceKm: null,
      durationMinutes: null,
      loading: true,
    })

    const coordsString = waypoints.map(([lat, lng]) => `${lng},${lat}`).join(';')
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsString}?overview=full&geometries=geojson`

    fetch(osrmUrl, { signal: abortController.signal })
      .then((res) => {
        if (!res.ok) throw new Error('OSRM error')
        return res.json()
      })
      .then(
        (data: {
          code?: string
          routes?: Array<{
            distance?: number
            duration?: number
            geometry?: { coordinates?: Array<[number, number]> }
          }>
        }) => {
          if (abortController.signal.aborted) return
          const firstRoute = data?.routes?.[0]
          const geoCoords = firstRoute?.geometry?.coordinates
          if (data?.code !== 'Ok' || !geoCoords || geoCoords.length < 2) {
            drawFallbackPolyline()
            return
          }

          const latLngPath: [number, number][] = geoCoords.map(([lng, lat]) => [lat, lng])
          if (layersGroupRef.current) {
            L.polyline(latLngPath, {
              color: '#ffffff',
              weight: 8,
              opacity: 0.75,
            }).addTo(layersGroupRef.current)
            const routeLine = L.polyline(latLngPath, {
              color: '#2563eb',
              weight: 4.5,
              opacity: 0.95,
            }).addTo(layersGroupRef.current)
            map.fitBounds(routeLine.getBounds(), { padding: [45, 45], maxZoom: 14 })
          }

          const km =
            typeof firstRoute.distance === 'number'
              ? Number((firstRoute.distance / 1000).toFixed(2))
              : null
          const mins =
            typeof firstRoute.duration === 'number' ? Math.round(firstRoute.duration / 60) : null

          onOsrmMetricsRef.current?.({
            source: 'osrm',
            distanceKm: km,
            durationMinutes: mins,
            loading: false,
          })
          onRoutePathReadyRef.current?.(downsamplePathForSimulator(latLngPath, 60))
        },
      )
      .catch(() => {
        if (!abortController.signal.aborted || layersGroupRef.current) {
          drawFallbackPolyline()
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId)
      })

    return () => {
      window.clearTimeout(timeoutId)
      abortController.abort()
    }
    // selectedStopId və liveLocation ayrıca effektlərlə yenilənir ki, xəritə zoom/pan sıfırlanmasın
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse, startSource, stops])

  // Canlı yük maşını markerini xəritənin zoom/pan vəziyyətini pozmadan yenilə
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const hasCoords =
      liveLocation != null &&
      typeof liveLocation.currentLatitude === 'number' &&
      typeof liveLocation.currentLongitude === 'number'

    if (!hasCoords) {
      if (truckMarkerRef.current) {
        truckMarkerRef.current.remove()
        truckMarkerRef.current = null
        truckIconKeyRef.current = null
      }
      return
    }

    const effectiveResting = Boolean(isResting || liveLocation.resting || liveLocation.isResting)
    const iconKey = `${liveLocation.status}:${effectiveResting}`
    const pos: [number, number] = [liveLocation.currentLatitude!, liveLocation.currentLongitude!]
    const popupHtml = buildTruckPopupHtml(liveLocation, effectiveResting)

    if (!truckMarkerRef.current) {
      const marker = L.marker(pos, {
        icon: createLiveTruckIcon(liveLocation.status, effectiveResting),
        zIndexOffset: 1000,
      })
        .bindPopup(popupHtml)
        .addTo(map)
      truckMarkerRef.current = marker
      truckIconKeyRef.current = iconKey
    } else {
      truckMarkerRef.current.setLatLng(pos)
      if (truckIconKeyRef.current !== iconKey) {
        truckMarkerRef.current.setIcon(createLiveTruckIcon(liveLocation.status, effectiveResting))
        truckIconKeyRef.current = iconKey
      }
      truckMarkerRef.current.setPopupContent(popupHtml)
    }

    // Yalnız "Maşını izlə" (autoFollow) aktivdirsə yumşaq şəkildə maşına fokusla (zoom-u dəyişmədən)
    if (autoFollow) {
      if (skipNextPanRef.current) {
        skipNextPanRef.current = false
      } else {
        map.panTo(pos, { animate: true })
      }
    }
  }, [liveLocation, isResting, autoFollow])

  // Seçilmiş dayanacaq dəyişəndə xəritəni ora yönəlt və popup-ı aç
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    stops.forEach((stop) => {
      const marker = stopMarkersRef.current.get(stop.stopOrder)
      if (!marker) return
      const isSelected = stop.stopOrder === selectedStopId
      marker.setIcon(
        createNumberedStopIcon(stop.stopOrder, stop.priority, stop.stopType, isSelected),
      )
      if (isSelected) {
        map.panTo(marker.getLatLng(), { animate: true })
        marker.openPopup()
      }
    })
  }, [selectedStopId, stops])

  const hasLiveTruckCoords =
    liveLocation != null &&
    typeof liveLocation.currentLatitude === 'number' &&
    typeof liveLocation.currentLongitude === 'number'

  const handleCenterOnTruck = () => {
    const map = mapRef.current
    if (!map || !hasLiveTruckCoords || !liveLocation) return
    const pos: [number, number] = [liveLocation.currentLatitude!, liveLocation.currentLongitude!]
    skipNextPanRef.current = true
    map.flyTo(pos, 15, { duration: 0.75 })
    onAutoFollowChange?.(true)
  }

  return (
    <div className="relative h-[480px] w-full overflow-hidden rounded-md border border-slate-200 bg-slate-200 dark:border-[#1F2937] dark:bg-[#0B1120]">
      <div ref={containerRef} className="h-full w-full" style={{ zIndex: 1 }} />

      {/* Sağ aşağı künc: Mərkəzlə / Maşını İzlə ikonu */}
      <button
        type="button"
        onClick={handleCenterOnTruck}
        disabled={!hasLiveTruckCoords}
        title={
          !hasLiveTruckCoords
            ? 'Canlı GPS siqnalı gözlənilir'
            : autoFollow
              ? 'Maşın izlənir (kilidli) — yenidən mərkəzlə'
              : 'Maşına yaxınlaş və izlə'
        }
        aria-label="Mərkəzlə / Maşını İzlə"
        className={`absolute right-3 bottom-6 z-[400] inline-flex h-9 w-9 items-center justify-center rounded-md border shadow-md transition disabled:cursor-not-allowed disabled:opacity-45 ${
          autoFollow
            ? 'border-blue-700 bg-blue-600 text-white hover:bg-blue-700'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-blue-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-blue-400'
        }`}
      >
        <LocateFixed className="h-4 w-4" />
      </button>
    </div>
  )
}
