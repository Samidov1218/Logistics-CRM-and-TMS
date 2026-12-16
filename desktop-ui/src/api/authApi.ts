import { apiClient } from './client'
import type {
  AuthenticationRequest,
  AuthenticationResponse,
  CompanyRegisterRequest,
  EnumMetadataResponse,
  UserProfileResponse,
} from '../types/api'

export async function loginApi(
  payload: AuthenticationRequest,
): Promise<AuthenticationResponse> {
  const { data } = await apiClient.post<AuthenticationResponse>('/api/auth/login', payload)
  return data
}

export async function registerCompanyApi(
  payload: CompanyRegisterRequest,
): Promise<AuthenticationResponse> {
  const { data } = await apiClient.post<AuthenticationResponse>(
    '/api/auth/register-company',
    payload,
  )
  return data
}

export async function logoutApi(refreshToken: string): Promise<void> {
  await apiClient.post('/api/auth/logout', { refreshToken })
}

export async function getCurrentProfileApi(): Promise<UserProfileResponse> {
  const { data } = await apiClient.get<UserProfileResponse>('/api/auth/me')
  return data
}

export async function getMetaEnumsApi(): Promise<EnumMetadataResponse> {
  const { data } = await apiClient.get<EnumMetadataResponse>('/api/meta/enums')
  return data
}
