import { Suspense } from 'react'
import ResultsClient from './ResultsClient'

// ✅ ลบ export const dynamic = 'force-dynamic' ออกแล้ว
// Next.js จะตรวจจับว่าเป็น Dynamic Route อัตโนมัติจากการใช้ params

export default async function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="text-4xl mb-4 animate-bounce">⏳</div>
          <p className="text-gray-500 text-lg animate-pulse">กำลังโหลดผลการสอบ...</p>
        </div>
      </div>
    }>
      <ResultsClient examId={id} />
    </Suspense>
  )
}