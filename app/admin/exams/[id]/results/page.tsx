'use client'
import { useParams } from 'next/navigation'
import ResultsClient from './ResultsClient'

export default function ResultsPage() {
  const params = useParams()
  // รองรับทั้งแบบ string และ array (กรณีมี dynamic segment หลายตัว)
  const id = typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : ''

  if (!id) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="text-4xl mb-4">⚠️</div>
          <p className="text-gray-500 text-lg">ไม่พบรหัสข้อสอบ</p>
        </div>
      </div>
    )
  }

  return <ResultsClient examId={id} />
}