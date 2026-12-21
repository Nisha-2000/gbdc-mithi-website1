# Sadique Faqeer Government Boys Degree College, Mithi: website
Node.js + Express + SQLite + EJS. One view file per page in `views/`.

## Run
    npm install
    copy .env.example .env      (Windows)   |   cp .env.example .env   (Linux/Mac)
    npm start                   # http://localhost:3000

## First admin account
On first start there is no admin. Open **/admin/register** immediately and create the first admin
(the page closes for the public as soon as one exists; only a logged-in admin can add more).
The admin login is not linked on the public site: go to **/admin/login**.
Passwords: 10–72 characters with upper-case, lower-case, number and symbol, no spaces. Stored with bcrypt (cost 12).

## Contact form → email
Fill SMTP_* and MAIL_TO in `.env` (for Gmail: turn on 2-step verification and create an "App password").
Every message is saved in the database and, when SMTP is configured, emailed to MAIL_TO
(Reply-To is the visitor's address). Admin dashboard shows whether each message was emailed.
Anti-spam: hidden honeypot field + 5 messages per hour per visitor.

## Replace / add
- public/img/logo.jpeg (logo), public/img/principal.jpg (principal's photo), a higher-resolution public/img/college.jpg
- Address, email: COLLEGE at the top of server.js
- About text: views/about.ejs; subjects: PROGRAMS in server.js
- Notices, faculty, labs, achievements, carousel slides: upload from /admin

Theme: set `theme` in server.js ('sky', 'emerald' or 'maroon').
Before going live: use HTTPS (set NODE_ENV=production), keep `.env` private, back up data.db and public/uploads.
