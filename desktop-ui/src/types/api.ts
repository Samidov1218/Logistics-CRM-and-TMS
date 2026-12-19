export type Role = 'ADMIN' | 'DISPATCHER' | 'DRIVER' | 'CUSTOMER'

export interface AuthenticationRequest {
  email: string
  password: string
}

export interface CompanyRegisterRequest {
  companyName: string
  taxNumber: string
  address?: string
  contactPhone?: string
  adminEmail: string
  adminPassword: string
}

export interface RefreshTokenRequest {
  refreshToken: string
}

export interface AuthenticationResponse {
  token: string
  refreshToken: string
}

export interface UserProfileResponse {
  id: number
  email: string
  role: Role
  companyId: number | null
  companyName: string | null
  driverId: number | null
  customerId: number | null
}

export interface StatusOption {
  code: string
  displayName: string
  internationalOnly: boolean
}

export interface PriorityOption {
  code: string
  displayName: string
  multiplier: number
}

export interface SimpleOption {
  code: string
  displayName: string
}

export interface EnumMetadataResponse {
  statuses: StatusOption[]
  priorities: PriorityOption[]
  shipmentTypes: SimpleOption[]
  roles: SimpleOption[]
}

export interface DashboardResponse {
  totalShipments: number
  pendingShipments: number
  deliveredShipments: number
  inTransitShipments: number
  failedShipments: number
  lateShipments: number
  onTimeDeliveryRate: number

  domesticShipments: number
  internationalShipments: number
  domesticRevenue: number
  internationalRevenue: number

  totalCustomers: number
  totalDrivers: number
  restingDrivers: number

  totalDistanceKm: number
  totalRevenue: number
  totalFuelSurcharge: number
  totalInternationalFee: number
  totalDetentionFee: number
  totalInternalCost: number
  totalNetProfit: number
  averageMarginPercent: number
  lossMakingShipments: number
  currency: string

  statusCounts: Record<string, number>
}

export interface ApiErrorResponse {
  timestamp?: string
  status: number
  error?: string
  message: string
  fieldErrors?: Record<string, string>
}

export interface PageResponse<T> {
  content: T[]
  totalElements: number
  totalPages: number
  size: number
  number: number
  first: boolean
  last: boolean
  empty: boolean
}

export interface CustomerResponse {
  id: number
  companyName: string
  fullName: string
  phone: string | null
  email: string
  address: string | null
  portalUserId: number | null
}

export interface DriverResponse {
  id: number
  firstName: string
  lastName: string
  phone: string
  email: string
  vehiclePlate: string
  maxCapacity: number | null
  maxVolumeM3: number | null
  maxPalletCount: number | null
  hasRefrigeration: boolean | null
  adrCertified: boolean | null
  isResting: boolean | null
  shiftStart: string | null
  shiftEnd: string | null
  userId: number | null
}

export interface ShipmentResponse {
  id: number
  trackingNumber: string
  origin: string
  destination: string
  weight: number
  volumeM3: number | null
  palletCount: number | null
  requiresRefrigeration: boolean | null
  isHazmat: boolean | null
  isFoodGrade: boolean | null
  tripId: number | null
  tripNumber: string | null
  isInternational: boolean | null
  distanceKm: number | null

  freightCost: number | null
  currency: string | null
  fuelSurcharge: number | null
  internationalFee: number | null
  detentionFee: number | null
  totalCost: number | null

  // SAP TM: Daxili xərclər və xalis mənfəət
  carrierCost: number | null
  actualFuelCost: number | null
  tollAndOtherCost: number | null
  totalInternalCost: number | null
  netProfit: number | null
  marginPercent: number | null
  lossMaking: boolean

  // SAP TM: Boşdayanma (Demurrage / Detention) taymeri
  waitingStartedAt: string | null
  waitingEndedAt: string | null
  freeWaitingMinutes: number | null
  detentionRatePerHour: number | null
  waitingMinutes: number | null

