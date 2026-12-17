import { apiClient } from './client'
import type {
  PipelineSummaryResponse,
  QuoteStage,
  QuoteStageUpdateRequest,
  SalesQuoteRequest,
  SalesQuoteResponse,
  ShipmentResponse,
} from '../types/api'

export interface QuotesQueryParams {
  stage?: QuoteStage
  search?: string
}

export async function getQuotesApi(
  params: QuotesQueryParams = {},
): Promise<SalesQuoteResponse[]> {
  const cleanParams: Record<string, string> = {}
  if (params.stage) cleanParams.stage = params.stage
  if (params.search && params.search.trim()) cleanParams.search = params.search.trim()

  const { data } = await apiClient.get<SalesQuoteResponse[]>('/api/quotes', {
    params: cleanParams,
  })
  return data
}

export async function getPipelineSummaryApi(): Promise<PipelineSummaryResponse> {
  const { data } = await apiClient.get<PipelineSummaryResponse>('/api/quotes/pipeline-summary')
  return data
}

export async function getQuoteByIdApi(id: number): Promise<SalesQuoteResponse> {
  const { data } = await apiClient.get<SalesQuoteResponse>(`/api/quotes/${id}`)
  return data
}

export async function createQuoteApi(payload: SalesQuoteRequest): Promise<SalesQuoteResponse> {
  const { data } = await apiClient.post<SalesQuoteResponse>('/api/quotes', payload)
  return data
}

export async function updateQuoteApi(
  id: number,
  payload: SalesQuoteRequest,
): Promise<SalesQuoteResponse> {
  const { data } = await apiClient.put<SalesQuoteResponse>(`/api/quotes/${id}`, payload)
  return data
}

export async function updateQuoteStageApi(
  id: number,
  payload: QuoteStageUpdateRequest,
): Promise<SalesQuoteResponse> {
  const { data } = await apiClient.patch<SalesQuoteResponse>(`/api/quotes/${id}/stage`, payload)
  return data
}

export async function convertQuoteToShipmentApi(id: number): Promise<ShipmentResponse> {
  const { data } = await apiClient.post<ShipmentResponse>(
    `/api/quotes/${id}/convert-to-shipment`,
  )
  return data
}

export async function deleteQuoteApi(id: number): Promise<void> {
  await apiClient.delete(`/api/quotes/${id}`)
}
