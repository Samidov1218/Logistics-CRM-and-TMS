import type {
  DriverResponse,
  EtaPrediction,
  ShipmentResponse,
  SuggestedDriver,
} from '../../types/api'

export type TelemetryFilter = 'ALL' | 'PENDING' | 'ON_ROUTE' | 'RESTING' | 'DELAY_RISK'
export type MapLayerMode = 'auto' | 'dark' | 'light' | 'satellite'
export type PendingEquipFilter = 'ALL' | 'REEFER' | 'ADR' | 'FOOD' | 'URGENT'

export const ACTIVE_LOAD_STATUSES = new Set([
  'SCHEDULED',
  'ON_ROUTE',
  'TRANSIT',
  'AT_BORDER',
  'CUSTOMS_CLEARANCE',
  'SERVICING',
])

export const MOVING_STATUSES = new Set([
  'ON_ROUTE',
  'TRANSIT',
  'AT_BORDER',
  'CUSTOMS_CLEARANCE',
  'SERVICING',
])

export interface DriverLoadStats {
  activeWeight: number
  activeVolumeM3: number
  activePallets: number
  activeShipmentsCount: number
  activeShipments: ShipmentResponse[]
}

export interface DriverRiskSummary {
  level: 'WILL_BE_LATE' | 'AT_RISK'
  count: number
  maxDelayMinutes: number | null
  predictions: EtaPrediction[]
}

export interface CapacityDeltaPreview {
  weightFromPct: number | null
  weightToPct: number | null
  weightExceeds: boolean
  volumeFromPct: number | null
  volumeToPct: number | null
  volumeExceeds: boolean
  palletFromPct: number | null
  palletToPct: number | null
  palletExceeds: boolean
}

export interface DriverDropAssessment {
  eligible: boolean
  isTopRecommended: boolean
  score: number | null
  reasons: string[]
  capacityDelta: CapacityDeltaPreview
  fromApi: boolean
}

/**
 * İki koordinat arasındakı Haversine məsafəsini (km) hesablayır.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/**
 * Seçilmiş yüklərin ünvanlarından avtomatik LTL reys adı və koridor təklifi yaradır.
 */
export function suggestLtlCorridor(shipments: ShipmentResponse[]): {
  title: string
  corridorName: string
} {
  if (shipments.length === 0) {
    return { title: 'Yeni LTL Reys', corridorName: '' }
  }

  const normalizeCity = (raw: string): string => {
    const trimmed = raw.trim()
    const firstPart = trimmed.split(',')[0]?.trim() || trimmed
    return firstPart.length > 26 ? `${firstPart.slice(0, 24)}…` : firstPart
  }

  const origins: string[] = []
  const destinations: string[] = []

  for (const s of shipments) {
    const o = normalizeCity(s.origin)
    if (o && !origins.includes(o)) origins.push(o)
    const d = normalizeCity(s.destination)
    if (d && !destinations.includes(d)) destinations.push(d)
  }

  const startLabel = origins[0] || 'Anbar'
  const destChain = destinations.slice(0, 3)
  const corridorParts = [startLabel, ...destChain.filter((d) => d !== startLabel)]
  const corridorName =
    corridorParts.length >= 2 ? corridorParts.join(' → ') : `${startLabel} → ${destinations[0] || 'Təyinat'}`
  const suffix = destinations.length > 3 ? ` (+${destinations.length - 3})` : ''
  const title = `LTL Reys: ${corridorName}${suffix}`

  return { title, corridorName: `${corridorName}${suffix}` }
}

/**
 * Backend-dən gələn uzun uyğunsuzluq səbəblərini kompakt mikro-çip mətninə çevirir.
 */
export function compactIneligibilityReason(raw: string): string {
  const lower = raw.toLowerCase()
  if (lower.includes('istirahət') || lower.includes('aetr') && lower.includes('fasilə')) {
    return 'İstirahətdədir (AETR)'
  }
  if (lower.includes('soyuducu') || lower.includes('reefer')) {
    return 'Reefer yoxdur'
  }
  if (lower.includes('qida') && (lower.includes('adr') || lower.includes('təhlükəli'))) {
    return 'ADR + Qida toqquşması'
  }
  if (lower.includes('adr') || lower.includes('təhlükəli')) {
    return 'ADR icazəsi yoxdur'
  }
  if (lower.includes('çəki') || lower.includes('həcm') || lower.includes('palet') || lower.includes('tutum')) {
    return 'Tutum aşır'
  }
  if (lower.includes('növbə') || lower.includes('shift')) {
    return 'Növbədən kənar'
  }
  if (lower.includes('sürüş limiti') || lower.includes('taxoqraf')) {
    return 'AETR limiti aşır'
  }
  return raw.length > 36 ? `${raw.slice(0, 34)}…` : raw
}

