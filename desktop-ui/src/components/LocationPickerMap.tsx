import L from 'leaflet'
import { Crosshair, Loader2, MapPin, Search, Trash2, Warehouse } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { getCompanySettingsApi } from '../api/companyApi'

const DEFAULT_BAKU_CENTER: [number, number] = [40.4093, 49.8671]

interface NominatimAddress {
  road?: string
  house_number?: string
  suburb?: string
  neighbourhood?: string
  city_district?: string
  city?: string
  town?: string
  village?: string
  state?: string
  country?: string
}

interface NominatimResult {
  place_id: number
  display_name: string
  lat: string
  lon: string
  address?: NominatimAddress
}

function formatNominatimDisplay(item: NominatimResult): { title: string; subtitle: string } {
  const addr = item.address
  if (addr) {
    const street = [addr.road, addr.house_number].filter(Boolean).join(' ')
    const locality = addr.city || addr.town || addr.village || addr.state
    const area = addr.suburb || addr.neighbourhood || addr.city_district
    const primaryParts = [street, area, locality].filter(Boolean)
    if (primaryParts.length > 0) {
      const title = primaryParts.slice(0, 2).join(', ')
      const rest = [
        ...primaryParts.slice(2),
        addr.state && addr.state !== locality ? addr.state : undefined,
        addr.country,
      ].filter(Boolean)
      return {
        title,
        subtitle: rest.join(', ') || item.display_name,
      }
    }
  }
  const parts = item.display_name.split(',').map((p) => p.trim()).filter(Boolean)
  return {
    title: parts.slice(0, 2).join(', ') || item.display_name,
    subtitle: parts.slice(2).join(', '),
  }
}

interface LocationPickerMapProps {
  latitude: number | null
  longitude: number | null
  onChange: (lat: number, lng: number) => void
  onClear?: () => void
  onPlaceSelected?: (displayName: string) => void
  heightClass?: string
  readOnly?: boolean
  title?: string
  showWarehouseReference?: boolean
}

function createDestinationPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tms-destination-pin',
    html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      <div style="width:26px;height:26px;border-radius:9999px;background:#dc2626;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(220,38,38,0.45);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div>
      </div>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  })
}

function createWarehousePinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'tms-warehouse-pin',
    html: `<div style="width:28px;height:28px;border-radius:10px;background:#1e3a8a;border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(30,58,138,0.4);display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:12px;font-weight:700;">A</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

export function LocationPickerMap({
  latitude,
  longitude,
  onChange,
  onClear,
  onPlaceSelected,
  heightClass = 'h-64',
  readOnly = false,
  title = 'Xəritədən təyinat nöqtəsini seçin',
  showWarehouseReference = true,
}: LocationPickerMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const destinationMarkerRef = useRef<L.Marker | null>(null)
  const warehouseMarkerRef = useRef<L.Marker | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const readOnlyRef = useRef(readOnly)
  readOnlyRef.current = readOnly

  const [warehouseCenter, setWarehouseCenter] = useState<[number, number]>(DEFAULT_BAKU_CENTER)
  const [warehouseName, setWarehouseName] = useState<string>('Bakı (Standart Mərkəz)')

  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([])
  const [searchError, setSearchError] = useState<string | null>(null)

  // Şirkət anbar koordinatlarını çək (əlçatan deyilsə Bakı default qalır)
  useEffect(() => {
    let cancelled = false
    getCompanySettingsApi()
      .then((settings) => {
        if (cancelled) return
        if (
          typeof settings.warehouseLatitude === 'number' &&
          typeof settings.warehouseLongitude === 'number' &&
          Number.isFinite(settings.warehouseLatitude) &&
          Number.isFinite(settings.warehouseLongitude)
        ) {
          setWarehouseCenter([settings.warehouseLatitude, settings.warehouseLongitude])
          setWarehouseName(settings.warehouseName || 'Şirkət Anbarı')
        }
      })
      .catch(() => {
        // Default Bakı mərkəzi ilə davam et
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Leaflet xəritəsini yarat və təmizlə
  useEffect(() => {
    const container = mapContainerRef.current
    if (!container) return

    const initialCenter: [number, number] =
      latitude != null && longitude != null ? [latitude, longitude] : warehouseCenter

    const map = L.map(container, {
      center: initialCenter,
      zoom: latitude != null && longitude != null ? 13 : 11,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (readOnlyRef.current) return
      const lat = Number(event.latlng.lat.toFixed(6))
      const lng = Number(event.latlng.lng.toFixed(6))
      onChangeRef.current(lat, lng)
    })

    mapRef.current = map

    // Modal daxilində ölçünü düzgün hesablamaq üçün invalidateSize + ResizeObserver
    const timer = window.setTimeout(() => {
      map.invalidateSize()
    }, 150)

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(container)

    return () => {
      window.clearTimeout(timer)
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      destinationMarkerRef.current = null
      warehouseMarkerRef.current = null
    }
    // Xəritə yalnız mount/unmount zamanı yaranır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Anbar markerini və başlanğıc mərkəzi yenilə (əgər nöqtə hələ seçilməyibsə)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (warehouseMarkerRef.current) {
      warehouseMarkerRef.current.remove()
      warehouseMarkerRef.current = null
    }

    if (showWarehouseReference) {
      const whMarker = L.marker(warehouseCenter, {
        icon: createWarehousePinIcon(),
        interactive: true,
      })
        .addTo(map)
        .bindTooltip(`Anbar: ${warehouseName}`, { direction: 'top', offset: [0, -14] })
      warehouseMarkerRef.current = whMarker
    }

    if (latitude == null || longitude == null) {
      map.setView(warehouseCenter, 11, { animate: false })
    }
  }, [warehouseCenter, warehouseName, latitude, longitude, showWarehouseReference])

  // Seçilmiş təyinat markerini sinxronlaşdır
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (latitude == null || longitude == null) {
      if (destinationMarkerRef.current) {
        destinationMarkerRef.current.remove()
        destinationMarkerRef.current = null
      }
      return
    }

    const pos: [number, number] = [latitude, longitude]

    if (!destinationMarkerRef.current) {
      const marker = L.marker(pos, {
        draggable: !readOnly,
        icon: createDestinationPinIcon(),
      }).addTo(map)

      marker.bindTooltip(
        readOnly ? 'Seçilmiş konum (yalnız baxış)' : 'Seçilmiş nöqtə (sürükləyə bilərsiniz)',
        {
          direction: 'top',
          offset: [0, -16],
        },
      )

      marker.on('dragend', () => {
        if (readOnlyRef.current) return
        const ll = marker.getLatLng()
        onChangeRef.current(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)))
      })

      destinationMarkerRef.current = marker
      map.setView(pos, 13, { animate: false })
    } else {
      destinationMarkerRef.current.setLatLng(pos)
      if (readOnly) {
        destinationMarkerRef.current.dragging?.disable()
      } else {
        destinationMarkerRef.current.dragging?.enable()
      }
    }
  }, [latitude, longitude, readOnly])

  const handleAddressSearch = async () => {
    const query = searchQuery.trim()
    if (!query) {
      setSearchResults([])
      setSearchError(null)
      return
    }

    setSearching(true)
    setSearchError(null)
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&accept-language=az&q=${encodeURIComponent(query)}`
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      })
      if (!response.ok) {
        throw new Error('Nominatim cavab vermədi')
      }
      const results = (await response.json()) as NominatimResult[]
      setSearchResults(results)
      if (results.length === 0) {
        setSearchError('Bu ünvan üzrə nəticə tapılmadı. Daha ümumi adla yoxlayın.')
      }
    } catch {
      setSearchError('Ünvan axtarışı hazırda əlçatan deyil. Xəritədən birbaşa klikləyib seçə bilərsiniz.')
      setSearchResults([])
    } finally {
      setSearching(false)
    }
  }

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleAddressSearch()
    }
  }

  const handleSelectResult = (item: NominatimResult) => {
    const lat = Number(Number(item.lat).toFixed(6))
    const lng = Number(Number(item.lon).toFixed(6))
    if (Number.isNaN(lat) || Number.isNaN(lng)) return

    const formatted = formatNominatimDisplay(item)
    onChange(lat, lng)
    onPlaceSelected?.(formatted.title)
    setSearchResults([])
    setSearchError(null)

    if (mapRef.current) {
      mapRef.current.setView([lat, lng], 14, { animate: true })
    }
  }

  const handleCenterOnWarehouse = () => {
    mapRef.current?.setView(warehouseCenter, 12, { animate: true })
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <MapPin className="h-4 w-4 text-rose-600" />
          {title}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          {showWarehouseReference && (
            <button
              type="button"
              onClick={handleCenterOnWarehouse}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-600 transition hover:bg-slate-100"
              title="Anbar mərkəzinə qayıt"
            >
              <Warehouse className="h-3 w-3 text-blue-700" />
              Anbara fokusla
            </button>
          )}
          {!readOnly && latitude != null && longitude != null && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 font-medium text-rose-600 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3 w-3" />
              Təmizlə
            </button>
          )}
        </div>
      </div>

      {/* Ünvan axtarış xanası (yalnız redaktə rejimində aktivdir, Enter və ya Axtar düyməsi ilə sorğu atır) */}
      {!readOnly && (
        <div className="relative">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Ünvan axtar (məs: Sumqayıt, Gəncə mərkəz, Tbilisi) — Enter basın"
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleAddressSearch()}
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {searching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Axtar
            </button>
          </div>

          {searchError && (
            <p className="mt-1.5 text-[11px] font-medium text-amber-700">{searchError}</p>
          )}

          {searchResults.length > 0 && (
            <ul className="absolute right-0 left-0 z-[1000] mt-1.5 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {searchResults.map((item) => {
                const formatted = formatNominatimDisplay(item)
                return (
                  <li key={item.place_id}>
                    <button
                      type="button"
                      onClick={() => handleSelectResult(item)}
                      className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-blue-50"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-slate-900">
                          {formatted.title}
                        </span>
                        {formatted.subtitle && (
                          <span className="block truncate text-[11px] text-slate-500">
                            {formatted.subtitle}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {/* Leaflet xəritə konteyneri */}
      <div
        ref={mapContainerRef}
        className={`${heightClass} w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-200`}
        style={{ zIndex: 1 }}
      />

      {/* Seçilmiş koordinat xülasəsi */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        {latitude != null && longitude != null ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 tabular-nums">
            <Crosshair className="h-3.5 w-3.5" />
            Seçilmiş konum: {latitude.toFixed(6)}, {longitude.toFixed(6)}
          </span>
        ) : (
          <span>Xəritədə istənilən yerə klikləyin və ya yuxarıdan ünvan axtarın.</span>
        )}
        <span className="text-slate-400">
          {readOnly ? 'Yalnız baxış rejimi' : 'Pin-i sürükləyib dəqiqləşdirmək olar'}
        </span>
      </div>
    </div>
  )
}
