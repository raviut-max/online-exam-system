import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// ⭐ สร้าง transporter สำหรับ Gmail SMTP
function createTransporter() {
  const gmailUser = process.env.GMAIL_USER
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD

  if (!gmailUser || !gmailAppPassword) {
    console.warn('⚠️ [Forgot Password] GMAIL_USER หรือ GMAIL_APP_PASSWORD ไม่ถูกตั้งค่า')
    return null
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: gmailUser,
      pass: gmailAppPassword,
    },
  })
}

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

export async function POST(request: Request) {
  try {
    const { email } = await request.json()

    if (!email) {
      return NextResponse.json({ error: 'ต้องระบุอีเมล' }, { status: 400 })
    }

    // 1. ตรวจสอบ transporter
    const transporter = createTransporter()
    if (!transporter) {
      return NextResponse.json({ 
        error: 'ระบบอีเมลยังไม่พร้อมใช้งาน (กรุณาตั้งค่า GMAIL_USER และ GMAIL_APP_PASSWORD)' 
      }, { status: 500 })
    }

    // 2. ค้นหาผู้ใช้จากอีเมล
    const { data: user, error: userError } = await supabase
      .from('students')
      .select('id, student_code, full_name, email')
      .eq('email', email)
      .maybeSingle()

    if (userError || !user) {
      // ไม่พบผู้ใช้ - ไม่เปิดเผยว่ามีอีเมลนี้อยู่หรือไม่ (เพื่อความปลอดภัย)
      return NextResponse.json({ 
        success: true, 
        message: 'หากอีเมลนี้มีอยู่ในระบบ จะได้รับรหัส OTP ทางอีเมล' 
      })
    }

    // 3. สร้าง OTP
    const otp = generateOTP()
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000) // หมดอายุใน 10 นาที

    // 4. บันทึก OTP ลงฐานข้อมูล
    const { error: updateError } = await supabase
      .from('students')
      .update({
        otp_code: otp,
        otp_expires_at: expiresAt.toISOString(),
      })
      .eq('id', user.id)

    if (updateError) {
      console.error('❌ [Forgot Password] Update OTP Error:', updateError)
      return NextResponse.json({ error: 'ไม่สามารถบันทึก OTP ได้' }, { status: 500 })
    }

    // 5. ส่งอีเมล OTP ผ่าน Gmail
    const mailOptions = {
      from: `"ระบบสอบออนไลน์" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: '🔐 รหัส OTP สำหรับรีเซ็ตรหัสผ่าน',
      html: `
        <div style="font-family: 'TH Sarabun New', Tahoma, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%); color: white; padding: 20px; border-radius: 10px 10px 0 0; text-align: center;">
            <h1 style="margin: 0; font-size: 24px;">🔐 รีเซ็ตรหัสผ่าน</h1>
          </div>
          <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e5e7eb;">
            <p style="font-size: 16px; color: #374151;">สวัสดีคุณ <strong>${user.full_name}</strong>,</p>
            <p style="font-size: 16px; color: #374151;">คุณได้ขอรีเซ็ตรหัสผ่านสำหรับระบบสอบออนไลน์</p>
            <p style="font-size: 16px; color: #374151;">รหัส OTP ของคุณคือ:</p>
            <div style="background: white; border: 2px dashed #4f46e5; border-radius: 10px; padding: 20px; text-align: center; margin: 20px 0;">
              <span style="font-size: 36px; font-weight: bold; color: #4f46e5; letter-spacing: 8px;">${otp}</span>
            </div>
            <p style="font-size: 14px; color: #6b7280;">⏰ รหัส OTP จะหมดอายุใน <strong>10 นาที</strong></p>
            <p style="font-size: 14px; color: #6b7280;">🔒 หากไม่ได้เป็นผู้ขอรีเซ็ตรหัสผ่าน กรุณาเพิกเฉยต่ออีเมลนี้</p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
            <p style="font-size: 12px; color: #9ca3af; text-align: center;">
              © ระบบสอบออนไลน์ | มหาวิทยาลัยราชภัฏสุราษฎร์ธานี
            </p>
          </div>
        </div>
      `,
    }

    await transporter.sendMail(mailOptions)

    console.log('✅ [Forgot Password] ส่ง OTP สำเร็จ:', email)

    return NextResponse.json({ 
      success: true, 
      message: 'หากอีเมลนี้มีอยู่ในระบบ จะได้รับรหัส OTP ทางอีเมล' 
    })

  } catch (error: any) {
    console.error('💥 [Forgot Password] CRITICAL Error:', error)
    return NextResponse.json({ 
      error: error.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' 
    }, { status: 500 })
  }
}