export function computeCapacityDelta(
  driver: DriverResponse,
  stats: DriverLoadStats,
  shipment: ShipmentResponse,
  suggested?: SuggestedDriver | null,
): CapacityDeltaPreview {
  const maxWeight = Number(suggested?.maxCapacity ?? driver.maxCapacity ?? 0)
  const currWeight = Number(suggested?.activeWeight ?? stats.activeWeight ?? 0)
  const addWeight = Number(shipment.weight ?? 0)

  const maxVol = Number(suggested?.maxVolumeM3 ?? driver.maxVolumeM3 ?? 0)
  const currVol = Number(suggested?.activeVolumeM3 ?? stats.activeVolumeM3 ?? 0)
  const addVol = Number(shipment.volumeM3 ?? 0)

  const maxPal = Number(suggested?.maxPalletCount ?? driver.maxPalletCount ?? 0)
  const currPal = Number(suggested?.activePallets ?? stats.activePallets ?? 0)
  const addPal = Number(shipment.palletCount ?? 0)

  const weightFromPct = maxWeight > 0 ? Math.round((currWeight / maxWeight) * 100) : null
  const weightToPct = maxWeight > 0 ? Math.round(((currWeight + addWeight) / maxWeight) * 100) : null
  const weightExceeds = maxWeight > 0 && currWeight + addWeight > maxWeight

  const volumeFromPct = maxVol > 0 && addVol > 0 ? Math.round((currVol / maxVol) * 100) : null
  const volumeToPct = maxVol > 0 && addVol > 0 ? Math.round(((currVol + addVol) / maxVol) * 100) : null
  const volumeExceeds = maxVol > 0 && addVol > 0 && currVol + addVol > maxVol

  const palletFromPct = maxPal > 0 && addPal > 0 ? Math.round((currPal / maxPal) * 100) : null
  const palletToPct = maxPal > 0 && addPal > 0 ? Math.round(((currPal + addPal) / maxPal) * 100) : null
  const palletExceeds = maxPal > 0 && addPal > 0 && currPal + addPal > maxPal

  return {
    weightFromPct,
    weightToPct,
    weightExceeds,
    volumeFromPct,
    volumeToPct,
    volumeExceeds,
    palletFromPct,
    palletToPct,
    palletExceeds,
  }
}

/**
 * Sürücünün seçilmiş/sürüklənən yük üçün canlı uyğunluğunu hesablayır
 * (`suggested-drivers` API cavabı varsa ona üstünlük verir, əks halda lokal atributlardan dərhal qiymətləndirir).
 */
export function assessDriverForShipment(
  driver: DriverResponse,
  stats: DriverLoadStats,
  shipment: ShipmentResponse,
  isResting: boolean,
  suggested: SuggestedDriver | undefined,
  topEligibleDriverId: number | null,
): DriverDropAssessment {
  const capacityDelta = computeCapacityDelta(driver, stats, shipment, suggested)

  if (suggested) {
    const reasons = new Set<string>()
    for (const raw of suggested.ineligibilityReasons ?? []) {
      reasons.add(compactIneligibilityReason(raw))
    }
    if (isResting && !reasons.has('İstirahətdədir (AETR)')) {
      reasons.add('İstirahətdədir (AETR)')
    }
    const eligible = suggested.eligible && !isResting
    return {
      eligible,
      isTopRecommended: eligible && topEligibleDriverId === driver.id,
      score: suggested.score,
      reasons: Array.from(reasons),
      capacityDelta,
      fromApi: true,
    }
  }

  // Fallback (API cavabı gələnədək ani işıqfor önizləməsi)
  const reasons: string[] = []
  if (isResting) {
    reasons.push('İstirahətdədir (AETR)')
  }
  if (shipment.requiresRefrigeration && !driver.hasRefrigeration) {
    reasons.push('Reefer yoxdur')
  }
  if (shipment.isHazmat && !driver.adrCertified) {
    reasons.push('ADR icazəsi yoxdur')
  }
  const hasExistingAdr = stats.activeShipments.some((s) => Boolean(s.isHazmat))
  const hasExistingFood = stats.activeShipments.some((s) => Boolean(s.isFoodGrade))
  if ((shipment.isHazmat && hasExistingFood) || (shipment.isFoodGrade && hasExistingAdr)) {
    reasons.push('ADR + Qida toqquşması')
  }
  if (capacityDelta.weightExceeds || capacityDelta.volumeExceeds || capacityDelta.palletExceeds) {
    reasons.push('Tutum aşır')
  }

  return {
    eligible: reasons.length === 0,
    isTopRecommended: false,
    score: null,
    reasons,
    capacityDelta,
    fromApi: false,
  }
}

export function formatClockShort(date: Date | null): string {
  if (!date) return '—'
  return date.toLocaleTimeString('az-AZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
