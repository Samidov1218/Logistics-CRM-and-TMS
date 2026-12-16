import { apiClient } from './client'
import type { CustomerRequest, CustomerResponse, PageResponse } from '../types/api'

export async function getCustomersApi(
  search?: string,
  page = 0,
  size = 50,
  sort = 'id,desc',
): Promise<PageResponse<CustomerResponse>> {
  const params: Record<string, string | number> = { page, size, sort }
  if (search && search.trim()) params.search = search.trim()

  const { data } = await apiClient.get<PageResponse<CustomerResponse>>('/api/customers', {
    params,
  })
  return data
}

export async function getCustomerByIdApi(id: number): Promise<CustomerResponse> {
  const { data } = await apiClient.get<CustomerResponse>(`/api/customers/${id}`)
  return data
}

export async function createCustomerApi(payload: CustomerRequest): Promise<CustomerResponse> {
  const { data } = await apiClient.post<CustomerResponse>('/api/customers', payload)
  return data
}

export async function updateCustomerApi(
  id: number,
  payload: CustomerRequest,
): Promise<CustomerResponse> {
  const { data } = await apiClient.put<CustomerResponse>(`/api/customers/${id}`, payload)
  return data
}

export async function deleteCustomerApi(id: number): Promise<void> {
  await apiClient.delete(`/api/customers/${id}`)
}