  status: string
  statusDisplayName: string | null
  allowedNextStatuses: SimpleOption[] | null

  driver: DriverResponse | null

  originLatitude?: number | null
  originLongitude?: number | null
  latitude: number | null
  longitude: number | null
  scheduledAt: string | null
  timeWindowStart: string | null
  timeWindowEnd: string | null

  priority: string | null
  priorityDisplayName: string | null

  type: string | null
  typeDisplayName: string | null

  customerId: number | null
  customerCompanyName: string | null
  customerFullName: string | null

  deliveredAt: string | null
  arrivedAtDestinationAt?: string | null
  driverResting?: boolean
  driverRestStartedAt?: string | null
  isLate: boolean | null
  receiverName: string | null
  deliveryNote: string | null
  deliveryPhotoUrl: string | null
  customsDeclarationNumber: string | null

  createdAt: string | null
  updatedAt: string | null
}

export interface ShipmentRequest {
  trackingNumber?: string
  isInternational: boolean
  origin: string
  destination: string
  weight: number
  customerId: number
  originLatitude?: number | null
  originLongitude?: number | null
  latitude?: number | null
  longitude?: number | null
  scheduledAt?: string | null
  timeWindowStart?: string | null
  timeWindowEnd?: string | null
  priority?: string
  type?: string
  customsDeclarationNumber?: string | null
  volumeM3?: number | null
  palletCount?: number | null
  requiresRefrigeration?: boolean
  isHazmat?: boolean
  isFoodGrade?: boolean
}

export interface ShipmentUpdateRequest {
  isInternational: boolean
  origin: string
  destination: string
  weight: number
  originLatitude?: number | null
  originLongitude?: number | null
  latitude?: number | null
  longitude?: number | null
  scheduledAt?: string | null
  timeWindowStart?: string | null
  timeWindowEnd?: string | null
  priority?: string
  type?: string
  customsDeclarationNumber?: string | null
  volumeM3?: number | null
  palletCount?: number | null
  requiresRefrigeration?: boolean
  isHazmat?: boolean
  isFoodGrade?: boolean
}

export interface ShipmentEstimateRequest {
  originLatitude?: number | null
  originLongitude?: number | null
  latitude?: number | null
  longitude?: number | null
  isInternational: boolean
  priority?: string
}

export interface ShipmentEstimateResponse {
  warehouseName: string
  distanceKm: number
  isInternational: boolean
  priority: string
  priorityDisplayName: string
  appliedTariffPerKm: number
  freightCost: number
  fuelSurcharge: number
  internationalFee: number
  totalCost: number
  currency: string
}

export interface SuggestedDriver {
  driverId: number
  fullName: string
  phone: string
  vehiclePlate: string
  maxCapacity: number | null
  activeWeight: number | null
  remainingCapacity: number | null
  maxVolumeM3: number | null
  activeVolumeM3: number | null
  remainingVolumeM3: number | null
  maxPalletCount: number | null
  activePallets: number | null
  remainingPallets: number | null
  hasRefrigeration: boolean | null
  adrCertified: boolean | null
  activeShipmentsCount: number
  isResting: boolean | null
  shiftStart: string | null
  shiftEnd: string | null
  eligible: boolean
  score: number
  aetrWarningLevel: string | null
  remainingDailyDrivingMinutes: number
  ineligibilityReasons: string[]
}

export interface ShipmentHistoryItem {
  id: number
  status: string
  description: string | null
  timestamp: string
}

export interface CompleteDeliveryRequest {
  receiverName?: string
  deliveryNote?: string
  deliveryPhotoUrl?: string
}

export interface CompanySettingsResponse {
  warehouseName: string
  warehouseLatitude: number
  warehouseLongitude: number
  domesticTariffPerKm: number
  internationalTariffPerKm: number
  internationalFixedFee: number
  fuelSurchargeRate: number
  minimumCharge: number
  roadFactor: number
  currency: string
  timezone: string
  companyPhone?: string | null
  companyEmail?: string | null
  companyWebsite?: string | null
  taxId?: string | null
  invoiceNotes?: string | null
  logoPath?: string | null
  defaultFreeWaitingMinutes?: number | null
  defaultDetentionRatePerHour?: number | null
}

