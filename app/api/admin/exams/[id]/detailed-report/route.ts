import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: examId } = await params
    const { searchParams } = new URL(request.url)
    const exportType = searchParams.get('export')

    // 1. ดึงข้อมูลข้อสอบ
    const { data: exam, error: examError } = await supabase
      .from('exams')
      .select('*, courses(course_code, course_name)')
      .eq('id', examId)
      .single()

    if (examError || !exam) {
      return NextResponse.json({ error: 'ไม่พบข้อสอบ' }, { status: 404 })
    }

    // 2. ดึงโจทย์ทั้งหมด
    const { data: questions } = await supabase
      .from('questions')
      .select('id, order_number, question_text, correct_answer, topic')
      .eq('exam_id', examId)
      .order('order_number', { ascending: true })

    // 3. ดึง Sessions
    const { data: sessions } = await supabase
      .from('exam_sessions')
      .select('id, title')
      .eq('exam_id', examId)
    const sessionIds = sessions?.map((s: any) => s.id) || []

    // 4. ดึง Attempts
    const { data: attempts } = await supabase
      .from('exam_attempts')
      .select(`
        id, student_id, session_id, submitted_at,
        score, total_score, percentage, passed, answers
      `)
      .in('session_id', sessionIds)
      .not('submitted_at', 'is', null)
      .order('submitted_at', { ascending: true })

    // 5. ดึงข้อมูลนักศึกษา
    const studentIds = [...new Set((attempts || []).map((a: any) => a.student_id))]
    let studentsMap: Record<string, any> = {}
    let enrollmentsMap: Record<string, string> = {}

    if (studentIds.length > 0) {
      const { data: students } = await supabase
        .from('students')
        .select('id, student_code, full_name')
        .in('id', studentIds)
      if (students) {
        students.forEach((s: any) => { studentsMap[s.id] = s })
      }

      if (exam.course_id) {
        const { data: enrollments } = await supabase
          .from('course_enrollments')
          .select('student_id, section')
          .eq('course_id', exam.course_id)
          .in('student_id', studentIds)
        if (enrollments) {
          enrollments.forEach((e: any) => { enrollmentsMap[e.student_id] = e.section })
        }
      }
    }

    // 6. สร้างข้อมูลรายงาน
    const reportData = (attempts || []).map((attempt: any) => {
      const student = studentsMap[attempt.student_id] || {}
      const answers = attempt.answers || {}
      const session = sessions?.find((s: any) => s.id === attempt.session_id)

      const row: Record<string, any> = {
        'ลำดับ': 0,
        'รหัสนักศึกษา': student.student_code || '-',
        'ชื่อ-นามสกุล': student.full_name || '-',
        'กลุ่ม': enrollmentsMap[attempt.student_id] || '-',
        'คะแนน': attempt.score || 0,
        'คะแนนเต็ม': attempt.total_score || 0,
        'เปอร์เซ็นต์': attempt.percentage || 0,
        'สถานะ': attempt.passed ? 'ผ่าน' : 'ไม่ผ่าน',
      }

      // เพิ่มคอลัมน์สำหรับแต่ละข้อ
      ;(questions || []).forEach((q: any, idx: number) => {
        const studentAnswer = answers[q.id] || ''
        const isCorrect = studentAnswer.toUpperCase() === (q.correct_answer || '').toUpperCase()
        row[`Q${idx + 1}`] = studentAnswer || '-'
        row[`Q${idx + 1}_status`] = isCorrect ? '✓' : '✗'
      })

      return row
    })

    // เพิ่มลำดับ
    reportData.forEach((r, idx) => { r['ลำดับ'] = idx + 1 })

    // 7. ถ้า Export Excel
    if (exportType === 'excel') {
      const workbook = XLSX.utils.book_new()

      // Sheet 1: รายงานคำตอบ
      const worksheet = XLSX.utils.json_to_sheet(reportData)
      XLSX.utils.book_append_sheet(workbook, worksheet, 'รายงานคำตอบ')

      // Sheet 2: สรุปสถิติรายข้อ
      const summaryData = (questions || []).map((q: any, idx: number) => {
        let correctCount = 0
        let totalCount = 0

        reportData.forEach((student: any) => {
          const status = student[`Q${idx + 1}_status`]
          if (status) {
            totalCount++
            if (status === '✓') correctCount++
          }
        })

        const accuracy = totalCount > 0 ? (correctCount / totalCount) * 100 : 0

        return {
          'ข้อที่': idx + 1,
          'หัวข้อ': q.topic || '-',
          'จำนวนผู้ตอบ': totalCount,
          'ตอบถูก': correctCount,
          'ตอบผิด': totalCount - correctCount,
          'ความถูกต้อง (%)': Math.round(accuracy * 10) / 10,
          'คำตอบที่ถูก': q.correct_answer || '-',
        }
      })

      const summarySheet = XLSX.utils.json_to_sheet(summaryData)
      summarySheet['!cols'] = [
        { wch: 8 }, { wch: 25 }, { wch: 12 }, { wch: 10 },
        { wch: 10 }, { wch: 15 }, { wch: 12 }
      ]
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'สรุปสถิติรายข้อ')

      const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
      const fileName = `${exam.courses?.course_code || 'exam'}_${exam.title}_detailed.xlsx`

      return new NextResponse(excelBuffer, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        },
      })
    }

    // Return JSON
    return NextResponse.json({
      exam: {
        course_code: exam.courses?.course_code,
        course_name: exam.courses?.course_name,
        title: exam.title,
      },
      questions: (questions || []).map((q: any, idx: number) => ({
        order: idx + 1,
        id: q.id,
        question_text: q.question_text,
        correct_answer: q.correct_answer,
        topic: q.topic,
      })),
      report: reportData,
    })

  } catch (error: any) {
    console.error('Detailed Report Error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}