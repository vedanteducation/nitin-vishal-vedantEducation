const nodemailer = require('nodemailer');
require('dotenv').config({path: '.env'});

async function testTransporter() {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_APP_PASS
    },
    tls: { rejectUnauthorized: false },
    logger: true, // Enable logs
    debug: true
  });

  console.log('Testing connection...');
  transporter.verify((error, success) => {
    if (error) {
      console.error('❌ Verify failed:', error);
    } else {
      console.log('✅ Server connected, auth successful');
    }
  });
}

testTransporter();
