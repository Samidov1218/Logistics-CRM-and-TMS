import { apiClient } from './client'
import { normalizeBlobAxiosError, triggerBlobDownload } from './download'
import type {
  CustomerOrderRequest,
  PageResponse,
  ShipmentHistoryItem,
  ShipmentResponse,
} from '../types/api'

export interface PortalShipmentsQueryParams {
  page?: number
  size?: number
  sort?: string
  status?: string
}

export async function getPortalShipmentsApi(
  params: PortalShipmentsQueryParams = {},
): Promise<PageResponse<ShipmentResponse>> {
  const cleanParams: Record<string, string | number> = {}
  if (params.page !== undefined) cleanParams.page = params.page
  if (params.size !== undefined) cleanParams.size = params.size
  if (params.sort) cleanParams.sort = params.sort
  if (params.status) cleanParams.status = params.status

  const { data } = await apiClient.get<PageResponse<ShipmentResponse>>('/api/portal/shipments', {
    params: cleanParams,
  })
  return data
}

export async function getPortalShipmentByIdApi(id: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.get<ShipmentResponse>(`/api/portal/shipments/${id}`)
  return data
}

export async function getPortalShipmentHistoryApi(id: number): Promise<ShipmentHistoryItem[]> {
  const { data } = await apiClient.get<ShipmentHistoryItem[]>(
    `/api/portal/shipments/${id}/history`,
  )
  return data
}

export async function downloadPortalInvoiceApi(id: number): Promise<string> {
  try {
    const response = await apiClient.get<Blob>(`/api/portal/shipments/${id}/invoice`, {
      responseType: 'blob',
    })
    return triggerBlobDownload(response, `faktura_INV-${id}.pdf`)
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}

export async function createPortalOrderApi(
  payload: CustomerOrderRequest,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.post<ShipmentResponse>('/api/portal/shipments', payload)
  return data
}
