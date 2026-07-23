const nodemailer = require('nodemailer');

function getTransport() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    return null; // TODO: set SMTP_HOST/SMTP_USER/SMTP_PASS in .env to enable real email
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

async function sendEmail({ to, subject, html }) {
  const transport = getTransport();
  if (!transport) {
    console.log(`[email:stub] Would send to ${to} — "${subject}" (set SMTP_* in .env to actually send)`);
    return { stubbed: true };
  }
  return transport.sendMail({ from: process.env.EMAIL_FROM, to, subject, html });
}

const templates = {
  passwordReset: (link) => `<p>Reset your MediAssist AI password:</p><a href="${link}">${link}</a><p>This link expires shortly and can only be used once.</p>`,
  renewalReminder: (policyName, daysLeft) => `<p>Your policy <b>${policyName}</b> renews in ${daysLeft} day(s). Review it in your MediAssist dashboard.</p>`,
  enquiryUpdate: (ticketNumber, status) => `<p>Your enquiry <b>${ticketNumber}</b> status changed to <b>${status}</b>.</p>`
};

module.exports = { sendEmail, templates };