export interface CustomerRequest {
  companyName: string
  fullName: string
  phone?: string | null
  email: string
  address?: string | null
}

export interface DriverRequest {
  firstName: string
  lastName: string
  phone: string
  email: string
  vehiclePlate: string
  maxCapacity?: number | null
  maxVolumeM3?: number | null
  maxPalletCount?: number | null
  hasRefrigeration?: boolean | null
  adrCertified?: boolean | null
  shiftStart?: string | null
  shiftEnd?: string | null
}

export interface WarehousePoint {
  name: string
  latitude: number
  longitude: number
}

export interface RouteStop {
  stopOrder: number
  stopType?: 'PICKUP' | 'DELIVERY' | string
  shipmentId: number
  trackingNumber: string
  status: string
  statusDisplayName: string | null
  priority: string | null
  priorityDisplayName: string | null
  destination: string
  customerCompanyName: string | null
  weight: number | null
  latitude: number
  longitude: number
  timeWindowStart: string | null
  timeWindowEnd: string | null
  legDistanceKm: number
  cumulativeDistanceKm: number
}

export interface UnroutableShipment {
  shipmentId: number
  trackingNumber: string
  destination: string
  priority: string | null
  status: string
  reason: string
}

export interface OptimizedRouteResponse {
  driverId: number
  driverFullName: string
  vehiclePlate: string
  resting: boolean
  startWarehouse: WarehousePoint | null
  startPointName?: string | null
  startLatitude?: number | null
  startLongitude?: number | null
  startSource?: 'WAREHOUSE' | 'ORIGIN_PICKUP' | 'CURRENT_LOCATION' | string
  roadFactor: number
  totalStops: number
  totalRouteDistanceKm: number
  estimatedTotalMinutes: number
  stops: RouteStop[]
  unroutableShipments: UnroutableShipment[]
}

export type TachographWarningLevel = 'OK' | 'WARNING' | 'VIOLATION'

export interface TachographStatus {
  driverId: number
  driverFullName: string
  vehiclePlate: string
  isResting: boolean
  activeSessionType: string | null
  activeSessionStartedAt: string | null

  continuousDrivingMinutes: number
  dailyDrivingMinutes: number
  remainingContinuousMinutes: number
  remainingDailyMinutes: number

  maxContinuousDrivingMinutes: number
  maxDailyDrivingMinutes: number
  requiredBreakMinutes: number

  warningLevel: TachographWarningLevel
  warningLevelDisplayName: string
  warningMessage: string
}

export type DriverLocationStatus = 'ONLINE' | 'STALE' | 'OFFLINE'

export interface DriverLocationUpdateRequest {
  latitude: number
  longitude: number
  speedKmh?: number | null
}

export interface DriverLiveLocation {
  driverId: number
  driverFullName: string
  vehiclePlate: string
  isResting: boolean
  resting: boolean
  currentLatitude: number | null
  currentLongitude: number | null
  currentSpeedKmh: number | null
  lastLocationUpdatedAt: string | null
  secondsSinceLastUpdate: number | null
  status: DriverLocationStatus
}

export type StaffRole = 'ADMIN' | 'DISPATCHER' | 'DRIVER'

export interface StaffResponse {
  id: number
  email: string
  role: Role
  roleDisplayName: string | null
  companyName: string | null
  driverId: number | null
  active: boolean
}

export interface CreateStaffRequest {
  email: string
  password: string
  role: StaffRole
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
  vehiclePlate?: string | null
  maxCapacity?: number | null
  shiftStart?: string | null
  shiftEnd?: string | null
}

export interface CompanyProfileResponse {
  id: number
  name: string
  taxNumber: string
  address: string | null
  contactEmail: string | null
  contactPhone: string | null
  active?: boolean
  createdAt: string | null
}

