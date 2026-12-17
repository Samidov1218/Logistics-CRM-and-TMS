import { apiClient } from './client'
import type {
  CostAllocationMethod,
  TripRequest,
  TripResponse,
  TripStatus,
} from '../types/api'

export interface TripsQueryParams {
  status?: TripStatus
  search?: string
}

export async function getTripsApi(params: TripsQueryParams = {}): Promise<TripResponse[]> {
  const cleanParams: Record<string, string> = {}
  if (params.status) cleanParams.status = params.status
  if (params.search && params.search.trim()) cleanParams.search = params.search.trim()

  const { data } = await apiClient.get<TripResponse[]>('/api/trips', {
    params: cleanParams,
  })
  return data
}

export async function getTripByIdApi(id: number): Promise<TripResponse> {
  const { data } = await apiClient.get<TripResponse>(`/api/trips/${id}`)
  return data
}

export async function createTripApi(payload: TripRequest): Promise<TripResponse> {
  const { data } = await apiClient.post<TripResponse>('/api/trips', payload)
  return data
}

export async function updateTripApi(id: number, payload: TripRequest): Promise<TripResponse> {
  const { data } = await apiClient.put<TripResponse>(`/api/trips/${id}`, payload)
  return data
}

export async function deleteTripApi(id: number): Promise<void> {
  await apiClient.delete(`/api/trips/${id}`)
}

export async function addShipmentsToTripApi(
  tripId: number,
  shipmentIds: number[],
): Promise<TripResponse> {
  const { data } = await apiClient.post<TripResponse>(`/api/trips/${tripId}/shipments`, {
    shipmentIds,
  })
  return data
}

export async function removeShipmentFromTripApi(
  tripId: number,
  shipmentId: number,
): Promise<TripResponse> {
  const { data } = await apiClient.delete<TripResponse>(
    `/api/trips/${tripId}/shipments/${shipmentId}`,
  )
  return data
}

export async function distributeTripCostsApi(
  tripId: number,
  allocationMethod?: CostAllocationMethod,
): Promise<TripResponse> {
  const { data } = await apiClient.post<TripResponse>(
    `/api/trips/${tripId}/distribute-costs`,
    allocationMethod ? { allocationMethod } : {},
  )
  return data
}

export async function updateTripStatusApi(
  tripId: number,
  status: TripStatus,
): Promise<TripResponse> {
  const { data } = await apiClient.patch<TripResponse>(`/api/trips/${tripId}/status`, {
    status,
  })
  return data
}
