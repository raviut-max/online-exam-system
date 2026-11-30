import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// GET: ดึงรายงานคำตอบละเอียดทั้งหมด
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

    // 2. ดึงโจทย์ทั้งหมดของข้อสอบนี้ (เรียงตาม order_number)
    const { data: questions, error: questionsError } = await supabase
      .from('questions')
      .select('id, order_number, question_text, correct_answer, topic')
      .eq('exam_id', examId)
      .order('order_number', { ascending: true })

    if (questionsError) throw questionsError

    // 3. ดึง Sessions ของข้อสอบนี้
    const { data: sessions } = await supabase
      .from('exam_sessions')
      .select('id, title')
      .eq('exam_id', examId)
    const sessionIds = sessions?.map((s: any) => s.id) || []

    // 4. ดึง Attempts ทั้งหมดที่ส่งแล้ว
    const { data: attempts, error: attemptsError } = await supabase
      .from('exam_attempts')
      .select(`
        id,
        student_id,
        session_id,
        submitted_at,
        score,
        total_score,
        percentage,
        passed,
        answers
      `)
      .in('session_id', sessionIds)
      .not('submitted_at', 'is', null)
      .order('submitted_at', { ascending: true })

    if (attemptsError) throw attemptsError

    // 5. ดึงข้อมูลนักศึกษา
    const studentIds = [...new Set((attempts || []).map((a: any) => a.student_id))]
    let studentsMap: Record<string, any> = {}
    if (studentIds.length > 0) {
      const { data: students } = await supabase
        .from('students')
        .select('id, student_code, full_name')
        .in('id', studentIds)
      if (students) {
        students.forEach((s: any) => { studentsMap[s.id] = s })
      }
    }

    // 6. ดึง section จาก course_enrollments
    let enrollmentsMap: Record<string, string> = {}
    if (exam.course_id && studentIds.length > 0) {
      const { data: enrollments } = await supabase
        .from('course_enrollments')
        .select('student_id, section')
        .eq('course_id', exam.course_id)
        .in('student_id', studentIds)
      if (enrollments) {
        enrollments.forEach((e: any) => { enrollmentsMap[e.student_id] = e.section })
      }
    }

    // 7. สร้างข้อมูลรายงาน
    const reportData = (attempts || []).map((attempt: any) => {
      const student = studentsMap[attempt.student_id] || {}
      const answers = attempt.answers || {}
      const session = sessions?.find((s: any) => s.id === attempt.session_id)

      // สร้างข้อมูลคำตอบแต่ละข้อ
      const questionAnswers: Record<string, any> = {}
      let correctCount = 0

      questions.forEach((q: any) => {
        const studentAnswer = answers[q.id] || ''
        const isCorrect = studentAnswer.toUpperCase() === (q.correct_answer || '').toUpperCase()
        if (isCorrect) correctCount++

        questionAnswers[`Q${q.order_number}`] = studentAnswer || '-'
        questionAnswers[`Q${q.order_number}_status`] = isCorrect ? '✓' : '✗'
      })

      return {
        student_code: student.student_code || 'N/A',
        full_name: student.full_name || 'N/A',
        section: enrollmentsMap[attempt.student_id] || 'N/A',
        session_title: session?.title || 'N/A',
        submitted_at: attempt.submitted_at,
        score: attempt.score,
        total_score: attempt.total_score,
        percentage: attempt.percentage,
        passed: attempt.passed ? 'ผ่าน' : 'ไม่ผ่าน',
        correct_count: correctCount,
        total_questions: questions.length,
        ...questionAnswers,
      }
    })

    // ถ้าต้องการ Export Excel
    if (exportType === 'excel') {
      const workbook = XLSX.utils.book_new()

      // Sheet 1: รายงานคำตอบละเอียด
      const worksheet = XLSX.utils.json_to_sheet(reportData)

      // ตั้งค่าความกว้างคอลัมน์
      const colWidths = [
        { wch: 15 },  // student_code
        { wch: 30 },  // full_name
        { wch: 10 },  // section
        { wch: 20 },  // session_title
        { wch: 20 },  // submitted_at
        { wch: 10 },  // score
        { wch: 10 },  // total_score
        { wch: 10 },  // percentage
        { wch: 10 },  // passed
        { wch: 12 },  // correct_count
        { wch: 12 },  // total_questions
      ]

      // เพิ่มคอลัมน์สำหรับแต่ละข้อ (Q1, Q1_status, Q2, Q2_status, ...)
      questions.forEach(() => {
        colWidths.push({ wch: 8 })  // Qn
        colWidths.push({ wch: 8 })  // Qn_status
      })

      worksheet['!cols'] = colWidths

      // Freeze panes (ตรึงคอลัมน์แรก)
      worksheet['!freeze'] = { xSplit: 10, ySplit: 1 }

      XLSX.utils.book_append_sheet(workbook, worksheet, 'รายงานคำตอบ')

      // Sheet 2: สรุปสถิติ
      const summaryData = questions.map((q: any, idx: number) => {
        let correctCount = 0
        let totalCount = 0

        reportData.forEach((student: any) => {
          const answer = student[`Q${q.order_number}`]
          if (answer && answer !== '-') {
            totalCount++
            if (student[`Q${q.order_number}_status`] === '✓') {
              correctCount++
            }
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
          'คำตอบที่ถูก': q.correct_answer,
        }
      })

      const summarySheet = XLSX.utils.json_to_sheet(summaryData)
      summarySheet['!cols'] = [
        { wch: 8 }, { wch: 20 }, { wch: 12 }, { wch: 10 },
        { wch: 10 }, { wch: 15 }, { wch: 12 }
      ]
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'สรุปสถิติรายข้อ')

      // สร้าง Buffer และส่งกลับ
      const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
      const fileName = `${exam.courses?.course_code || 'exam'}_${exam.title}_detailed_report.xlsx`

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
      questions: questions.map((q: any, idx: number) => ({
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