export interface CompanyProfileUpdateRequest {
  name: string
  address?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
}

export interface CompanySettingsUpdateRequest {
  warehouseName: string
  warehouseLatitude: number
  warehouseLongitude: number
  domesticTariffPerKm: number
  internationalTariffPerKm: number
  internationalFixedFee: number
  fuelSurchargeRate: number
  minimumCharge: number
  roadFactor: number
  currency: string
  timezone: string
  companyPhone?: string | null
  companyEmail?: string | null
  companyWebsite?: string | null
  taxId?: string | null
  invoiceNotes?: string | null
  defaultFreeWaitingMinutes?: number | null
  defaultDetentionRatePerHour?: number | null
}

// =========================================================================
// SAP TM: Yük Daxili Xərcləri (ShipmentFinancialsRequestDto)
// =========================================================================
export interface ShipmentFinancialsRequest {
  carrierCost?: number | null
  actualFuelCost?: number | null
  tollAndOtherCost?: number | null
}

// =========================================================================
// Pipeline CRM: Satış Borusu (Quotes)
// =========================================================================
export type QuoteStage = 'NEW_INQUIRY' | 'QUOTED' | 'NEGOTIATION' | 'WON' | 'LOST'

export type QuoteRottingStatus = 'FRESH' | 'WARNING' | 'ROTTING'

export interface SalesQuoteRequest {
  customerId?: number | null
  prospectCompanyName?: string | null
  prospectContactName?: string | null
  prospectPhone?: string | null
  prospectEmail?: string | null
  origin: string
  destination: string
  originLatitude?: number | null
  originLongitude?: number | null
  latitude?: number | null
  longitude?: number | null
  weight: number
  isInternational?: boolean
  priority?: string
  estimatedRevenue?: number | null
  estimatedCost?: number | null
  winProbability?: number | null
  stage?: QuoteStage
  expectedCloseDate?: string | null
  notes?: string | null
  lostReason?: string | null
}

export interface SalesQuoteResponse {
  id: number
  quoteNumber: string

  customerId: number | null
  customerCompanyName: string | null
  customerFullName: string | null

  prospectCompanyName: string | null
  prospectContactName: string | null
  prospectPhone: string | null
  prospectEmail: string | null

  origin: string
  destination: string
  originLatitude?: number | null
  originLongitude?: number | null
  latitude: number | null
  longitude: number | null
  weight: number
  isInternational: boolean | null
  priority: string | null
  priorityDisplayName: string | null

  estimatedRevenue: number | null
  estimatedCost: number | null
  estimatedProfit: number | null
  weightedRevenue: number | null
  currency: string

  winProbability: number | null
  stage: QuoteStage
  stageDisplayName: string
  stageUpdatedAt: string | null

  rottingStatus: QuoteRottingStatus
  rottingStatusDisplayName: string
  hoursInCurrentStage: number

  expectedCloseDate: string | null
  notes: string | null
  lostReason: string | null
  convertedShipmentId: number | null

  createdAt: string | null
  updatedAt: string | null
}

export interface QuoteStageUpdateRequest {
  stage: QuoteStage
  winProbability?: number | null
  lostReason?: string | null
}

export interface PipelineStageSummary {
  stage: QuoteStage
  stageDisplayName: string
  count: number
  totalValue: number
  weightedValue: number
  warningCount: number
  rottingCount: number
}

export interface PipelineSummaryResponse {
  totalQuotes: number
  activeQuotes: number
  wonQuotes: number
  lostQuotes: number

  totalPipelineValue: number
  weightedForecast: number
  wonRevenue: number
  currency: string

  warningCount: number
  rottingCount: number

  stages: PipelineStageSummary[]
}

// =========================================================================
// Müştəri Portalı (CustomerOrderRequestDto)
// =========================================================================
export interface CustomerOrderRequest {
  isInternational?: boolean
  origin: string
  destination: string
  weight: number
  originLatitude?: number | null
  originLongitude?: number | null
  latitude?: number | null
  longitude?: number | null
  timeWindowStart?: string | null
  timeWindowEnd?: string | null
  priority?: string
  type?: string
  customsDeclarationNumber?: string | null
}

