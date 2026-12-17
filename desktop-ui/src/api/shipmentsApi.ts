import { apiClient } from './client'
import { normalizeBlobAxiosError, triggerBlobDownload } from './download'
import type {
  CompleteDeliveryRequest,
  EtaPrediction,
  PageResponse,
  ShipmentEstimateRequest,
  ShipmentEstimateResponse,
  ShipmentFinancialsRequest,
  ShipmentHistoryItem,
  ShipmentRequest,
  ShipmentResponse,
  ShipmentUpdateRequest,
  SuggestedDriver,
} from '../types/api'

export interface ShipmentsQueryParams {
  page?: number
  size?: number
  sort?: string
  status?: string
  priority?: string
  type?: string
  isInternational?: boolean
  driverId?: number
  customerId?: number
  keyword?: string
}

export interface MyShipmentsQueryParams {
  page?: number
  size?: number
  sort?: string
  status?: string
}

export interface ExportShipmentsParams {
  status?: string
  isInternational?: boolean
  from?: string
  to?: string
}

export async function getShipmentsApi(
  params: ShipmentsQueryParams = {},
): Promise<PageResponse<ShipmentResponse>> {
  const cleanParams: Record<string, string | number | boolean> = {}
  if (params.page !== undefined) cleanParams.page = params.page
  if (params.size !== undefined) cleanParams.size = params.size
  if (params.sort) cleanParams.sort = params.sort
  if (params.status) cleanParams.status = params.status
  if (params.priority) cleanParams.priority = params.priority
  if (params.type) cleanParams.type = params.type
  if (params.isInternational !== undefined) cleanParams.isInternational = params.isInternational
  if (params.driverId !== undefined) cleanParams.driverId = params.driverId
  if (params.customerId !== undefined) cleanParams.customerId = params.customerId
  if (params.keyword && params.keyword.trim()) cleanParams.keyword = params.keyword.trim()

  const { data } = await apiClient.get<PageResponse<ShipmentResponse>>('/api/shipments', {
    params: cleanParams,
  })
  return data
}

export async function getMyShipmentsApi(
  params: MyShipmentsQueryParams = {},
): Promise<PageResponse<ShipmentResponse>> {
  const cleanParams: Record<string, string | number> = {}
  if (params.page !== undefined) cleanParams.page = params.page
  if (params.size !== undefined) cleanParams.size = params.size
  if (params.sort) cleanParams.sort = params.sort
  if (params.status) cleanParams.status = params.status

  const { data } = await apiClient.get<PageResponse<ShipmentResponse>>('/api/shipments/my', {
    params: cleanParams,
  })
  return data
}

export async function getShipmentByIdApi(id: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.get<ShipmentResponse>(`/api/shipments/${id}`)
  return data
}

export async function estimateShipmentApi(
  payload: ShipmentEstimateRequest,
): Promise<ShipmentEstimateResponse> {
  const { data } = await apiClient.post<ShipmentEstimateResponse>(
    '/api/shipments/estimate',
    payload,
  )
  return data
}

export async function createShipmentApi(
  payload: ShipmentRequest,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.post<ShipmentResponse>('/api/shipments', payload)
  return data
}

export async function updateShipmentApi(
  id: number,
  payload: ShipmentUpdateRequest,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(`/api/shipments/${id}`, payload)
  return data
}

export async function deleteShipmentApi(id: number): Promise<void> {
  await apiClient.delete(`/api/shipments/${id}`)
}

export async function getShipmentHistoryApi(id: number): Promise<ShipmentHistoryItem[]> {
  const { data } = await apiClient.get<ShipmentHistoryItem[]>(`/api/shipments/${id}/history`)
  return data
}

export async function getSuggestedDriversApi(id: number): Promise<SuggestedDriver[]> {
  const { data } = await apiClient.get<SuggestedDriver[]>(
    `/api/shipments/${id}/suggested-drivers`,
  )
  return data
}

export async function assignDriverApi(
  shipmentId: number,
  driverId: number,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/assign-driver/${driverId}`,
  )
  return data
}

export async function unassignDriverApi(shipmentId: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/unassign-driver`,
  )
  return data
}

