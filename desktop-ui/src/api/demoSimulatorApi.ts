import { apiClient } from './client'

export type SimulatorState =
  | 'IDLE'
  | 'RUNNING'
  | 'PAUSED'
  | 'AUTO_PAUSED_BY_REST'
  | 'PAUSED_AT_STOP'
  | 'COMPLETED'

export interface CoordinatePoint {
  lat: number
  lng: number
}

export interface SimulatorStartRequest {
  points: CoordinatePoint[]
  stopPoints?: CoordinatePoint[]
  speedKmh?: number
}

export interface SimulatorStatusResponse {
  enabled: boolean
  driverId: number
  state: SimulatorState
  currentIndex: number
  totalPoints: number
  driverResting: boolean
  currentLatitude: number | null
  currentLongitude: number | null
  currentSpeedKmh: number | null
  lastLocationUpdatedAt: string | null
  awaitingDeliveryShipmentIds?: number[]
  pausedAtStopLabel?: string | null
}

export async function startSimulator(
  payload: SimulatorStartRequest,
): Promise<SimulatorStatusResponse> {
  const { data } = await apiClient.post<SimulatorStatusResponse>(
    '/api/demo/simulator/start',
    payload,
  )
  return data
}

export async function pauseSimulator(): Promise<SimulatorStatusResponse> {
  const { data } = await apiClient.post<SimulatorStatusResponse>('/api/demo/simulator/pause')
  return data
}

export async function resumeSimulator(): Promise<SimulatorStatusResponse> {
  const { data } = await apiClient.post<SimulatorStatusResponse>('/api/demo/simulator/resume')
  return data
}

export async function resetSimulator(): Promise<SimulatorStatusResponse> {
  const { data } = await apiClient.post<SimulatorStatusResponse>('/api/demo/simulator/reset')
  return data
}

export async function getSimulatorStatus(): Promise<SimulatorStatusResponse> {
  const { data } = await apiClient.get<SimulatorStatusResponse>('/api/demo/simulator/status')
  return data
}
