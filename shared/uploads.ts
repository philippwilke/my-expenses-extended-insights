/** What an upload is, shared by the server that stores it and the pages that list it. */
export interface StoredUpload {
  /** Short content hash: the same file uploaded twice is stored once. */
  id: string
  /** Derived from the contents, not from the file name: source, period and row count. */
  label: string
  source: UploadSource
  /** The name the file arrived under, kept for display only. */
  originalName: string
  bytes: number
  rows: number
  from?: string
  to?: string
  uploadedAt: string
}

export type UploadSource = 'my-expenses' | 'paypay' | 'unknown'

export const UPLOAD_SOURCE_LABELS: Record<UploadSource, string> = {
  'my-expenses': 'My Expenses',
  paypay: 'PayPay',
  unknown: 'Unbekannt',
}
