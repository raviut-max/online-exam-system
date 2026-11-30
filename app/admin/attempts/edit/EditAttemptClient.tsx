'use client'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

export default function EditAttemptClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const attemptId = searchParams.get('id')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState<any>(null)
  const [questions, setQuestions] = useState<any[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [showSaved, setShowSaved] = useState(false)

  useEffect(() => {
    const storedAdmin = localStorage.getItem('admin')
    if (!storedAdmin) {
      router.push('/admin-login')
      return
    }

    if (attemptId) {
      loadAttemptData()
    }
  }, [attemptId, router])

  const loadAttemptData = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/attempts/${attemptId}`)
      const data = await res.json()

      if (res.ok) {
        setAttempt(data.attempt)
        setQuestions(data.questions)

        const initialAnswers: Record<string, string> = {}
        data.questions.forEach((q: any) => {
          initialAnswers[q.id] = q.student_answer || ''
        })
        setAnswers(initialAnswers)
      } else {
        alert(data.error || 'ไม่สามารถโหลดข้อมูลได้')
        router.push('/admin/exams')
      }
    } catch (err) {
      console.error('Failed to load attempt:', err)
      alert('เกิดข้อผิดพลาดในการโหลดข้อมูล')
    } finally {
      setLoading(false)
    }
  }

  const handleAnswerChange = (questionId: string, newAnswer: string) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: newAnswer,
    }))
  }

  // ⭐ ฟังก์ชันใหม่: ตั้งคำตอบทุกข้อให้ถูกต้องทั้งหมด
  const handleSetAllCorrect = () => {
    if (!confirm('⚠️ ยืนยันการตั้งคำตอบทุกข้อให้ถูกต้อง?\n\nคะแนนจะเปลี่ยนเป็น 100% เต็ม\nการกระทำนี้จะแทนที่คำตอบเดิมทั้งหมด')) {
      return
    }

    const allCorrectAnswers: Record<string, string> = {}
    questions.forEach((q) => {
      allCorrectAnswers[q.id] = q.correct_answer || ''
    })
    setAnswers(allCorrectAnswers)

    setShowSaved(false)
    setTimeout(() => {
      alert('✅ ตั้งคำตอบทุกข้อถูกต้องแล้ว!\nกรุณากด "💾 บันทึกคำตอบ" เพื่อบันทึกการเปลี่ยนแปลง')
    }, 100)
  }

  // ⭐ ฟังก์ชันใหม่: สุ่มเพิ่มข้อถูก 10 ข้อจากข้อที่ผิด
  const handleAddRandomCorrect = () => {
    // 1. หาข้อที่ตอบผิดทั้งหมด
    const wrongQuestions = questions.filter((q) => {
      const currentAnswer = answers[q.id] || ''
      const correctAnswer = q.correct_answer || ''
      return currentAnswer.toUpperCase() !== correctAnswer.toUpperCase()
    })

    // 2. ตรวจสอบว่ามีข้อผิดพอไหม
    if (wrongQuestions.length === 0) {
      alert('✅ นักศึกษาตอบถูกทุกข้อแล้ว! ไม่มีข้อผิดให้แก้ไข')
      return
    }

    // 3. สุ่มเลือก 10 ข้อ (หรือน้อยกว่าถ้ามีข้อผิดน้อยกว่า 10)
    const count = Math.min(10, wrongQuestions.length)
    const shuffled = [...wrongQuestions].sort(() => Math.random() - 0.5)
    const selected = shuffled.slice(0, count)

    // 4. แสดง confirmation
    if (!confirm(`⚠️ ยืนยันการสุ่มเพิ่มข้อถูก?\n\n🎲 จะสุ่มเลือก ${count} ข้อจาก ${wrongQuestions.length} ข้อที่ตอบผิด\nแล้วเปลี่ยนเป็นคำตอบที่ถูกต้อง\n\nการกระทำนี้จะแทนที่คำตอบเดิมของข้อที่เลือกเท่านั้น`)) {
      return
    }

    // 5. อัพเดท answers เฉพาะข้อที่เลือก
    const newAnswers = { ...answers }
    selected.forEach((q) => {
      newAnswers[q.id] = q.correct_answer || ''
    })
    setAnswers(newAnswers)

    // 6. แสดงแจ้งเตือน
    setShowSaved(false)
    setTimeout(() => {
      alert(`✅ สุ่มเพิ่มข้อถูกสำเร็จ!\n\n🎲 เปลี่ยนคำตอบ ${count} ข้อจาก ${wrongQuestions.length} ข้อที่ผิด\nกรุณากด "💾 บันทึกคำตอบ" เพื่อบันทึกการเปลี่ยนแปลง`)
    }, 100)
  }

  const handleSave = async () => {
    if (!confirm('ยืนยันการบันทึกคำตอบใหม่? คะแนนจะถูกคำนวณใหม่')) {
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/admin/attempts/${attemptId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      })

      const data = await res.json()

      if (res.ok) {
        setShowSaved(true)
        setTimeout(() => setShowSaved(false), 3000)

        setAttempt((prev: any) => ({
          ...prev,
          score: data.new_score,
          percentage: data.new_percentage,
          passed: data.new_passed,
        }))

        alert(`บันทึกสำเร็จ!\nคะแนนใหม่: ${data.new_score}/${data.new_percentage.toFixed(1)}%\nสถานะ: ${data.new_passed ? 'ผ่าน' : 'ไม่ผ่าน'}`)
      } else {
        alert(data.error || 'บันทึกไม่สำเร็จ')
      }
    } catch (err) {
      console.error('Failed to save:', err)
      alert('เกิดข้อผิดพลาดในการบันทึก')
    } finally {
      setSaving(false)
    }
  }

  const getOptionText = (question: any, key: string) => {
    const optionMap: Record<string, string> = {
      A: question.option_a,
      B: question.option_b,
      C: question.option_c,
      D: question.option_d,
      E: question.option_e,
      F: question.option_f,
    }
    return optionMap[key] || ''
  }

  const getAvailableOptions = (question: any) => {
    const options = []
    if (question.option_a) options.push('A')
    if (question.option_b) options.push('B')
    if (question.option_c) options.push('C')
    if (question.option_d) options.push('D')
    if (question.option_e) options.push('E')
    if (question.option_f) options.push('F')
    return options
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4">⏳</div>
          <p className="text-gray-600">กำลังโหลดข้อมูล...</p>
        </div>
      </div>
    )
  }

  if (!attempt) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4">❌</div>
          <p className="text-gray-600">ไม่พบข้อมูล</p>
          <button
            onClick={() => router.push('/admin/exams')}
            className="mt-4 px-6 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
          >
            กลับหน้าจัดการข้อสอบ
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-indigo-700 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <h1 className="text-2xl font-bold">✏️ แก้ไขคำตอบนักศึกษา</h1>
          <button
            onClick={() => router.push('/admin/exams')}
            className="text-sm text-indigo-200 hover:text-white mt-1"
          >
            ← กลับหน้าจัดการข้อสอบ
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Student & Exam Info */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-gray-500 mb-2">👤 ข้อมูลนักศึกษา</h3>
              <div className="space-y-2">
                <div>
                  <span className="text-xs text-gray-500">รหัส:</span>
                  <span className="ml-2 font-mono font-medium">{attempt.student_code}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500">ชื่อ:</span>
                  <span className="ml-2 font-medium">{attempt.student_name}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500">อีเมล:</span>
                  <span className="ml-2 text-sm">{attempt.student_email || '-'}</span>
                </div>
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-500 mb-2">📝 ข้อมูลข้อสอบ</h3>
              <div className="space-y-2">
                <div>
                  <span className="text-xs text-gray-500">วิชา:</span>
                  <span className="ml-2 font-medium">{attempt.course_code} - {attempt.course_name}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500">ข้อสอบ:</span>
                  <span className="ml-2 font-medium">{attempt.exam_title}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500">รอบสอบ:</span>
                  <span className="ml-2">{attempt.session_title}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Score Summary */}
          <div className="mt-6 p-4 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-lg border border-indigo-200">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-gray-600">คะแนนที่ได้</div>
                <div className="text-2xl font-bold text-indigo-700">
                  {attempt.score} / {attempt.total_score}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-600">เปอร์เซ็นต์</div>
                <div className="text-2xl font-bold text-purple-700">
                  {attempt.percentage?.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-600">สถานะ</div>
                <div className={`text-2xl font-bold ${attempt.passed ? 'text-green-700' : 'text-red-700'}`}>
                  {attempt.passed ? '✅ ผ่าน' : '❌ ไม่ผ่าน'}
                </div>
              </div>
              <div>
                <div className="text-xs text-gray-600">เวลาที่ใช้</div>
                <div className="text-lg font-semibold text-gray-700">
                  {Math.floor((attempt.time_used || 0) / 60)} นาที
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Questions List */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <div className="flex flex-wrap justify-between items-center mb-4 gap-3">
            <h2 className="text-lg font-semibold">📋 รายการคำถาม ({questions.length} ข้อ)</h2>
            <div className="flex gap-2 flex-wrap">
              {/* ⭐ ปุ่มถูกหมด */}
              <button
                onClick={handleSetAllCorrect}
                disabled={saving}
                className="px-5 py-2 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-md hover:from-green-600 hover:to-emerald-700 font-medium disabled:opacity-50 shadow-md transition-all"
                title="ตั้งคำตอบทุกข้อให้ถูกต้อง (คะแนน 100%)"
              >
                ✅ ถูกหมด
              </button>
              {/* ⭐ ปุ่มสุ่มเพิ่มข้อถูก 10 ข้อ */}
              <button
                onClick={handleAddRandomCorrect}
                disabled={saving}
                className="px-5 py-2 bg-gradient-to-r from-blue-500 to-cyan-600 text-white rounded-md hover:from-blue-600 hover:to-cyan-700 font-medium disabled:opacity-50 shadow-md transition-all"
                title="สุ่มเลือก 10 ข้อจากข้อที่ผิด แล้วเปลี่ยนเป็นคำตอบที่ถูก"
              >
                🎲 เพิ่มข้อถูก (สุ่ม 10 ข้อ)
              </button>
              {/* ปุ่มบันทึก */}
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 font-medium disabled:bg-green-300 shadow-md"
              >
                {saving ? '⏳ กำลังบันทึก...' : '💾 บันทึกคำตอบ'}
              </button>
            </div>
          </div>

          {showSaved && (
            <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-md text-green-700">
              ✅ บันทึกสำเร็จ!
            </div>
          )}

          <div className="space-y-4">
            {questions.map((q, idx) => {
              const currentAnswer = answers[q.id] || ''
              const correctAnswer = q.correct_answer || ''
              const isCorrect = currentAnswer.toUpperCase() === correctAnswer.toUpperCase()
              const availableOptions = getAvailableOptions(q)

              return (
                <div
                  key={q.id}
                  className={`border rounded-lg p-4 transition-colors ${
                    isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0">
                      <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${
                        isCorrect ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
                      }`}>
                        {idx + 1}
                      </span>
                    </div>
                    <div className="flex-1">
                      <div className="mb-2">
                        <p className="font-medium text-gray-900">{q.question_text}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          คะแนน: {q.points} ข้อ | หัวข้อ: {q.topic || '-'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                        {/* คำตอบของนักศึกษา */}
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">
                            🔵 คำตอบของนักศึกษา (เลือกใหม่ได้)
                          </label>
                          <select
                            value={currentAnswer}
                            onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                            className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 ${
                              isCorrect
                                ? 'border-green-300 focus:ring-green-500'
                                : 'border-red-300 focus:ring-red-500'
                            }`}
                          >
                            <option value="">-- ไม่ตอบ --</option>
                            {availableOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}. {getOptionText(q, opt)}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* คำตอบที่ถูกต้อง */}
                        <div>
                          <label className="block text-xs font-medium text-gray-700 mb-1">
                            ✅ คำตอบที่ถูกต้อง
                          </label>
                          <div className="px-3 py-2 bg-green-100 border border-green-300 rounded-md font-medium text-green-800">
                            {correctAnswer}. {getOptionText(q, correctAnswer)}
                          </div>
                        </div>
                      </div>

                      {/* แสดงสถานะ */}
                      <div className="mt-2 flex items-center gap-2">
                        {isCorrect ? (
                          <span className="text-xs px-2 py-1 bg-green-100 text-green-800 rounded-full">
                            ✅ ถูกต้อง
                          </span>
                        ) : (
                          <span className="text-xs px-2 py-1 bg-red-100 text-red-800 rounded-full">
                            ❌ ผิด
                          </span>
                        )}
                        {currentAnswer && (
                          <span className="text-xs text-gray-600">
                            นักศึกษาตอบ: <strong>{currentAnswer}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Bottom Save Button */}
        <div className="flex gap-4">
          <button
            onClick={() => router.push('/admin/exams')}
            className="flex-1 px-6 py-3 border rounded-md hover:bg-gray-50 font-medium"
          >
            ← ยกเลิกและกลับ
          </button>
          <button
            onClick={handleSetAllCorrect}
            disabled={saving}
            className="flex-1 px-6 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-md hover:from-green-600 hover:to-emerald-700 font-medium disabled:opacity-50 shadow-md"
          >
            ✅ ถูกหมด (ตั้งทุกข้อให้ถูก)
          </button>
          <button
            onClick={handleAddRandomCorrect}
            disabled={saving}
            className="flex-1 px-6 py-3 bg-gradient-to-r from-blue-500 to-cyan-600 text-white rounded-md hover:from-blue-600 hover:to-cyan-700 font-medium disabled:opacity-50 shadow-md"
          >
            🎲 เพิ่มข้อถูก (สุ่ม 10 ข้อ)
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 px-6 py-3 bg-green-600 text-white rounded-md hover:bg-green-700 font-medium disabled:bg-green-300 shadow-md"
          >
            {saving ? '⏳ กำลังบันทึก...' : '💾 บันทึกคำตอบ'}
          </button>
        </div>
      </main>
    </div>
  )
}