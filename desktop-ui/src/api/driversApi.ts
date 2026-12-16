import { apiClient } from './client'
import type {
  DriverLiveLocation,
  DriverLocationUpdateRequest,
  DriverRequest,
  DriverResponse,
  OptimizedRouteResponse,
  PageResponse,
} from '../types/api'

export interface DriversQueryParams {
  search?: string
  resting?: boolean
  page?: number
  size?: number
  sort?: string
}

export async function getDriversApi(
  params: DriversQueryParams = {},
): Promise<PageResponse<DriverResponse>> {
  const cleanParams: Record<string, string | number | boolean> = {
    page: params.page ?? 0,
    size: params.size ?? 20,
    sort: params.sort ?? 'id,desc',
  }
  if (params.search && params.search.trim()) cleanParams.search = params.search.trim()
  if (params.resting !== undefined) cleanParams.resting = params.resting

  const { data } = await apiClient.get<PageResponse<DriverResponse>>('/api/drivers', {
    params: cleanParams,
  })
  return data
}

export async function getDriverByIdApi(id: number): Promise<DriverResponse> {
  const { data } = await apiClient.get<DriverResponse>(`/api/drivers/${id}`)
  return data
}

export async function createDriverApi(payload: DriverRequest): Promise<DriverResponse> {
  const { data } = await apiClient.post<DriverResponse>('/api/drivers', payload)
  return data
}

export async function updateDriverApi(
  id: number,
  payload: DriverRequest,
): Promise<DriverResponse> {
  const { data } = await apiClient.put<DriverResponse>(`/api/drivers/${id}`, payload)
  return data
}

export async function deleteDriverApi(id: number): Promise<void> {
  await apiClient.delete(`/api/drivers/${id}`)
}

export async function getDriverOptimizedRouteApi(
  driverId: number,
): Promise<OptimizedRouteResponse> {
  const { data } = await apiClient.get<OptimizedRouteResponse>(
    `/api/drivers/${driverId}/optimized-route`,
  )
  return data
}

export async function getMyOptimizedRouteApi(): Promise<OptimizedRouteResponse> {
  const { data } = await apiClient.get<OptimizedRouteResponse>('/api/drivers/my/optimized-route')
  return data
}

export async function updateMyLocationApi(
  payload: DriverLocationUpdateRequest,
): Promise<DriverLiveLocation> {
  const { data } = await apiClient.post<DriverLiveLocation>('/api/drivers/my/location', payload)
  return data
}

export async function getDriverLiveLocationsApi(
  driverId?: number,
): Promise<DriverLiveLocation[]> {
  const params: Record<string, number> = {}
  if (driverId !== undefined) params.driverId = driverId

  const { data } = await apiClient.get<DriverLiveLocation[]>('/api/drivers/live-locations', {
    params,
  })
  return data
}
