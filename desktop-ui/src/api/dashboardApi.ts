import { apiClient } from './client'
import type { DashboardResponse } from '../types/api'

export async function getDashboardApi(
  from?: string,
  to?: string,
): Promise<DashboardResponse> {
  const params: Record<string, string> = {}
  if (from) params.from = from
  if (to) params.to = to

  const { data } = await apiClient.get<DashboardResponse>('/api/dashboard', { params })
  return data
}
