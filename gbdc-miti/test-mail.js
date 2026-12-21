require('dotenv').config();
const nodemailer = require('nodemailer');

const pass = (process.env.SMTP_PASS || '').replace(/\s/g, '');

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  requireTLS: true,
  auth: { user: process.env.SMTP_USER, pass },
  connectionTimeout: 15000,
});

(async () => {
  console.log('USER:', process.env.SMTP_USER, '| PASS length:', pass.length, '| TO:', process.env.COLLEGE_EMAIL);
  try {
    await transporter.verify();
    console.log('✅ Login OK');
    const info = await transporter.sendMail({
      from: `"College Website" <${process.env.SMTP_USER}>`,
      to: process.env.COLLEGE_EMAIL,
      subject: 'Test email',
      text: 'If you can read this, email sending works.',
    });
    console.log('✅ Sent:', info.response);
  } catch (e) {
    console.error('❌ Failed:', e.message);
  }
})();