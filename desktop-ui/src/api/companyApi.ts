import { apiClient } from './client'
import { normalizeBlobAxiosError } from './download'
import type {
  CompanyProfileResponse,
  CompanyProfileUpdateRequest,
  CompanySettingsResponse,
  CompanySettingsUpdateRequest,
} from '../types/api'

export async function getMyCompanyProfileApi(): Promise<CompanyProfileResponse> {
  const { data } = await apiClient.get<CompanyProfileResponse>('/api/company/me')
  return data
}

export async function updateMyCompanyProfileApi(
  payload: CompanyProfileUpdateRequest,
): Promise<CompanyProfileResponse> {
  const { data } = await apiClient.put<CompanyProfileResponse>('/api/company/me', payload)
  return data
}

export async function getCompanySettingsApi(): Promise<CompanySettingsResponse> {
  const { data } = await apiClient.get<CompanySettingsResponse>('/api/company/settings')
  return data
}

export async function updateCompanySettingsApi(
  payload: CompanySettingsUpdateRequest,
): Promise<CompanySettingsResponse> {
  const { data } = await apiClient.put<CompanySettingsResponse>('/api/company/settings', payload)
  return data
}

export async function uploadCompanyLogoApi(file: File): Promise<CompanySettingsResponse> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await apiClient.post<CompanySettingsResponse>(
    '/api/company/settings/logo',
    formData,
    { timeout: 60_000 },
  )
  return data
}

export async function deleteCompanyLogoApi(): Promise<void> {
  await apiClient.delete('/api/company/settings/logo')
}

export async function getCompanyLogoBlobApi(): Promise<Blob> {
  try {
    const response = await apiClient.get<Blob>('/api/company/settings/logo', {
      responseType: 'blob',
    })
    return response.data
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}
