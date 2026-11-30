import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// GET: ดึงข้อมูล attempt + คำถามทั้งหมด
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: attemptId } = await params

    // 1. ดึง attempt พร้อมข้อมูลนักศึกษาและ exam
    const { data: attempt, error: attemptError } = await supabase
      .from('exam_attempts')
      .select(`
        *,
        students (
          student_code,
          full_name,
          email
        ),
        exam_sessions (
          id,
          title,
          start_time,
          end_time,
          exams (
            id,
            title,
            course_id,
            course_code,
            passing_score,
            courses (
              course_name
            )
          )
        )
      `)
      .eq('id', attemptId)
      .single()

    if (attemptError || !attempt) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลการสอบ' }, { status: 404 })
    }

    // 2. ดึงคำถามทั้งหมดของ exam นี้
    const examId = attempt.exam_sessions?.exams?.id
    const { data: questions, error: questionsError } = await supabase
      .from('questions')
      .select('*')
      .eq('exam_id', examId)
      .order('order_number', { ascending: true })

    if (questionsError) {
      return NextResponse.json({ error: 'ไม่สามารถดึงข้อมูลคำถามได้' }, { status: 500 })
    }

    // 3. รวมข้อมูล answers เข้ากับ questions
    const answers = attempt.answers || {}
    const questionsWithAnswers = (questions || []).map((q: any) => ({
      ...q,
      student_answer: answers[q.id] || null,
      is_correct: answers[q.id]?.toUpperCase() === q.correct_answer?.toUpperCase(),
    }))

    return NextResponse.json({
      attempt: {
        id: attempt.id,
        student_code: attempt.students?.student_code,
        student_name: attempt.students?.full_name,
        student_email: attempt.students?.email,
        exam_title: attempt.exam_sessions?.exams?.title,
        course_code: attempt.exam_sessions?.exams?.course_code,
        course_name: attempt.exam_sessions?.exams?.courses?.course_name,
        session_title: attempt.exam_sessions?.title,
        started_at: attempt.started_at,
        submitted_at: attempt.submitted_at,
        time_used: attempt.time_used,  // ⭐ ส่ง time_used กลับไปให้ดู (แต่ไม่แก้ไข)
        score: attempt.score,
        total_score: attempt.total_score,
        percentage: attempt.percentage,
        passed: attempt.passed,
      },
      questions: questionsWithAnswers,
    })

  } catch (error: any) {
    console.error('❌ [Admin Attempt GET] Error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

// POST: อัพเดทคำตอบและคำนวณคะแนนใหม่ (⚠️ ไม่แก้ไข time_used, started_at, submitted_at)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: attemptId } = await params
    const { answers } = await request.json()

    if (!answers || typeof answers !== 'object') {
      return NextResponse.json({ error: 'ข้อมูลคำตอบไม่ถูกต้อง' }, { status: 400 })
    }

    // 1. ดึง attempt และ questions
    const { data: attempt, error: attemptError } = await supabase
      .from('exam_attempts')
      .select(`
        *,
        exam_sessions (
          exam_id,
          exams (
            passing_score
          )
        )
      `)
      .eq('id', attemptId)
      .single()

    if (attemptError || !attempt) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลการสอบ' }, { status: 404 })
    }

    const examId = attempt.exam_sessions?.exam_id

    // 2. ดึงคำถามทั้งหมด
    const { data: questions, error: questionsError } = await supabase
      .from('questions')
      .select('id, correct_answer, points')
      .eq('exam_id', examId)

    if (questionsError) {
      return NextResponse.json({ error: 'ไม่สามารถดึงข้อมูลคำถามได้' }, { status: 500 })
    }

    // 3. คำนวณคะแนนใหม่
    let totalScore = 0
    let earnedScore = 0

    if (questions && Array.isArray(questions)) {
      questions.forEach((q: any) => {
        const qPoints = Number(q.points) || 1
        totalScore += qPoints

        const userAns = String(answers[q.id] || '').trim().toUpperCase()
        const correctAns = String(q.correct_answer || '').trim().toUpperCase()

        if (userAns === correctAns) {
          earnedScore += qPoints
        }
      })
    }

    const percentage = totalScore > 0 ? (earnedScore / totalScore) * 100 : 0
    const passingScore = Number(attempt.exam_sessions?.exams?.passing_score) || 50
    const passed = percentage >= passingScore

    console.log('📊 [Admin Attempt POST] คะแนนใหม่:', {
      earnedScore,
      totalScore,
      percentage,
      passed,
    })

    // 4. ⭐ อัพเดทเฉพาะ answers และคะแนน (ไม่แก้ไข time_used, started_at, submitted_at)
    const { error: updateError } = await supabase
      .from('exam_attempts')
      .update({
        answers: answers,          // ✅ อัพเดทคำตอบใหม่
        score: earnedScore,        // ✅ อัพเดทคะแนนใหม่
        total_score: totalScore,   // ✅ อัพเดทคะแนนเต็ม (กรณีเปลี่ยนโจทย์)
        percentage: percentage,    // ✅ อัพเดทเปอร์เซ็นต์ใหม่
        passed: passed,            // ✅ อัพเดทสถานะผ่าน/ไม่ผ่านใหม่
        // ❌ ไม่อัพเดท: time_used, started_at, submitted_at, shuffle_map
      })
      .eq('id', attemptId)

    if (updateError) {
      console.error('❌ [Admin Attempt POST] Update Error:', updateError)
      return NextResponse.json({ error: 'ไม่สามารถบันทึกข้อมูลได้' }, { status: 500 })
    }

    console.log('✅ [Admin Attempt POST] อัพเดทสำเร็จ:', attemptId)
    console.log('⏰ [Admin Attempt POST] time_used คงเดิม:', attempt.time_used)

    return NextResponse.json({
      success: true,
      message: 'บันทึกคำตอบสำเร็จ (เวลาที่ใช้ทำข้อสอบไม่เปลี่ยนแปลง)',
      new_score: earnedScore,
      new_percentage: percentage,
      new_passed: passed,
      time_used_unchanged: attempt.time_used,  // ⭐ ส่งกลับไปยืนยันว่าเวลาไม่เปลี่ยน
    })

  } catch (error: any) {
    console.error('❌ [Admin Attempt POST] CRITICAL Error:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}