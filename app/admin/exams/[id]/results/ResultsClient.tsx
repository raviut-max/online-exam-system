'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

// ⭐⭐⭐ ตัวแปรควบคุมการแสดงผลปุ่มจัดการ ⭐⭐⭐
// เปลี่ยนเป็น true เมื่อต้องการแสดงปุ่มแก้ไข/ลบ
const SHOW_MANAGE_BUTTONS = false

export default function ResultsClient({ examId }: { examId: string }) {
  const router = useRouter()
  const [results, setResults] = useState<any[]>([])
  const [exam, setExam] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [exportingDetailed, setExportingDetailed] = useState(false)

  // States สำหรับตัวกรอง
  const [search, setSearch] = useState('')
  const [filterSection, setFilterSection] = useState('')
  const [filterStatus, setFilterStatus] = useState('')

  useEffect(() => {
    const storedAdmin = localStorage.getItem('admin')
    if (!storedAdmin) {
      router.push('/admin-login')
      return
    }
    loadResults()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router])

  const loadResults = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/exams/${examId}/results`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      const data = await res.json()

      if (res.ok) {
        setExam(data.exam_info)
        setResults(data.results || [])
      } else {
        alert(data.error || 'ไม่สามารถโหลดข้อมูลได้')
      }
    } catch (err) {
      console.error('Failed to load results:', err)
      alert('เกิดข้อผิดพลาดในการโหลดข้อมูล')
    } finally {
      setLoading(false)
    }
  }

  // ⭐ Export สรุปผลสอบ (Excel)
  const handleExportExcel = () => {
    if (results.length === 0) {
      alert('ยังไม่มีข้อมูลผู้เข้าสอบ')
      return
    }
    setExporting(true)
    try {
      const url = `/api/admin/exams/${examId}/results?export=excel`
      const a = document.createElement('a')
      a.href = url
      a.download = ''
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch (err) {
      console.error('Export error:', err)
      alert('เกิดข้อผิดพลาดในการ Export')
    } finally {
      setExporting(false)
    }
  }

  // ⭐ Export รายงานคำตอบละเอียด (Excel)
  const handleExportDetailedReport = async () => {
    if (results.length === 0) {
      alert('ยังไม่มีข้อมูลผู้เข้าสอบ')
      return
    }

    if (!confirm('ต้องการ Export รายงานคำตอบละเอียดเป็น Excel ใช่หรือไม่?\n\nรายงานจะแสดง:\n- นักศึกษาทุกคน\n- คำตอบแต่ละข้อ (Q1-Q50)\n- ถูก/ผิด (✓/✗)\n- สรุปสถิติรายข้อ')) {
      return
    }

    setExportingDetailed(true)
    try {
      const res = await fetch(`/api/admin/exams/${examId}/detailed-report?export=excel`)

      if (res.ok) {
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${exam?.course_code || 'exam'}_${exam?.title || 'report'}_detailed.xlsx`
        a.click()
        URL.revokeObjectURL(url)
        alert('✅ Export รายงานสำเร็จ!')
      } else {
        const data = await res.json()
        alert(data.error || 'Export ไม่สำเร็จ')
      }
    } catch (err) {
      console.error('Export detailed error:', err)
      alert('เกิดข้อผิดพลาดในการ Export รายงานละเอียด')
    } finally {
      setExportingDetailed(false)
    }
  }

  // ⭐ ลบผลสอบ (เก็บไว้ก่อน เผื่อเปิดใช้)
  const handleDelete = async (attemptId: string, studentName: string) => {
    if (!confirm(`ต้องการลบผลสอบของ ${studentName} ใช่หรือไม่?`)) return

    try {
      const res = await fetch(`/api/admin/exams/${examId}/results`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempt_id: attemptId }),
      })

      if (res.ok) {
        loadResults()
        alert('ลบผลสอบสำเร็จ')
      } else {
        const data = await res.json()
        alert(data.error || 'ลบไม่สำเร็จ')
      }
    } catch (err) {
      console.error('Delete error:', err)
      alert('เกิดข้อผิดพลาดในการลบข้อมูล')
    }
  }

  // ฟังก์ชันกรองข้อมูล
  const filteredResults = results.filter((r) => {
    const matchSearch = !search ||
      r.student_code?.toLowerCase().includes(search.toLowerCase()) ||
      r.full_name?.toLowerCase().includes(search.toLowerCase())
    const matchSection = !filterSection || r.section === filterSection
    const matchStatus = !filterStatus ||
      (filterStatus === 'passed' && r.passed) ||
      (filterStatus === 'failed' && !r.passed)
    return matchSearch && matchSection && matchStatus
  })

  // คำนวณสถิติ
  const totalStudents = results.length
  const passedCount = results.filter((r) => r.passed).length
  const failedCount = totalStudents - passedCount
  const avgScore = totalStudents > 0
    ? (results.reduce((sum, r) => sum + (r.percentage || 0), 0) / totalStudents).toFixed(1)
    : '0'

  // จัดรูปแบบวันที่และเวลา
  const formatDateTime = (dateString: string | null) => {
    if (!dateString) return '-'
    const date = new Date(dateString)
    return date.toLocaleString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4 animate-bounce">⏳</div>
          <p className="text-gray-600">กำลังโหลดผลการสอบ...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <header className="bg-indigo-700 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <h1 className="text-2xl font-bold">📊 ผลการสอบ</h1>
          {exam && (
            <p className="text-sm text-indigo-200 mt-1">
              {exam.course_code} - {exam.course_name} | {exam.title}
            </p>
          )}
          <button
            onClick={() => router.push('/admin/exams')}
            className="text-sm text-indigo-200 hover:text-white mt-1 flex items-center gap-1"
          >
            ← กลับหน้าจัดการข้อสอบ
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow p-4 border-l-4 border-indigo-500">
            <div className="text-sm text-gray-500">👥 ผู้เข้าสอบ</div>
            <div className="text-3xl font-bold text-indigo-700">{totalStudents}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 border-l-4 border-green-500">
            <div className="text-sm text-gray-500">✅ ผ่าน</div>
            <div className="text-3xl font-bold text-green-700">{passedCount}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 border-l-4 border-red-500">
            <div className="text-sm text-gray-500">❌ ไม่ผ่าน</div>
            <div className="text-3xl font-bold text-red-700">{failedCount}</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 border-l-4 border-purple-500">
            <div className="text-sm text-gray-500">📈 คะแนนเฉลี่ย</div>
            <div className="text-3xl font-bold text-purple-700">{avgScore}%</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">📤 นำออกข้อมูล</h3>
          <div className="flex flex-wrap gap-3">
            {/* ปุ่มที่ 1: Export สรุปผลสอบ */}
            <button
              onClick={handleExportExcel}
              disabled={exporting || results.length === 0}
              className="px-5 py-2.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium disabled:opacity-50 shadow-sm transition-all flex items-center gap-2"
              title="Export สรุปคะแนนรายบุคคล"
            >
              {exporting ? '⏳ กำลัง Export...' : '📊 สรุปผลสอบ (Excel)'}
            </button>

            {/* ปุ่มที่ 2: Export รายงานคำตอบละเอียด */}
            <button
              onClick={handleExportDetailedReport}
              disabled={exportingDetailed || results.length === 0}
              className="px-5 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-md hover:from-green-600 hover:to-emerald-700 font-medium disabled:opacity-50 shadow-md transition-all flex items-center gap-2"
              title="Export รายงานคำตอบละเอียด (ทุกข้อ ถูก/ผิด)"
            >
              {exportingDetailed ? '⏳ กำลัง Export...' : '📋 รายงานคำตอบ (Excel)'}
            </button>
          </div>

          {results.length === 0 && (
            <p className="text-xs text-gray-500 mt-2">
              ⚠️ ยังไม่มีข้อมูลผู้เข้าสอบ - กรุณาให้นักศึกษาทำข้อสอบก่อน
            </p>
          )}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-lg shadow p-4 mb-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              placeholder="🔍 ค้นหารหัสนักศึกษา หรือ ชื่อ..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <select
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              className="px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- ทุกกลุ่มเรียน --</option>
              <option value="001">กลุ่ม 001</option>
              <option value="002">กลุ่ม 002</option>
              <option value="003">กลุ่ม 003</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-4 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- ทุกสถานะ --</option>
              <option value="passed">✅ ผ่าน</option>
              <option value="failed">❌ ไม่ผ่าน</option>
            </select>
          </div>
        </div>

        {/* Results Table */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          {filteredResults.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              {results.length === 0 ? 'ยังไม่มีผู้เข้าสอบในข้อสอบนี้' : 'ไม่พบข้อมูลที่ตรงกับตัวกรอง'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">#</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">รหัสนักศึกษา</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">ชื่อ-นามสกุล</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">กลุ่ม</th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">คะแนน</th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">%</th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">สถานะ</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">เวลาส่ง</th>
                    {/* ⭐ ซ่อนคอลัมน์ "จัดการ" ด้วยตัวแปรควบคุม */}
                    {SHOW_MANAGE_BUTTONS && (
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">จัดการ</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredResults.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 text-sm text-gray-500">{idx + 1}</td>
                      <td className="px-4 py-3 text-sm font-mono font-medium">{r.student_code}</td>
                      <td className="px-4 py-3 text-sm font-medium">{r.full_name}</td>
                      <td className="px-4 py-3 text-sm font-mono text-indigo-600">{r.section || '-'}</td>
                      <td className="px-4 py-3 text-sm text-center font-semibold">
                        {r.score || 0} / {r.total_score || 0}
                      </td>
                      <td className="px-4 py-3 text-sm text-center font-semibold">
                        {(r.percentage || 0).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-sm text-center">
                        {r.passed ? (
                          <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-full font-medium">
                            ✅ ผ่าน
                          </span>
                        ) : (
                          <span className="px-2 py-1 text-xs bg-red-100 text-red-800 rounded-full font-medium">
                            ❌ ไม่ผ่าน
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {formatDateTime(r.submitted_at)}
                      </td>
                      {/* ⭐ ซ่อนปุ่มแก้ไข/ลบ ด้วยตัวแปรควบคุม */}
                      {SHOW_MANAGE_BUTTONS && (
                        <td className="px-4 py-3 text-sm text-right space-x-2">
                          <button
                            onClick={() => router.push(`/admin/attempts/edit?id=${r.id}`)}
                            className="text-indigo-600 hover:text-indigo-800 text-xs font-medium px-2 py-1 rounded hover:bg-indigo-50 transition-colors"
                            title="แก้ไขคำตอบและคำนวณคะแนนใหม่"
                          >
                            ✏️ แก้ไข
                          </button>
                          <button
                            onClick={() => handleDelete(r.id, r.full_name)}
                            className="text-red-600 hover:text-red-800 text-xs font-medium px-2 py-1 rounded hover:bg-red-50 transition-colors"
                            title="ลบผลสอบนี้"
                          >
                            🗑️ ลบ
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Stats */}
        <div className="mt-4 text-sm text-gray-500 flex justify-between items-center">
          <div>
            แสดง {filteredResults.length} จากทั้งหมด {totalStudents} คน
          </div>
          {(search || filterSection || filterStatus) && (
            <button
              onClick={() => { setSearch(''); setFilterSection(''); setFilterStatus(''); }}
              className="text-indigo-600 hover:text-indigo-800 font-medium"
            >
              ✕ ล้างตัวกรองทั้งหมด
            </button>
          )}
        </div>
      </main>
    </div>
  )
}