export async function startRouteApi(shipmentId: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/start-route`,
  )
  return data
}

export async function completeDeliveryApi(
  shipmentId: number,
  pod?: CompleteDeliveryRequest,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/complete-delivery`,
    pod ?? {},
  )
  return data
}

export async function failDeliveryApi(
  shipmentId: number,
  reason: string,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/fail-delivery`,
    null,
    { params: { reason } },
  )
  return data
}

export async function updateShipmentStatusApi(
  shipmentId: number,
  status: string,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/status`,
    null,
    { params: { status } },
  )
  return data
}

export async function uploadDeliveryPhotoApi(
  shipmentId: number,
  file: File,
): Promise<ShipmentResponse> {
  const formData = new FormData()
  formData.append('file', file)

  const { data } = await apiClient.post<ShipmentResponse>(
    `/api/shipments/${shipmentId}/delivery-photo`,
    formData,
    {
      timeout: 60_000,
    },
  )
  return data
}

export async function getDeliveryPhotoBlobApi(shipmentId: number): Promise<Blob> {
  try {
    const response = await apiClient.get<Blob>(`/api/shipments/${shipmentId}/delivery-photo`, {
      responseType: 'blob',
    })
    return response.data
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}

export async function exportShipmentsExcelApi(
  params: ExportShipmentsParams = {},
): Promise<string> {
  const cleanParams: Record<string, string | boolean> = {}
  if (params.status) cleanParams.status = params.status
  if (params.isInternational !== undefined) cleanParams.isInternational = params.isInternational
  if (params.from) cleanParams.from = params.from
  if (params.to) cleanParams.to = params.to

  try {
    const response = await apiClient.get<Blob>('/api/shipments/export/excel', {
      params: cleanParams,
      responseType: 'blob',
    })
    return triggerBlobDownload(response, 'yukler.xlsx')
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}

export async function exportShipmentsCsvApi(
  params: ExportShipmentsParams = {},
): Promise<string> {
  const cleanParams: Record<string, string | boolean> = {}
  if (params.status) cleanParams.status = params.status
  if (params.isInternational !== undefined) cleanParams.isInternational = params.isInternational
  if (params.from) cleanParams.from = params.from
  if (params.to) cleanParams.to = params.to

  try {
    const response = await apiClient.get<Blob>('/api/shipments/export', {
      params: cleanParams,
      responseType: 'blob',
    })
    return triggerBlobDownload(response, 'yukler.csv')
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}

export async function downloadShipmentInvoiceApi(shipmentId: number): Promise<string> {
  try {
    const response = await apiClient.get<Blob>(`/api/shipments/${shipmentId}/invoice`, {
      responseType: 'blob',
    })
    return triggerBlobDownload(response, `faktura_INV-${shipmentId}.pdf`)
  } catch (err) {
    throw await normalizeBlobAxiosError(err)
  }
}

export async function updateShipmentFinancialsApi(
  shipmentId: number,
  payload: ShipmentFinancialsRequest,
): Promise<ShipmentResponse> {
  const { data } = await apiClient.put<ShipmentResponse>(
    `/api/shipments/${shipmentId}/financials`,
    payload,
  )
  return data
}

export async function startWaitingApi(shipmentId: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.post<ShipmentResponse>(
    `/api/shipments/${shipmentId}/waiting/start`,
  )
  return data
}

export async function stopWaitingApi(shipmentId: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.post<ShipmentResponse>(
    `/api/shipments/${shipmentId}/waiting/stop`,
  )
  return data
}

export async function getShipmentEtaPredictionApi(shipmentId: number): Promise<EtaPrediction> {
  const { data } = await apiClient.get<EtaPrediction>(
    `/api/shipments/${shipmentId}/eta-prediction`,
  )
  return data
}

export async function getDelayRisksApi(): Promise<EtaPrediction[]> {
  const { data } = await apiClient.get<EtaPrediction[]>('/api/shipments/delay-risks')
  return data
}