// =========================================================================
// SAP TM Pillə 3: LTL Reys Konsolidasiyası (Trips / Freight Orders)
// =========================================================================
export type TripStatus = 'PLANNED' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED'

export type CostAllocationMethod = 'BY_WEIGHT' | 'BY_VOLUME' | 'EQUAL'

export interface TripRequest {
  title?: string | null
  corridorName?: string | null
  driverId?: number | null
  plannedDepartureAt?: string | null
  allocationMethod?: CostAllocationMethod
  tripCarrierCost?: number | null
  tripFuelCost?: number | null
  tripTollAndOtherCost?: number | null
  notes?: string | null
}

export interface TripShipmentItem {
  id: number
  trackingNumber: string
  origin: string
  destination: string
  status: string | null
  statusDisplayName: string | null
  weight: number | null
  volumeM3: number | null
  palletCount: number | null
  requiresRefrigeration: boolean
  isHazmat: boolean
  isFoodGrade: boolean
  totalCost: number
  carrierCost: number
  actualFuelCost: number
  tollAndOtherCost: number
  totalInternalCost: number
  netProfit: number
  marginPercent: number
  lossMaking: boolean
}

export interface TripResponse {
  id: number
  tripNumber: string
  title: string
  corridorName: string | null

  status: TripStatus
  statusDisplayName: string

  driverId: number | null
  driverFullName: string | null
  driverVehiclePlate: string | null
  driverMaxCapacity: number | null
  driverMaxVolumeM3: number | null
  driverMaxPalletCount: number | null
  driverHasRefrigeration: boolean | null
  driverAdrCertified: boolean | null

  plannedDepartureAt: string | null
  startedAt: string | null
  completedAt: string | null

  allocationMethod: CostAllocationMethod
  allocationMethodDisplayName: string

  tripCarrierCost: number
  tripFuelCost: number
  tripTollAndOtherCost: number
  totalTripCost: number
  currency: string

  shipmentCount: number
  totalWeight: number
  totalVolumeM3: number
  totalPallets: number

  weightUtilizationPercent: number | null
  volumeUtilizationPercent: number | null
  palletUtilizationPercent: number | null

  totalRevenue: number
  tripNetProfit: number
  tripMarginPercent: number
  lossMaking: boolean

  notes: string | null
  shipments: TripShipmentItem[]

  createdAt: string | null
  updatedAt: string | null
}

// =========================================================================
// SAP TM Pillə 3: Proaktiv Canlı ETA & Gecikmə Riski Proqnozu
// =========================================================================
export type DelayRiskLevel = 'ON_TRACK' | 'AT_RISK' | 'WILL_BE_LATE' | 'NO_DEADLINE'

export interface EtaPrediction {
  shipmentId: number
  trackingNumber: string
  origin: string
  destination: string
  status: string | null
  statusDisplayName: string | null

  driverId: number | null
  driverFullName: string | null
  driverVehiclePlate: string | null

  startPointSource: 'DRIVER_GPS' | 'WAREHOUSE' | string
  startLatitude: number | null
  startLongitude: number | null
  destinationLatitude: number | null
  destinationLongitude: number | null

  remainingDistanceKm: number
  effectiveSpeedKmh: number
  estimatedDrivingMinutes: number

  remainingContinuousDrivingMinutes: number | null
  remainingDailyDrivingMinutes: number | null
  mandatoryBreakCount: number
  mandatoryBreakMinutes: number
  requiresDailyRest: boolean
  totalEstimatedMinutes: number

  calculatedAt: string
  predictedArrivalAt: string
  deadlineAt: string | null
  predictedDelayMinutes: number | null

  riskLevel: DelayRiskLevel
  riskLevelDisplayName: string
  explanation: string
}




