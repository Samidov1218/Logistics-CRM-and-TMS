import { apiClient } from './client'
import type { CreateStaffRequest, StaffResponse, StaffRole } from '../types/api'

export async function getCompanyStaffApi(): Promise<StaffResponse[]> {
  const { data } = await apiClient.get<StaffResponse[]>('/api/staff')
  return data
}

export async function createStaffApi(payload: CreateStaffRequest): Promise<StaffResponse> {
  const { data } = await apiClient.post<StaffResponse>('/api/staff', payload)
  return data
}

export async function updateStaffStatusApi(id: number, active: boolean): Promise<StaffResponse> {
  const { data } = await apiClient.put<StaffResponse>(`/api/staff/${id}/status`, { active })
  return data
}

export async function updateStaffRoleApi(id: number, role: StaffRole): Promise<StaffResponse> {
  const { data } = await apiClient.put<StaffResponse>(`/api/staff/${id}/role`, { role })
  return data
}

export async function resetStaffPasswordApi(id: number, newPassword: string): Promise<void> {
  await apiClient.put(`/api/staff/${id}/reset-password`, { newPassword })
}

export async function deleteStaffApi(id: number): Promise<void> {
  await apiClient.delete(`/api/staff/${id}`)
}
