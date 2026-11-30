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

    // 2. ดึงโจทย์ทั้งหมด (เรียงตาม order_number)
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

    // 4. ดึง Attempts ที่ส่งแล้ว (เรียงตาม student_code)
    const { data: attempts } = await supabase
      .from('exam_attempts')
      .select(`
        id, student_id, session_id, submitted_at,
        score, total_score, percentage, passed, answers
      `)
      .in('session_id', sessionIds)
      .not('submitted_at', 'is', null)

    // 5. ดึงข้อมูลนักศึกษา (เรียงตาม student_code)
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

    // 6. สร้างข้อมูลนักศึกษาพร้อมคำตอบ (เรียงตาม student_code)
    const sortedAttempts = (attempts || []).sort((a: any, b: any) => {
      const codeA = studentsMap[a.student_id]?.student_code || ''
      const codeB = studentsMap[b.student_id]?.student_code || ''
      return codeA.localeCompare(codeB)
    })

    const studentData = sortedAttempts.map((attempt: any) => {
      const student = studentsMap[attempt.student_id] || {}
      const answers = attempt.answers || {}
      return {
        student_id: attempt.student_id,
        student_code: student.student_code || '-',
        full_name: student.full_name || '-',
        section: enrollmentsMap[attempt.student_id] || '-',
        score: attempt.score || 0,
        total_score: attempt.total_score || 0,
        percentage: attempt.percentage || 0,
        passed: attempt.passed,
        answers: answers,
      }
    })

    // 7. ถ้า Export Excel
    if (exportType === 'excel') {
      const workbook = XLSX.utils.book_new()
      const totalQuestions = questions?.length || 0
      const QUESTIONS_PER_PAGE = 10

      // คำนวณจำนวนหน้า (sheets)
      const totalPages = Math.ceil(totalQuestions / QUESTIONS_PER_PAGE)

      // สร้าง Sheets สำหรับแต่ละช่วงข้อ (Q1-Q10, Q11-Q20, ...)
      for (let page = 0; page < totalPages; page++) {
        const startIdx = page * QUESTIONS_PER_PAGE
        const endIdx = Math.min(startIdx + QUESTIONS_PER_PAGE, totalQuestions)
        const pageQuestions = questions?.slice(startIdx, endIdx) || []

        const sheetName = `Q${startIdx + 1}-Q${endIdx}`

        // สร้างข้อมูลสำหรับ Sheet นี้
        const sheetData = studentData.map((student: any) => {
          const row: Record<string, any> = {
            'รหัสนักศึกษา': student.student_code,
            'ชื่อ-นามสกุล': student.full_name,
            'กลุ่ม': student.section,
            'คะแนน': student.score,
            'คะแนนเต็ม': student.total_score,
            'เปอร์เซ็นต์': `${student.percentage.toFixed(1)}%`,
            'สถานะ': student.passed ? 'ผ่าน' : 'ไม่ผ่าน',
          }

          // เพิ่มคอลัมน์สำหรับแต่ละข้อในหน้านี้
          pageQuestions.forEach((q: any, idx: number) => {
            const questionNum = startIdx + idx + 1
            const studentAnswer = student.answers[q.id] || ''
            const isCorrect = studentAnswer.toUpperCase() === (q.correct_answer || '').toUpperCase()

            row[`Q${questionNum}`] = studentAnswer || '-'
            row[`Q${questionNum}_R`] = isCorrect ? '✓' : '✗'
          })

          return row
        })

        // สร้าง Sheet
        const worksheet = XLSX.utils.json_to_sheet(sheetData)

        // ตั้งค่าความกว้างคอลัมน์
        const colWidths = [
          { wch: 15 },  // รหัสนักศึกษา
          { wch: 35 },  // ชื่อ-นามสกุล
          { wch: 8 },   // กลุ่ม
          { wch: 10 },  // คะแนน
          { wch: 10 },  // คะแนนเต็ม
          { wch: 12 },  // เปอร์เซ็นต์
          { wch: 10 },  // สถานะ
        ]

        // เพิ่มคอลัมน์สำหรับแต่ละข้อ (Qn, Qn_R)
        pageQuestions.forEach(() => {
          colWidths.push({ wch: 8 })   // Qn
          colWidths.push({ wch: 8 })   // Qn_R
        })

        worksheet['!cols'] = colWidths

        // ตรึงคอลัมน์ (freeze panes) - ตรึง 7 คอลัมน์แรก (รหัสนักศึกษา - สถานะ)
        worksheet['!freeze'] = { xSplit: 7, ySplit: 1 }

        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)
      }

      // Sheet สรุปสถิติรายข้อ
      const summaryData = (questions || []).map((q: any, idx: number) => {
        let correctCount = 0
        let totalCount = 0

        studentData.forEach((student: any) => {
          const studentAnswer = student.answers[q.id] || ''
          if (studentAnswer && studentAnswer !== '-') {
            totalCount++
            const isCorrect = studentAnswer.toUpperCase() === (q.correct_answer || '').toUpperCase()
            if (isCorrect) correctCount++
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

      // สร้าง Buffer และส่งกลับ
      const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
      const fileName = `${exam.courses?.course_code || 'exam'}_${exam.title}_detailed.xlsx`

      return new NextResponse(excelBuffer, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
        },
      })
    }

    // Return JSON สำหรับแสดงในหน้าเว็บ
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
      report: studentData,
    })

  } catch (error: any) {
    console.error('Detailed Report Error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}