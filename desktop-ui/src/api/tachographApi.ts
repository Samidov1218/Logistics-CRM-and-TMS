import { apiClient } from './client'
import type { TachographStatus } from '../types/api'

export async function getDriverTachographStatusApi(driverId: number): Promise<TachographStatus> {
  const { data } = await apiClient.get<TachographStatus>(
    `/api/tachograph/drivers/${driverId}/status`,
  )
  return data
}

export async function getMyTachographStatusApi(): Promise<TachographStatus> {
  const { data } = await apiClient.get<TachographStatus>('/api/tachograph/my/status')
  return data
}

export async function startDriverRestApi(driverId: number): Promise<string> {
  const { data } = await apiClient.put<string>(`/api/tachograph/drivers/${driverId}/start-rest`)
  return data
}

export async function endDriverRestApi(driverId: number): Promise<string> {
  const { data } = await apiClient.put<string>(`/api/tachograph/drivers/${driverId}/end-rest`)
  return data
}

export async function startMyRestApi(): Promise<string> {
  const { data } = await apiClient.put<string>('/api/tachograph/my/start-rest')
  return data
}

export async function endMyRestApi(): Promise<string> {
  const { data } = await apiClient.put<string>('/api/tachograph/my/end-rest')
  return data
}
