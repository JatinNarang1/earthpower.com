import type { Metadata } from 'next'
import AdminPanel from '@/components/ep/AdminPanel'
import './admin.css'

export const metadata: Metadata = {
  title: 'Admin Panel',
  description: 'Earth Power internal enquiry administration panel.',
  robots: { index: false, follow: false },
}

export default function AdminPage() {
  return <AdminPanel />
}
