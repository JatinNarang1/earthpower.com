export type EnquiryStatus = 'new' | 'in_progress' | 'resolved' | 'archived'

export interface Enquiry {
  id: string
  createdAt: string
  updatedAt: string
  name: string
  phone: string
  email: string
  city?: string
  state?: string
  businessType: string
  model?: string
  message: string
  status: EnquiryStatus
  notes?: string
}

export const ENQUIRY_STATUSES: { value: EnquiryStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'archived', label: 'Archived' },
]

export const isValidStatus = (v: unknown): v is EnquiryStatus =>
  v === 'new' || v === 'in_progress' || v === 'resolved' || v === 'archived'
