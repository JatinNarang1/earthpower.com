'use client'

import { usePathname } from 'next/navigation'
import { Toaster } from 'react-hot-toast'

export default function ClientProviders({
  children,
  header,
  footer,
}: {
  children: React.ReactNode
  header?: React.ReactNode
  footer?: React.ReactNode
}) {
  const pathname = usePathname() || '/'
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/')

  return (
    <>
      {!isAdmin && header}
      <main id="main" tabIndex={-1} className="relative flex-1">
        {children}
      </main>
      {!isAdmin && footer}
      <Toaster position="bottom-right" />
    </>
  )
}
