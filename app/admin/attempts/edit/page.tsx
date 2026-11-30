import { Suspense } from 'react'
import EditAttemptClient from './EditAttemptClient'

export default function EditAttemptPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="text-4xl mb-4 animate-bounce">⏳</div>
          <p className="text-gray-500 text-lg animate-pulse">กำลังโหลดข้อมูล...</p>
        </div>
      </div>
    }>
      <EditAttemptClient />
    </Suspense>
  )
}