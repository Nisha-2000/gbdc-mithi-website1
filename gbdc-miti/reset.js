// Forgot password: a single-use link, valid 30 minutes, emailed to the college address
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

module.exports = (app, { db, transporter, mailTo, csrf, strongPw }) => {
  const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
  const ready = () => db.execute(
    'CREATE TABLE IF NOT EXISTS resets(admin_id INTEGER PRIMARY KEY, token TEXT, expires INTEGER)');
  // Never built from the request's Host header (that can be faked)
  const siteUrl = () => process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL
      : 'http://localhost:' + (process.env.PORT || 3000));
  const LIFE = 30 * 60e3;
  const findToken = async t => (await db.execute({
    sql: 'SELECT a.id, a.username FROM resets r JOIN admins a ON a.id = r.admin_id WHERE r.token = ? AND r.expires > ?',
    args: [sha(t), Date.now()]
  })).rows[0];

  const forgot = (res, msg, err) => res.render('forgot', { title: 'Forgot password', msg, err });
  app.get('/admin/forgot', (req, res) => forgot(res, null, null));

  app.post('/admin/forgot', csrf, async (req, res, next) => {
    try {
      if (!transporter) return forgot(res, null, 'Email is not configured on this server.');
      await ready();
      const a = (await db.execute({
        sql: 'SELECT id, username FROM admins WHERE username = ?',
        args: [String(req.body.username || '').trim()]
      })).rows[0];
      if (a) {
        const old = (await db.execute({ sql: 'SELECT expires FROM resets WHERE admin_id = ?', args: [a.id] })).rows[0];
        // at most one email every 2 minutes
        if (!old || Number(old.expires) - Date.now() < LIFE - 2 * 60e3) {
          const token = crypto.randomBytes(32).toString('hex');
          await db.execute({
            sql: 'INSERT OR REPLACE INTO resets(admin_id, token, expires) VALUES(?,?,?)',
            args: [a.id, sha(token), Date.now() + LIFE]
          });
          await transporter.sendMail({
            from: `"College Website" <${process.env.SMTP_USER}>`,
            to: mailTo(),
            subject: 'Reset your website admin password',
            text: `A password reset was requested for admin "${a.username}".\n\n` +
              `${siteUrl()}/admin/reset/${token}\n\n` +
              'The link works once and expires in 30 minutes. If you did not ask for it, ignore this email.'
          });
        }
      }
      // same answer whether or not the username exists
      forgot(res, 'If that username exists, a reset link has been sent to the college email.', null);
    } catch (e) { next(e); }
  });

  const page = (res, token, valid, err) => res.render('reset', { title: 'Set new password', token, valid, err });

  app.get('/admin/reset/:token', async (req, res, next) => {
    try {
      await ready();
      page(res, req.params.token, !!(await findToken(req.params.token)), null);
    } catch (e) { next(e); }
  });

  app.post('/admin/reset/:token', csrf, async (req, res, next) => {
    try {
      await ready();
      const { token } = req.params;
      const a = await findToken(token);
      if (!a) return page(res, token, false, null);
      const { password = '', confirm = '' } = req.body;
      const err = strongPw(password, a.username) || (password !== confirm ? 'Passwords do not match.' : null);
      if (err) return page(res, token, true, err);
      await db.execute({ sql: 'UPDATE admins SET hash = ? WHERE id = ?', args: [bcrypt.hashSync(password, 12), a.id] });
      await db.execute({ sql: 'DELETE FROM resets WHERE admin_id = ?', args: [a.id] });
      res.redirect('/admin/login');
    } catch (e) { next(e); }
  });
};