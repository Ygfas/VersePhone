import nodemailer from "nodemailer";

// Kirim email lewat SMTP. Untuk Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465,
// SMTP_USER=<alamat gmail>, SMTP_PASS=<app password 16 huruf> (bukan password akun).
let transporter = null;

function getTransporter() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });
  }
  return transporter;
}

export function isMailConfigured() {
  return Boolean(getTransporter());
}

export async function sendPasswordOtpEmail(to, code) {
  const t = getTransporter();
  if (!t) return false;

  try {
    await t.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject: `Kode OTP reset password Versephone: ${code}`,
      text: `Kode OTP Anda: ${code}\n\nKode berlaku 10 menit. Jika Anda tidak meminta reset password, abaikan email ini.`,
      html: `
      <div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;border-radius:16px;background:#F5FAFF;border:1px solid #D6E6F7">
        <h2 style="color:#0D47A1;margin:0 0 8px">Versephone</h2>
        <p style="color:#334155;margin:0 0 16px">Gunakan kode berikut untuk membuat password baru:</p>
        <div style="font-size:34px;letter-spacing:8px;font-weight:700;color:#2196F3;text-align:center;background:#FFFFFF;border-radius:12px;padding:14px 0">${code}</div>
        <p style="color:#64748B;font-size:13px;margin:16px 0 0">Kode berlaku 10 menit. Jika Anda tidak meminta reset password, abaikan email ini.</p>
      </div>`,
    });
    return true;
  } catch (error) {
    // Kredensial SMTP salah/expired tidak boleh menggagalkan alur reset:
    // laporkan ke log, biarkan pemanggil memakai fallback kode dev.
    console.error("[mailer] gagal kirim OTP:", error.code || "", error.message);
    return false;
  }
}
