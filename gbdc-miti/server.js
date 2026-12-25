require('dotenv').config();
const nodemailer = require('nodemailer');

const express = require('express');
// const session = require('express-session');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
app.set('trust proxy', 1); 
app.get('/favicon.ico', (req, res) => res.status(204).end()); 
// Connect to the Turso database
const db = require('./database');

// Temporary local upload directory.
// We will handle permanent cloud file storage separately.
const UP = path.join(__dirname, 'public/uploads'); // legacy uploads (read-only on Vercel)



// Check whether an admin account exists in Turso
let adminExists = false;   // once an admin exists, don't ask the database again
async function noAdmin() {
  if (adminExists) return false;
  const result = await db.execute('SELECT 1 FROM admins LIMIT 1');
  adminExists = result.rows.length > 0;
  return !adminExists;
}

// ---- Email (Gmail) ----
require('dns').setDefaultResultOrder('ipv4first');

const MAIL_ON = !!(process.env.SMTP_USER && process.env.SMTP_PASS);
const MAIL_TO = () =>
  process.env.COLLEGE_EMAIL || process.env.MAIL_TO || process.env.SMTP_USER;

const transporter = MAIL_ON ? nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000
}) : null;

function checkMail(tries = 5) {
  if (!transporter) return;

  transporter.verify().catch(e => {
    if (e.code === 'EAUTH') {
      return console.error(
        'Email: Gmail rejected the login. Check SMTP_USER and SMTP_PASS.'
      );
    }

    console.error(
      'Email network problem:',
      e.code || 'no code',
      e.message
    );

    if (tries > 1) {
      setTimeout(() => checkMail(tries - 1), 30000);
    }
  });
}

if (transporter && !process.env.VERCEL) checkMail();
else if (!transporter) console.log('Email: NOT configured.');

// ---- Password validation ----
const strongPw = (pw, user = '') => {
  if (typeof pw !== 'string' || pw.length < 10)
    return 'Password must be at least 10 characters.';
  if (pw.length > 72)
    return 'Password must be at most 72 characters.';
  if (/\s/.test(pw))
    return 'Password cannot contain spaces.';
  if (!/[a-z]/.test(pw))
    return 'Add a lowercase letter.';
  if (!/[A-Z]/.test(pw))
    return 'Add an uppercase letter.';
  if (!/[0-9]/.test(pw))
    return 'Add a number.';
  if (!/[^A-Za-z0-9]/.test(pw))
    return 'Add a symbol (for example ! @ # $).';
  if (user && pw.toLowerCase().includes(user.toLowerCase()))
    return 'Password must not contain the username.';
  if (/^(password|12345|qwerty|admin)/i.test(pw))
    return 'Password is too common.';
  return null;
};

// ---- Contact form validation ----
const validContact = b => {
  const v = {
    name: (b.name || '').trim(),
    email: (b.email || '').trim(),
    phone: (b.phone || '').trim(),
    subject: (b.subject || '').trim(),
    message: (b.message || '').trim()
  }, e = {};

  if (!/^[\p{L}][\p{L} .'-]{1,79}$/u.test(v.name))
    e.name = 'Enter your full name (letters only, 2–80 characters).';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email) || v.email.length > 120)
    e.email = 'Enter a valid email address.';

  if (v.phone && !/^[0-9+\-\s]{7,15}$/.test(v.phone))
    e.phone = 'Enter a valid phone number.';

  if (v.subject.length < 3 || v.subject.length > 120)
    e.subject = 'Subject must be 3–120 characters.';

  if (v.message.length < 10 || v.message.length > 2000)
    e.message = 'Message must be 10–2000 characters.';

  return { e, v };
};

// ---- Startup sample data: Turso ----
async function initializeStartupData() {
  await db.execute('CREATE TABLE IF NOT EXISTS media(name TEXT PRIMARY KEY, type TEXT, data BLOB)');
  await db.execute('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY)');
  const seeded = await db.execute("SELECT 1 FROM meta WHERE k = 'seeded'");
  if (seeded.rows.length) return;
  const markSeeded = () => db.execute("INSERT OR IGNORE INTO meta(k) VALUES('seeded')");
  if (!(await noAdmin())) return markSeeded(); // existing site: never re-add samples
  const slides = await db.execute(
    'SELECT 1 FROM slides LIMIT 1'
  );

  if (slides.rows.length === 0) {
    const items = [
      [
        'Welcome to Sadique Faqeer Government Boys Degree College, Mithi',
        'Quality education in the heart of Tharparkar',
        'Brilliant Minds. Competitive Environment. Phenomenal Faculty',
        1
      ],
      [
        'Well-equipped science laboratories',
        'Dummy image: replace from the Admin dashboard',
        '/img/dummy-2.svg',
        2
      ],
      [
        'Achievements that make us proud',
        'Dummy image: replace from the Admin dashboard',
        '/img/dummy-3.svg',
        3
      ]
    ];

    for (const item of items) {
      await db.execute({
        sql: 'INSERT INTO slides(title,caption,img,pos) VALUES(?,?,?,?)',
        args: item
      });
    }
  }

  const notifications = await db.execute(
    'SELECT 1 FROM notifications LIMIT 1'
  );

  if (notifications.rows.length === 0) {
    const items = [
      [
        'Admissions open for Class XI 2026-27',
        'Admissions',
        'Admissions for Class XI (Pre-Medical, Pre-Engineering, Computer Science, Arts and Commerce) are now open.',
        1, '2026-10-14', 'sample-admission-notice.pdf'
      ],
      [
        'Mid-term examination schedule announced',
        'Examinations',
        'The mid-term examination schedule for Class XI and XII has been announced.',
        1, '2026-10-12', 'sample-exam-schedule.pdf'
      ],
      [
        'BS Chemistry lab timetable updated',
        'General',
        'The practical timetable for BS Chemistry has been updated.',
        0, '2026-10-10', null
      ],
      [
        'Scholarship applications open',
        'Scholarship',
        'Eligible students may submit scholarship applications at the college office before the deadline.',
        0, '2026-10-05', null
      ],
      [
        'Result of annual examination declared',
        'Results',
        'The annual examination results have been declared.',
        0, '2026-09-28', null
      ]
    ];

    for (const item of items) {
      await db.execute({
        sql: `INSERT INTO notifications
        (title,category,body,important,date,file)
        VALUES(?,?,?,?,?,?)`,
        args: item
      });
    }

  }

  const faculty = await db.execute(
    'SELECT 1 FROM faculty LIMIT 1'
  );

  // No sample faculty records are inserted.
  // Your existing faculty records are already in Turso.

  const achievements = await db.execute(
    'SELECT 1 FROM achievements LIMIT 1'
  );

  if (achievements.rows.length === 0) {
    const items = [
      ['Science Project Competition', 'Sample entry: our students won at the regional level.', 'Science Project', 'Regional'],
      ['Science Exhibition', 'Sample entry: first position at district level.', 'Science Project', 'District'],
      ['Young Scientists Fair', 'Sample entry: runner-up at district level.', 'Science Project', 'District'],
      ['Inter-College Speech Competition', 'Sample entry: speech winners at district level.', 'Speech', 'District'],
      ['English Declamation Contest', 'Sample entry: first position at district level.', 'Speech', 'District'],
      ['Urdu Speech Competition', 'Sample entry: second position at district level.', 'Speech', 'District']
    ];

    for (const item of items) {
      await db.execute({
        sql: `INSERT INTO achievements
        (title,detail,category,level)
        VALUES(?,?,?,?)`,
        args: item
      });
    }
  }

  await initializeHonours();
await importExistingGallery();
  await markSeeded();
  console.log('Turso startup data checked successfully.');
}

// Runs once per server instance. If it fails it is retried on the next request.
let startupPromise = null;
function ensureStartup() {
  if (!startupPromise) {
    startupPromise = initializeStartupData().catch(error => {
      console.error('Turso startup initialization failed:', error);
      startupPromise = null;
      throw error;
    });
  }
  return startupPromise;
}

const COLLEGE = {
  theme: 'sky', // 'sky' | 'emerald' | 'maroon'
  name: 'Sadique Faqeer Government Boys Degree College, Mithi',
  short: 'GBDC Mithi',
  address: 'Opposite Civil Hospital, Islamkot Road, Mithi, District Tharparkar',
  seccap: 'https://seccap.org.pk/',   // TODO: exact address
  phone: '023-2261918',                          // TODO
  email: 'sfgbdcmithi@gmail.com'                   // TODO
};
const LABS = ['Computer Science', 'Zoology', 'Botany', 'Chemistry', 'Physics', 'Library', 'Sports Hall', 'Auditorium', 'Girls Common Room', 'Cricket Ground'];

const NOT_LABS = ['Library', 'Sports Hall', 'Auditorium', 'Girls Common Room', 'Cricket Ground'];

app.locals.NOT_LABS = NOT_LABS;
app.locals.facilityName = l => NOT_LABS.includes(l) ? l : l + ' Lab';
// app.locals.facilityPhoto = lab => {
//   const row = db.prepare(`
//     SELECT photo FROM labs
//     WHERE lab = ?
//     ORDER BY rowid DESC
//     LIMIT 1
//   `).get(lab);

//   return row ? '/uploads/' + row.photo : '';
// };

// app.locals.facilityPhoto = lab => {
//   return '';
// };
const LEVELS = ['College', 'District', 'Regional', 'Provincial', 'National'];
const ACATS = ['Science Project', 'Speech', 'Sports', 'Other'];
const CATS = ['General', 'Admissions', 'Examinations', 'Results', 'Scholarship', 'Holiday'];
const DEPTS = ['Science', 'Arts / Humanities', 'Commerce'];
const PROGRAMS = [
  { id: 'intermediate', group: 'Intermediate Programs (Class XI & XII)', items: [
    { slug: 'pre-medical', name: 'Pre-Medical', years: '2 Years', subjects: ['Biology', 'Chemistry', 'Physics', 'English', 'Urdu', 'Islamiat / Ethics', 'Pakistan Studies'], path: 'MBBS, BDS, Pharm-D, Nursing, BS Life Sciences' },
    { slug: 'pre-engineering', name: 'Pre-Engineering', years: '2 Years', subjects: ['Mathematics', 'Physics', 'Chemistry', 'English', 'Urdu', 'Islamiat / Ethics', 'Pakistan Studies'], path: 'BE / BSc Engineering, Architecture, BS Physics / Maths' },
    { slug: 'computer-science', name: 'Computer Science', years: '2 Years', subjects: ['Computer Science', 'Mathematics', 'Physics', 'English', 'Urdu', 'Islamiat / Ethics', 'Pakistan Studies'], path: 'BS Computer Science, BS Software Engineering, IT' },
    { slug: 'arts', name: 'Arts / Humanities', years: '2 Years', subjects: ['Elective subjects (e.g. Economics, Political Science, Education, Sindhi)', 'English', 'Urdu', 'Islamiat / Ethics', 'Pakistan Studies'], path: 'BA, LLB, B.Ed, CSS / PMS' },
    { slug: 'commerce', name: 'Commerce', years: '2 Years', subjects: ['Principles of Accounting', 'Principles of Commerce', 'Economics', 'Business Mathematics', 'English', 'Urdu', 'Islamiat / Ethics', 'Pakistan Studies'], path: 'BCom, BBA, CA / ACCA, BS Commerce' }
  ]},
  { id: 'bs', group: 'BS Programs (4 Years)', items: [
    { slug: 'bs-chemistry', name: 'BS Chemistry', years: '4 Years', subjects: ['Organic Chemistry', 'Inorganic Chemistry', 'Physical Chemistry', 'Analytical Chemistry', 'Laboratory work'], path: 'MS / MPhil, Industry labs, Teaching, Research' },
    { slug: 'bs-commerce', name: 'BS Commerce', years: '4 Years', subjects: ['Financial Accounting', 'Business Finance', 'Marketing', 'Taxation', 'Business Law'], path: 'MBA, MPhil, Banking, Accounting, Taxation' }
  ]}
];


// ---- Admission pop-up (home page) ----
app.locals.popup = {
  enabled: true,      // false = switch the pop-up off
  seconds: 8,         // how long it stays before vanishing
  title: 'SECCAP Admissions 2026',
  subtitle: 'Latest cutoff update for Govt. Boys Degree College, Mithi',
  intro: 'Official SECCAP update for college admissions.',
  lead: 'Check your category cutoff & apply now.',

cards: [
  {
    badge: 'Pre Medical',
    color: 'blue',
    code: '327',
    score: '220',
    percentage: '73.33%'
  },
  {
    badge: 'Pre Engineering',
    color: 'green',
    code: '327',
    score: '220',
    percentage: '73.33%'
  },
  {
    badge: 'Computer Science / IT',
    color: 'cyan',
    code: '327',
    score: '220',
    percentage: '73.33%'
  },
  {
    badge: 'Humanities / Arts	',
    color: 'cyan',
    code: '327',
    score: '182',
    percentage: '60.67%'
  },
  {
    badge: 'Commerce',
    color: 'cyan',
    code: '327',
    score: '182',
    percentage: '60.67%'
  }
],

  note: 'For full admission details and the official cutoff list, visit the SECCAP portal:',
  buttons: [
    { label: 'SECCAP Home', url: '' },   // '' = uses the SECCAP link from your college settings
    { label: 'Cutoff Page', url: 'https://seccap.dgcs.gos.pk/#/cutoff-2026' }    // paste the cutoff page address here when you have it
  ]
};
app.set('views', path.resolve(__dirname, 'views'));
app.set('view engine', 'ejs');

console.log('Server directory:', __dirname);
console.log('Views directory:', app.get('views'));
console.log('Index template exists:',
  fs.existsSync(path.join(app.get('views'), 'index.ejs'))
);
app.disable('x-powered-by');
// app.get('/favicon.ico', (req, res) => res.status(204).end());
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' }); next(); });
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));

// Files stored in the database (names are random and never reused)
app.get('/media/:name', async (req, res, next) => {
  try {
    await ensureStartup();
    const r = (await db.execute({ sql: 'SELECT type, data FROM media WHERE name = ?', args: [req.params.name] })).rows[0];
    if (!r) return res.status(404).send('Not found');
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.type(r.type).send(Buffer.from(r.data));
  } catch (e) { next(e); }
});

// A missing file (image, icon, bot request...) must NOT create a session cookie.
// Otherwise it can overwrite the login page's cookie and cause "Invalid form token".
app.use((req, res, next) => {
  if (/\.[a-z0-9]{2,5}$/i.test(req.path) || /^\/(img|uploads|css|js|\.well-known)\//i.test(req.path)) {
    return res.status(404).type('text/plain').send('Not found');
  }
  next();
});

// Database start-up (runs once per server instance, only for real pages)
app.use(async (req, res, next) => {
  try {
    await ensureStartup();
    next();
  } catch (error) {
    next(error);
  }
});


app.use('/admin', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// const SessionStore = session.Store;

// class TursoSessionStore extends SessionStore {
//   async get(sid, callback) {
//     try {
//       const result = await db.execute({
//         sql: 'SELECT sess FROM sessions WHERE sid = ? AND expire > ?',
//         args: [sid, Date.now()]
//       });

//       callback(null, result.rows.length ? JSON.parse(result.rows[0].sess) : null);
//     } catch (error) {
//       callback(error);
//     }
//   }

//   async set(sid, sess, callback = () => {}) {
//     try {
//       const expire = sess.cookie?.expires
//         ? new Date(sess.cookie.expires).getTime()
//         : Date.now() + (sess.cookie?.maxAge || 7200000);

//       await db.execute({
//         sql: `INSERT INTO sessions (sid, sess, expire)
//               VALUES (?, ?, ?)
//               ON CONFLICT(sid) DO UPDATE SET
//               sess = excluded.sess,
//               expire = excluded.expire`,
//         args: [sid, JSON.stringify(sess), expire]
//       });

//       callback(null);
//     } catch (error) {
//       callback(error);
//     }
//   }

//   async destroy(sid, callback = () => {}) {
//     try {
//       await db.execute({
//         sql: 'DELETE FROM sessions WHERE sid = ?',
//         args: [sid]
//       });
//       callback(null);
//     } catch (error) {
//       callback(error);
//     }
//   }

//   async touch(sid, sess, callback = () => {}) {
//     try {
//       const expire = sess.cookie?.expires
//         ? new Date(sess.cookie.expires).getTime()
//         : Date.now() + (sess.cookie?.maxAge || 7200000);

//       await db.execute({
//         sql: 'UPDATE sessions SET expire = ? WHERE sid = ?',
//         args: [expire, sid]
//       });

//       callback(null);
//     } catch (error) {
//       callback(error);
//     }
//   }
// }

// app.use(session({
//   store: new TursoSessionStore(),
//   secret: process.env.SESSION_SECRET,
//   resave: false,
//   saveUninitialized: false,
//   cookie: {
//     httpOnly: true,
//     sameSite: 'lax',
//     secure: process.env.NODE_ENV === 'production',
//     maxAge: 2 * 60 * 60 * 1000
//   }
// }));


const cookieSession = require('cookie-session');

if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET is NOT set. Add it in Vercel > Settings > Environment Variables, otherwise admin login will not be reliable.');
}
// Every Vercel instance must sign cookies with the SAME key. If SESSION_SECRET is
// missing, derive a stable one from the database token (never a random one).
const SESSION_SECRET = process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update('gbdc-session:' + (process.env.TURSO_AUTH_TOKEN || __dirname)).digest('hex');

app.use(cookieSession({
  name: 'gbdc_sess',
  keys: [SESSION_SECRET],
  maxAge: 2 * 60 * 60 * 1000,
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production'
}));


app.use(async (req, res, next) => {
  try {
    if (req.session.admin) {
      const result = await db.execute({
        sql: 'SELECT 1 FROM admins WHERE id = ? LIMIT 1',
        args: [req.session.adminId]
      });

      if (result.rows.length === 0) {
        req.session.admin = false;
        delete req.session.adminId;
      }
    }

    next();
  } catch (error) {
    next(error);
  }
});


app.use(async (req, res, next) => {
  try {
    req.session.csrf = req.session.csrf || crypto.randomBytes(16).toString('hex');

    const adminSetupRequired = await noAdmin();

    Object.assign(res.locals, {
      csrf: req.session.csrf,
      admin: !!req.session.admin,
      noAdmin: adminSetupRequired,
      C: COLLEGE,
      CATS,
      DEPTS,
      LABS,
      LEVELS,
      ACATS,
      slug: t => t.toLowerCase().replace(/\s+/g, '-'),
      PROGRAMS,
      path: req.path
    });

    next();
  } catch (error) {
    next(error);
  }
});


// ---- File uploads: kept in memory, then stored in Vercel Blob ----
// (Vercel's filesystem is read-only, so files can NOT be written to disk.)
// NOTE: Vercel limits a request body to about 4.5 MB, so the limit here is 4 MB.
const { put, del: delBlob } = require('@vercel/blob');
const MAX_UPLOAD = 4 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD },
  fileFilter: (req, f, cb) => cb(null, /\.(pdf|jpe?g|png|webp)$/i.test(f.originalname))
});

const galleryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD },
  fileFilter: (req, file, cb) =>
    cb(null, /\.(jpe?g|jfif|png|webp|gif|avif|bmp)$/i.test(file.originalname))
});

// Saves an uploaded file to Vercel Blob and returns its public https URL
async function saveFile(file, folder = 'uploads') {
  const ext = path.extname(file.originalname).toLowerCase();
  const name = crypto.randomBytes(8).toString('hex') + ext;
  try {
    const blob = await put(folder + '/' + name, file.buffer, {
      access: 'public', addRandomSuffix: true, contentType: file.mimetype
    });
    return blob.url;
  } catch (e) {
    // Blob not usable: keep the file in Turso so the upload still succeeds
    console.error('Blob upload failed, saving in database instead:', e.message);
    await db.execute({
      sql: 'INSERT INTO media(name, type, data) VALUES(?,?,?)',
      args: [name, file.mimetype, file.buffer]
    });
    return '/media/' + name;
  }
}

// Turns a stored value into a URL the browser can open:
//   https://...  -> Blob file (new uploads)
//   /something   -> already a site path
//   name.jpg     -> old file kept in public/uploads
app.locals.fileUrl = f => {
  if (!f) return '';
  f = String(f);
  if (/^https?:\/\//i.test(f) || f.startsWith('/')) return f;
  return '/uploads/' + encodeURIComponent(f);
};

// Same idea for gallery pictures (old ones live in public/img/gallery)
app.locals.galleryUrl = f => {
  if (!f) return '';
  f = String(f);
  if (/^https?:\/\//i.test(f) || f.startsWith('/')) return f;
  return '/img/gallery/' + encodeURIComponent(f);
};

const auth = (req, res, next) => req.session.admin ? next() : res.redirect('/admin/login');
const csrf = (req, res, next) => {
  if (req.body && req.body._csrf && req.body._csrf === req.session.csrf) return next();

  console.log('CSRF FAIL', {
    url: req.originalUrl,
    body: req.body && req.body._csrf,
    session: req.session && req.session.csrf,
    type: req.headers['content-type']
  });

  // Login form: show the form again (with a fresh, valid token) instead of a dead end
  if (req.method === 'POST' && req.path.replace(/\/+$/, '').toLowerCase() === '/admin/login') {
    return res.status(403).render('login', {
      title: 'Admin login',
      err: 'Your session expired. Please enter your username and password again.'
    });
  }

  res.status(403).send('Invalid form token. Go back and reload the page.');
};
const guarded = (route, ...h) => app.post(route, auth, upload.single('file'), csrf, ...h);
// Deletes a file from Vercel Blob (old files in public/uploads are simply left alone)
const rm = async f => {
  if (f && String(f).startsWith('/media/')) {
    await db.execute({ sql: 'DELETE FROM media WHERE name = ?', args: [String(f).slice(7)] });
  }
  if (f && /^https?:\/\//i.test(f)) {
    try { await delBlob(f); } catch (e) { console.error('Could not delete blob:', e.message); }
  }
};

// ---------- public pages ----------

app.get('/', async (req, res, next) => {
  try {
    const [noticesResult, winsResult, slidesResult, galleryResult, labResult] = await Promise.all([
      db.execute(
        'SELECT * FROM notifications ORDER BY important DESC, date DESC, id DESC LIMIT 6'
      ),
      db.execute(
        'SELECT * FROM achievements ORDER BY date DESC, id DESC LIMIT 12'
      ),
      db.execute(
        'SELECT * FROM slides ORDER BY pos, id'
      ),
      db.execute(
        'SELECT id, photo, caption FROM gallery ORDER BY id ASC'
      ),
      db.execute(
        'SELECT lab, photo FROM labs ORDER BY id DESC'
      )

    ]);

    res.render('index', {
      title: 'Home',
      notices: noticesResult.rows,
      wins: winsResult.rows,
      slides: slidesResult.rows,
      gallery: galleryResult.rows,
      labPhotos: labResult.rows
    });

  } catch (error) {
    next(error);
  }
});


app.get('/labs', async (req, res, next) => {
  try {
    const result = await db.execute(
      'SELECT * FROM labs ORDER BY id DESC'
    );

    res.render('labs', {
      title: 'Laboratories',
      photos: result.rows
    });
  } catch (error) {
    next(error);
  }
});

app.get('/achievements', async (req, res, next) => {
  try {
    const result = await db.execute(
      'SELECT * FROM achievements ORDER BY date DESC, id DESC'
    );

    res.render('achievements', {
      title: 'Achievements',
      rows: result.rows
    });
  } catch (error) {
    next(error);
  }
});

app.get('/about', (req, res) =>
  res.render('about', { title: 'About' })
);

app.get('/programs', (req, res) =>
  res.render('programs', { title: 'Programs' })
);

app.get('/notifications', async (req, res, next) => {
  try {
    const cat = CATS.includes(req.query.cat) ? req.query.cat : '';
    const q = (req.query.q || '').slice(0, 60);

    const result = await db.execute({
      sql: `SELECT * FROM notifications
            WHERE (? = '' OR category = ?)
            AND (title LIKE ? OR body LIKE ?)
            ORDER BY important DESC, date DESC, id DESC
            LIMIT 200`,
      args: [cat, cat, `%${q}%`, `%${q}%`]
    });

    res.render('notifications', {
      title: 'Notifications',
      rows: result.rows,
      cat,
      q
    });
  } catch (error) {
    next(error);
  }
});

app.get('/notifications/:id', async (req, res, next) => {
  try {
    const result = await db.execute({
      sql: 'SELECT * FROM notifications WHERE id = ?',
      args: [+req.params.id]
    });

    const n = result.rows[0] || null;

    res.status(n ? 200 : 404).render('notice', {
      title: n ? n.title : 'Notice not found',
      n
    });
  } catch (error) {
    next(error);
  }
});

// Board of Honour - Former Principals
app.get('/board-of-honour', async (req, res, next) => {
  try {
    const result = await db.execute(`
      SELECT * FROM principals
      ORDER BY display_order ASC, id ASC
    `);

    res.render('principals', {
      title: 'Board of Honour | Former Principals',
      principals: result.rows
    });
  } catch (error) {
    next(error);
  }
});

// ================= ALUMNI SUCCESS STORIES =================

// Public alumni page
app.get('/alumni', async (req, res, next) => {
  try {
    const result = await db.execute(`
      SELECT * FROM alumni
      ORDER BY display_order ASC, id DESC
    `);

    res.render('alumni', {
      title: 'Alumni Success Stories',
      alumni: result.rows
    });
  } catch (error) {
    next(error);
  }
});


/* ================================
   ALUMNI ADMIN ROUTES
================================ */

// Add or update an alumnus
// Add or update alumni
guarded('/admin/alumni', async (req, res, next) => {
  try {
    const {
      id,
      name,
      degree,
      passing_year,
      designation,
      organization,
      story,
      display_order
    } = { name: '', degree: '', passing_year: '', designation: '', organization: '', story: '', ...req.body };

    const order = Number.isFinite(Number(display_order))
      ? Number(display_order)
      : 0;

    if (id) {
      const result = await db.execute({
        sql: 'SELECT photo FROM alumni WHERE id = ?',
        args: [id]
      });

      const existing = result.rows[0];

      if (!existing) return res.redirect('/admin#alumni');

      const photo = req.file ? await saveFile(req.file) : existing.photo;

      await db.execute({
        sql: `UPDATE alumni
              SET name = ?, degree = ?, passing_year = ?,
                  designation = ?, organization = ?, story = ?,
                  photo = ?, display_order = ?
              WHERE id = ?`,
        args: [
          name, degree, passing_year, designation,
          organization, story, photo, order, id
        ]
      });

    } else {
      await db.execute({
        sql: `INSERT INTO alumni
              (name, degree, passing_year, designation,
               organization, story, photo, display_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          name, degree, passing_year, designation,
          organization, story,
          req.file ? await saveFile(req.file) : null,
          order
        ]
      });
    }

    res.redirect('/admin#alumni');
  } catch (error) {
    next(error);
  }
});


// Delete an alumnus
guarded('/admin/alumni/:id/delete', async (req, res, next) => {
  try {
    await db.execute({
      sql: 'DELETE FROM alumni WHERE id = ?',
      args: [req.params.id]
    });

    res.redirect('/admin#alumni');
  } catch (error) {
    next(error);
  }
});


// Add alumni
guarded('/admin/alumni/add', async (req, res, next) => {
  upload.single('photo')(req, res, async err => {
    if (err) return res.status(400).send(err.message);

    try {
      const {
        name, degree, passing_year,
        designation, organization, story, display_order
      } = req.body;

      if (!name || !story) {
        return res.status(400).send('Name and success story are required.');
      }

      await db.execute({
        sql: `INSERT INTO alumni
              (name, degree, passing_year, designation,
               organization, story, photo, display_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          name,
          degree || '',
          passing_year || '',
          designation || '',
          organization || '',
          story,
          req.file ? await saveFile(req.file) : '',
          Number(display_order) || 0
        ]
      });

      res.redirect('/admin/alumni');
    } catch (error) {
      next(error);
    }
  });
});


// Update alumni
guarded('/admin/alumni/update/:id', async (req, res, next) => {
  upload.single('photo')(req, res, async err => {
    if (err) return res.status(400).send(err.message);

    try {
      const {
        name, degree, passing_year,
        designation, organization, story, display_order
      } = req.body;

      const result = await db.execute({
        sql: 'SELECT * FROM alumni WHERE id = ?',
        args: [req.params.id]
      });

      const existing = result.rows[0];

      if (!existing) {
        return res.status(404).send('Alumnus not found.');
      }

      if (!name || !story) {
        return res.status(400).send('Name and success story are required.');
      }

      const photo = req.file
        ? await saveFile(req.file)
        : existing.photo;

      await db.execute({
        sql: `UPDATE alumni SET
              name = ?, degree = ?, passing_year = ?,
              designation = ?, organization = ?, story = ?,
              photo = ?, display_order = ?
              WHERE id = ?`,
        args: [
          name,
          degree || '',
          passing_year || '',
          designation || '',
          organization || '',
          story,
          photo,
          Number(display_order) || 0,
          req.params.id
        ]
      });

      res.redirect('/admin/alumni');
    } catch (error) {
      next(error);
    }
  });
});


// Delete alumni
guarded('/admin/alumni/delete/:id', async (req, res, next) => {
  try {
    await db.execute({
      sql: 'DELETE FROM alumni WHERE id = ?',
      args: [req.params.id]
    });

    res.redirect('/admin/alumni');
  } catch (error) {
    next(error);
  }
});


app.get('/faculty', async (req, res, next) => {
  try {
    const result = await db.execute(`
      SELECT *
      FROM faculty
      ORDER BY
        CASE
          WHEN LOWER(TRIM(designation)) LIKE '%associate professor%' THEN 2
          WHEN LOWER(TRIM(designation)) LIKE '%assistant professor%' THEN 3
          WHEN LOWER(TRIM(designation)) LIKE '%professor%' THEN 1
          WHEN LOWER(TRIM(designation)) LIKE '%lecturer%' THEN 4
          ELSE 5
        END ASC,
        (date_of_appointment IS NULL) ASC,
        date_of_appointment ASC,
        name COLLATE NOCASE ASC
    `);

    const rows = result.rows;

    const isLib = f => /librarian/i.test(f.designation || '');
    const isDpe = f =>
      /physical\s*education|\bdpe\b/i.test(f.designation || '');

    const teaching = rows.filter(f => !isLib(f) && !isDpe(f));

    const rank = d =>
      /science/i.test(d || '') ? 0 :
      /art|human/i.test(d || '') ? 1 :
      /commerce/i.test(d || '') ? 2 : 3;

    const depts = [...new Set(teaching.map(f => f.department))]
      .sort((a, b) => rank(a) - rank(b));

    const groups = depts.map(d => ({
      d,
      list: teaching.filter(f => f.department === d)
    }));

    res.render('faculty', {
      title: 'Faculty',
      groups,
      librarians: rows.filter(isLib),
      dpe: rows.filter(isDpe)
    });

  } catch (error) {
    next(error);
  }
});




const sends = new Map();
app.get('/contact', (req, res) => res.render('contact', { title: 'Contact', sent: req.query.sent, errors: {}, vals: {}, fail: null }));


app.post('/contact', csrf, async (req, res, next) => {
  try {
    if (req.body.website) return res.redirect('/contact?sent=1');

    const { e, v } = validContact(req.body);

    const bad = (status, fail) =>
      res.status(status).render('contact', {
        title: 'Contact',
        sent: null,
        errors: e,
        vals: v,
        fail
      });

    if (Object.keys(e).length) return bad(422, null);

    const now = Date.now();
    const log = (sends.get(req.ip) || [])
      .filter(t => now - t < 3600e3);

    if (log.length >= 5) {
      return bad(
        429,
        'Too many messages from your connection. Please try again later.'
      );
    }

    log.push(now);
    sends.set(req.ip, log);

    const info = await db.execute({
      sql: `INSERT INTO messages
            (name, email, phone, subject, body)
            VALUES (?, ?, ?, ?, ?)`,
      args: [v.name, v.email, v.phone, v.subject, v.message]
    });

    const messageId = info.lastInsertRowid;

    if (!transporter) {
      console.warn('Message saved but NOT emailed: email is not configured.');
      return res.redirect('/contact?sent=1');
    }

    try {
      await transporter.sendMail({
        from: `"${COLLEGE.short} Website" <${process.env.SMTP_USER}>`,
        to: MAIL_TO(),
        replyTo: v.email,
        subject: '[Website] ' + v.subject.replace(/[\r\n]+/g, ' '),
        text: `From: ${v.name} <${v.email}>\nPhone: ${v.phone || '-'}\n\n${v.message}`
      });

      await db.execute({
        sql: 'UPDATE messages SET emailed = 1 WHERE id = ?',
        args: [messageId]
      });

      return res.redirect('/contact?sent=1');

    } catch (err) {
      console.error('Email failed:', err.message);

      return bad(
        502,
        'Your message could not be emailed to the college. Please try again later or contact the college directly.'
      );
    }

  } catch (error) {
    next(error);
  }
});


// ---------- admin ----------
const tries = new Map();




app.get('/admin/login', async (req, res, next) => {
  try {
    if (await noAdmin()) {
      return res.redirect('/admin/register');
    }

    res.render('login', {
      title: 'Admin login',
      err: null
    });
  } catch (error) {
    next(error);
  }
});



app.post('/admin/login', csrf, async (req, res, next) => {
  try {
    if (await noAdmin()) {
      return res.redirect('/admin/register');
    }

    const n = tries.get(req.ip) || { c: 0, t: Date.now() };

    if (Date.now() - n.t > 15 * 60e3) {
      n.c = 0;
      n.t = Date.now();
    }

    if (n.c >= 5) {
      return res.status(429).render('login', {
        title: 'Admin login',
        err: 'Too many attempts. Try again in 15 minutes.'
      });
    }

    const result = await db.execute({
      sql: 'SELECT * FROM admins WHERE username = ? LIMIT 1',
      args: [req.body.username || '']
    });

    const a = result.rows[0];

    if (a && bcrypt.compareSync(req.body.password || '', a.hash)) {
      tries.delete(req.ip);

  tries.delete(req.ip);
req.session.admin = true;
req.session.adminId = a.id;
req.session.csrf = crypto.randomBytes(16).toString('hex');
return res.redirect('/admin');
    }

    n.c++;
    tries.set(req.ip, n);

    res.status(401).render('login', {
      title: 'Admin login',
      err: 'Wrong username or password.'
    });

  } catch (error) {
    next(error);
  }
});



app.get('/admin/register', async (req, res, next) => {
  try {
    const first = await noAdmin();

    if (!first && !req.session.admin) {
      return res.redirect('/admin/login');
    }

    res.render('register', {
      title: 'Create admin account',
      errors: {},
      vals: {},
      first
    });

  } catch (error) {
    next(error);
  }
});


app.post('/admin/register', csrf, async (req, res, next) => {
  try {
    const first = await noAdmin();

    if (!first && !req.session.admin) {
      return res.redirect('/admin/login');
    }

    const username = (req.body.username || '').trim();
    const pw = req.body.password || '';
    const e = {};

    if (!/^[a-zA-Z0-9_.]{4,30}$/.test(username)) {
      e.username = '4–30 characters: letters, numbers, dot or underscore.';
    } else {
      const existing = await db.execute({
        sql: 'SELECT 1 FROM admins WHERE username = ? LIMIT 1',
        args: [username]
      });

      if (existing.rows.length > 0) {
        e.username = 'That username is already taken.';
      }
    }

    const pe = strongPw(pw, username);
    if (pe) e.password = pe;

    if (pw !== req.body.confirm) {
      e.confirm = 'Passwords do not match.';
    }

    if (Object.keys(e).length) {
      return res.status(422).render('register', {
        title: 'Create admin account',
        errors: e,
        vals: { username },
        first
      });
    }

    const result = await db.execute({
      sql: 'INSERT INTO admins(username, hash) VALUES(?, ?)',
      args: [username, bcrypt.hashSync(pw, 12)]
    });

const id = Number(result.lastInsertRowid);
    if (first) {
    req.session.admin = true;
    req.session.adminId = id;
    req.session.csrf = crypto.randomBytes(16).toString('hex');
    return res.redirect('/admin');
  }

    res.redirect('/admin?pw=added#pw');

  } catch (error) {
    next(error);
  }
});

// app.post('/admin/logout', csrf, (req, res) => req.session.destroy(() => res.redirect('/admin/login')));



app.post('/admin/logout', csrf, (req, res) => {
  req.session = null;
  res.redirect('/admin/login');
});


app.get('/admin', auth, async (req, res, next) => {
  try {
    const [
      notices,
      faculty,
      wins,
      slides,
      labs,
      msgs,
      alumni,
      honours,
      principals,
      gallery
    ] = await Promise.all([
      db.execute('SELECT * FROM notifications ORDER BY date DESC, id DESC'),
      db.execute('SELECT * FROM faculty ORDER BY department, name'),
      db.execute('SELECT * FROM achievements ORDER BY date DESC, id DESC'),
      db.execute('SELECT * FROM slides ORDER BY pos, id'),
      db.execute('SELECT * FROM labs ORDER BY id DESC'),
      db.execute('SELECT * FROM messages ORDER BY id DESC LIMIT 50'),
      db.execute('SELECT * FROM alumni ORDER BY display_order ASC, id DESC'),
      db.execute('SELECT * FROM honours ORDER BY date DESC, id DESC'),
      db.execute('SELECT * FROM principals ORDER BY display_order ASC, id ASC'),
      db.execute('SELECT id, photo, caption, created_at FROM gallery ORDER BY id DESC')
    ]);

    res.render('admin', {
      title: 'Admin',
      notices: notices.rows,
      faculty: faculty.rows,
      wins: wins.rows,
      slides: slides.rows,
      labs: labs.rows,
      pwmsg: req.query.pw,
      mailOn: MAIL_ON,
      msgs: msgs.rows,
      alumni: alumni.rows,
      honours: honours.rows,
      principals: principals.rows,
      gallery: gallery.rows
    });

  } catch (error) {
    next(error);
  }
});


guarded('/admin/notifications', async (req, res, next) => {
  try {
    if (
      !(req.body.title || '').trim() ||
      !CATS.includes(req.body.category)
    ) {
      return res.redirect('/admin#notices');
    }

    const { title, category, body, date, important } = req.body;

    await db.execute({
      sql: `INSERT INTO notifications
        (title, category, body, file, important, date)
        VALUES (?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), date('now')))`,
      args: [
        title,
        CATS.includes(category) ? category : 'General',
        body || '',
        req.file ? await saveFile(req.file) : null,
        important ? 1 : 0,
        date || ''
      ]
    });

    res.redirect('/admin#notices');

  } catch (error) {
    next(error);
  }
});



guarded('/admin/principals', async (req, res, next) => {
  try {
    const {
      id,
      name,
      qualification,
      start_year,
      end_year,
      display_order
    } = req.body;

    const order = Number.isFinite(Number(display_order))
      ? Number(display_order)
      : 0;

    if (!name || !name.trim()) {
      return res.redirect('/admin#principals');
    }

    if (id) {
      const result = await db.execute({
        sql: 'SELECT photo FROM principals WHERE id = ?',
        args: [id]
      });

      const existing = result.rows[0];

      if (!existing) {
        return res.redirect('/admin#principals');
      }

      const photo = req.file
        ? await saveFile(req.file)
        : existing.photo;

      await db.execute({
        sql: `UPDATE principals
          SET name = ?,
              qualification = ?,
              start_year = ?,
              end_year = ?,
              photo = ?,
              display_order = ?
          WHERE id = ?`,
        args: [
          name.trim(),
          qualification || '',
          start_year || '',
          end_year || '',
          photo,
          order,
          id
        ]
      });

    } else {
      await db.execute({
        sql: `INSERT INTO principals
          (name, qualification, start_year, end_year, photo, display_order)
          VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          name.trim(),
          qualification || '',
          start_year || '',
          end_year || '',
          req.file ? await saveFile(req.file) : null,
          order
        ]
      });
    }

    res.redirect('/admin#principals');

  } catch (error) {
    next(error);
  }
});


guarded('/admin/principals/:id/delete', async (req, res, next) => {
  try {
    await db.execute({
      sql: 'DELETE FROM principals WHERE id = ?',
      args: [req.params.id]
    });

    res.redirect('/admin#principals');

  } catch (error) {
    next(error);
  }
});


guarded('/admin/faculty', async (req, res, next) => {
  try {
    const { id, name, designation, subject, department } = req.body;

    const safeDepartment = DEPTS.includes(department)
      ? department
      : 'Science';

    if (id) {
      const result = await db.execute({
        sql: 'SELECT photo FROM faculty WHERE id = ?',
        args: [id]
      });

      const existing = result.rows[0];

      if (!existing) {
        return res.redirect('/admin#faculty');
      }

      const photo = req.file
        ? await saveFile(req.file)
        : existing.photo;

      await db.execute({
        sql: `UPDATE faculty
          SET name = ?,
              designation = ?,
              subject = ?,
              department = ?,
              photo = ?
          WHERE id = ?`,
        args: [
          name,
          designation,
          subject,
          safeDepartment,
          photo,
          id
        ]
      });

    } else {
      await db.execute({
        sql: `INSERT INTO faculty
          (name, designation, subject, department, photo)
          VALUES (?, ?, ?, ?, ?)`,
        args: [
          name,
          designation,
          subject,
          safeDepartment,
          req.file ? await saveFile(req.file) : null
        ]
      });
    }

    res.redirect('/admin#faculty');

  } catch (error) {
    next(error);
  }
});

guarded('/admin/achievements', async (req, res, next) => {
  try {
    const { title, detail, category, level } = req.body;

    await db.execute({
      sql: `INSERT INTO achievements
        (title, detail, photo, category, level)
        VALUES (?, ?, ?, ?, ?)`,
      args: [
        title,
        detail || '',
        req.file ? await saveFile(req.file) : null,
        ACATS.includes(category) ? category : 'Other',
        LEVELS.includes(level) ? level : 'District'
      ]
    });

    res.redirect('/admin#wins');

  } catch (error) {
    next(error);
  }
});



guarded('/admin/honours', async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).send('Please choose a photo before submitting.');
    }

    const { type, date, title, by, text } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).send('Title is required.');
    }

    await db.execute({
      sql: `INSERT INTO honours
        (type, date, title, "by", text, photo)
        VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        type === 'visit' ? 'visit' : 'honour',
        date || '',
        title.trim(),
        (by || '').trim(),
        (text || '').trim(),
        await saveFile(req.file)
      ]
    });

    res.redirect('/admin#honours');

  } catch (error) {
    next(error);
  }
});


guarded('/admin/honours/:id/delete', async (req, res, next) => {
  try {
    await db.execute({
      sql: 'DELETE FROM honours WHERE id = ?',
      args: [Number(req.params.id)]
    });

    res.redirect('/admin#honours');

  } catch (error) {
    next(error);
  }
});


guarded('/admin/labs', async (req, res, next) => {
  try {
    if (req.file && LABS.includes(req.body.lab)) {
      await db.execute({
        sql: `INSERT INTO labs (lab, caption, photo)
              VALUES (?, ?, ?)`,
        args: [
          req.body.lab,
          req.body.caption || '',
          await saveFile(req.file)
        ]
      });
    }

    res.redirect('/admin#labs');

  } catch (error) {
    next(error);
  }
});


guarded('/admin/slides', async (req, res, next) => {
  try {
    if (req.file) {
      await db.execute({
        sql: `INSERT INTO slides (title, caption, img, pos)
              VALUES (?, ?, ?, ?)`,
        args: [
          req.body.title || '',
          req.body.caption || '',
          await saveFile(req.file),
          Number(req.body.pos) || 9
        ]
      });
    }

    res.redirect('/admin#slides');

  } catch (error) {
    next(error);
  }
});



app.post('/admin/password', auth, csrf, async (req, res, next) => {
  try {
    const result = await db.execute({
      sql: 'SELECT * FROM admins WHERE id = ?',
      args: [req.session.adminId]
    });

    const a = result.rows[0];
    const { current, next: newPassword, confirm } = req.body;

    if (
      !a ||
      !bcrypt.compareSync(current || '', a.hash) ||
      strongPw(newPassword, a.username) ||
      newPassword !== confirm
    ) {
      return res.redirect('/admin?pw=failed#pw');
    }

    await db.execute({
      sql: 'UPDATE admins SET hash = ? WHERE id = ?',
      args: [bcrypt.hashSync(newPassword, 12), a.id]
    });

    res.redirect('/admin?pw=ok#pw');

  } catch (error) {
    next(error);
  }
});



for (const [t, anchor] of [
  ['notifications', 'notices'],
  ['faculty', 'faculty'],
  ['achievements', 'wins'],
  ['messages', 'msgs'],
  ['labs', 'labs'],
  ['slides', 'slides']
]) {
  guarded(`/admin/${t}/:id/delete`, async (req, res, next) => {
    try {
      const result = await db.execute({
        sql: `SELECT * FROM ${t} WHERE id = ?`,
        args: [req.params.id]
      });

      const r = result.rows[0];

      if (r) {
        await rm(r.file || r.photo || r.img);

        await db.execute({
          sql: `DELETE FROM ${t} WHERE id = ?`,
          args: [r.id]
        });
      }

      res.redirect('/admin#' + anchor);

    } catch (error) {
      next(error);
    }
  });
}

// ---------- edit: notices, achievements, honours, labs, slides, gallery ----------
// field: [column, label, type or list of options]
const EDIT = {
  notifications: ['notices', 'file', [['title','Title'], ['category','Category',CATS], ['body','Details','textarea'], ['date','Date','date'], ['important','Important',['0','1']]]],
  achievements: ['wins', 'photo', [['title','Title'], ['detail','Details','textarea'], ['category','Category',ACATS], ['level','Level',LEVELS]]],
  honours: ['honours', 'photo', [['title','Title'], ['type','Type',['honour','visit']], ['date','Date','date'], ['by','By'], ['text','Details','textarea']]],
  labs: ['labs', 'photo', [['lab','Facility',LABS], ['caption','Caption']]],
  slides: ['slides', 'img', [['title','Title'], ['caption','Caption'], ['pos','Position','number']]],
  gallery: ['gallery', 'photo', [['caption','Caption']]]
};
const findRow = async (t, id) => (await db.execute({ sql: `SELECT * FROM ${t} WHERE id = ?`, args: [Number(id)] })).rows[0];

app.get('/admin/:t/:id/edit', auth, async (req, res, next) => {
  try {
    const { t, id } = req.params;
    if (!Object.hasOwn(EDIT, t)) return next();
    const row = await findRow(t, id);
    if (!row) return res.redirect('/admin#' + EDIT[t][0]);
    res.render('edit', { title: 'Edit', t, row, anchor: EDIT[t][0], fields: EDIT[t][2] });
  } catch (e) { next(e); }
});

app.post('/admin/:t/:id/edit', auth, galleryUpload.single('file'), csrf, async (req, res, next) => {
  try {
    const { t, id } = req.params;
    if (!Object.hasOwn(EDIT, t)) return next();
    const [anchor, fileCol, fields] = EDIT[t];
    const row = await findRow(t, id);
    if (!row) return res.redirect('/admin#' + anchor);
    const cols = fields.map(f => f[0]);
    const args = cols.map(c => String(req.body[c] ?? row[c] ?? '').trim());
    if (req.file) { cols.push(fileCol); args.push(await saveFile(req.file)); }
    await db.execute({
      sql: `UPDATE ${t} SET ${cols.map(c => `"${c}" = ?`).join(', ')} WHERE id = ?`,
      args: [...args, row.id]
    });
    if (req.file) await rm(row[fileCol]);
    res.redirect('/admin#' + anchor);
  } catch (e) { next(e); }
});

// MDCAT results: replace with your real figures
app.locals.mdcat = [
  { year: 2021, appeared: 40, selected: 22 },   // TODO
  { year: 2022, appeared: 45, selected: 27 },   // TODO
  { year: 2023, appeared: 50, selected: 33 },   // TODO
  { year: 2024, appeared: 52, selected: 36 },   // TODO
  { year: 2025, appeared: 55, selected: 30 }    // TODO
];

require('./reset')(app, { db, transporter, mailTo: MAIL_TO, csrf, strongPw });
app.get('/mdcat', (req, res) => res.render('mdcat', { title: 'MDCAT Results', active: 'mdcat' }));
app.get('/tour',    (req, res) => res.render('tour',    { title: 'Virtual Tour', active: 'tour' }));
app.get('/history', (req, res) => res.render('history', { title: 'Our History',  active: 'history' }));

app.locals.formatDate = d => {
  const dt = new Date(d);
  return isNaN(dt) ? '' : dt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
app.locals.typeLabel = t => (t === 'visit' ? 'Distinguished Visit' : 'Honour');
// Turn this on when the Distinguished Visits section is ready
// const SHOW_VISITS = false;

// ---- Honours: edit the entries below ----
// photo: '/img/...' = dummy picture for now. Later use '/uploads/your-photo.jpg'
app.locals.honours = [
  { type: 'honour', date: '2025-08-07',
    title: 'Guard of Honour From Justice Salahuddin Panhwar',
    by: 'Honourable Justice Salahuddin Panhwar',
    text: 'On  August 7, 2025: The Honourable Justice of the Supreme Court of Pakistan, Justice Salahuddin Panhwar, visited Sadique Faqeer Government Boys Degree College, Mithi. After Visiting Various classes and departments, the Honurable Justice appreciated the efforts of the college administration and teaching faculty. He directed the SSP Tharparkar to present the Guard of Honour to the teachers, and he himself stood alongside the students in the assembly row. This was a memorable event in the history of the college',
    photo: 'guard-of-honour.png' },                       // later: 'guard-of-honour.jpg'

  { type: 'honour', date: '2024-11-05',
    title: 'Best Principal Award ',
    by: 'Secretary, College Education Department, Government of Sindh',
    text: 'Prof. Bhawani Shankar Soni was honoured with the Best Principal Award in recognition of his dedication and hard-work.',
    photo: 'best-principal.jpeg' },  

    { type: 'honour', date: '2024-09-20',
    title: 'Best Regional Teacher Award',
    by: 'Syed Sardar Ali Shah, Education Minister, Government of Sindh',
    text: 'Prof. Bhawani Shankar Soni was honoured with the Best Regional Teacher award in recognition of his dedication and hard-work.',
    photo: 'best-regional-teacher.jpeg' },                     // later: 'best-teacher.jpg'

    { type: 'honour', date: '2024-09-20',
    title: 'Best Teacher Award',
    by: 'Secretary, College Education Department, Government of Sindh',
    text: 'Prof. Velji Sodho was honoured with the Best Teacher Award in recognition of his dedication and hard-work.',
    photo: 'best-teacher.jpeg' },  

  { type: 'visit', date: '2024-09-20',
    title: 'Visit of Commissioner [Full Name]',
    by: 'Commissioner [Full Name]',
    text: 'Commissioner [Full Name] visited the college, toured the laboratories and classrooms, and met students and faculty.',
    photo: null }
];

async function initializeHonours() {


  const honoursCount = await db.execute(
    'SELECT COUNT(*) AS total FROM honours'
  );

  if (Number(honoursCount.rows[0].total) === 0) {
    for (const h of app.locals.honours) {
      await db.execute({
        sql: `INSERT INTO honours
          (type, date, title, "by", text, photo)
          VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          h.type || 'honour',
          h.date || '',
          h.title,
          h.by || '',
          h.text || '',
          h.photo ? '/img/' + h.photo : ''
        ]
      });
    }
  }
}

  // console.log('Turso startup data checked successfully.');
// Finds each honour's own picture and warns in the terminal if one is missing
const nodeFs = require('fs');
const nodePath = require('path');
function resolveHonourPhotos(list) {
  const folders = [
    { url: '/img/',     dir: nodePath.join(__dirname, 'public', 'img') },
    { url: '/uploads/', dir: nodePath.join(__dirname, 'public', 'uploads') },
    { url: '/uploads/', dir: nodePath.join(__dirname, 'uploads') }
  ];
  list.forEach(h => {
    h.img = null;
    if (!h.photo) return;
    const base = h.photo.replace(/\.(jpe?g|png|webp)$/i, '');
    const names = [h.photo, base + '.jpg', base + '.jpeg', base + '.png', base + '.webp'];
    for (const f of folders)
      for (const n of names)
        if (nodeFs.existsSync(nodePath.join(f.dir, n))) { h.img = f.url + n; return; }
    console.warn('⚠ Honour picture NOT FOUND: "' + h.photo + '"  (looked in public/img, public/uploads, uploads)');
  });
}
resolveHonourPhotos(app.locals.honours);
// Turn this to true when the Distinguished Visits section is ready
const SHOW_VISITS = false;

// ---- helpers used by the honours pages (no need to edit) ----
const newestFirst = list => [...list].sort((a, b) => new Date(b.date) - new Date(a.date));

app.locals.formatDate = d => {
  const dt = new Date(d);
  return isNaN(dt) ? '' : dt.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
app.locals.typeLabel = t => (t === 'visit' ? 'Distinguished Visit' : 'Honour');

app.locals.groupHonours = (list = []) => [
  { title: 'Honours & Recognition', list: newestFirst(list).filter(h => h.type === 'honour') },
  { title: 'Distinguished Visits',  list: newestFirst(list).filter(h => h.type === 'visit') }
].filter(g => g.list.length && (SHOW_VISITS || g.title !== 'Distinguished Visits'));

app.locals.latestHonours = (list = [], n = 3) =>
  newestFirst(list).filter(h => SHOW_VISITS || h.type === 'honour').slice(0, n);



app.get('/honours', async (req, res, next) => {
  try {
    const result = await db.execute(`
      SELECT id, type, date, title, "by", text, photo
      FROM honours
      ORDER BY date DESC, id DESC
    `);

    const honours = result.rows.map(h => ({
      ...h,
      img: h.photo || ''
    }));

    res.render('honours', {
      title: 'Honours & Recognition',
      active: 'honours',
      honours
    });

  } catch (error) {
    next(error);
  }
});


app.post('/admin/gallery', auth, galleryUpload.single('file'), csrf, async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).send('Please choose a valid gallery photo (JPG, PNG, WebP or GIF, max 4 MB).');
    }

    const caption = String(req.body.caption || '').trim();

    if (!caption) {
      return res.status(400).send('Please enter a photo caption.');
    }

    const url = await saveFile(req.file, 'gallery');

    await db.execute({
      sql: `INSERT INTO gallery (photo, caption)
            VALUES (?, ?)`,
      args: [url, caption]
    });

    return res.redirect('/admin#gallery');

  } catch (error) {
    next(error);
  }
});

// Delete by id (works for both old filenames and new Blob URLs)
app.post('/admin/gallery/:id/delete', auth, csrf, async (req, res, next) => {
  try {
    const result = await db.execute({
      sql: 'SELECT id, photo FROM gallery WHERE id = ?',
      args: [Number(req.params.id)]
    });

    const photo = result.rows[0];

    if (photo) {
      await rm(photo.photo);
      await db.execute({
        sql: 'DELETE FROM gallery WHERE id = ?',
        args: [photo.id]
      });
    }

    return res.redirect('/admin#gallery');

  } catch (error) {
    next(error);
  }
});

const galleryDir = path.join(__dirname, 'public', 'img', 'gallery');
const galFs = fs;

const GALLERY_CAPTIONS = [
  { photo: 'gallery-1.jpeg', caption: 'College main building' },
  { photo: 'gallery-2.jpeg', caption: 'Science laboratory' },
  { photo: 'gallery-3.jpeg', caption: 'Annual sports day' },
  { photo: 'gallery-4.jpeg', caption: 'Independence Day celebration' },
  { photo: 'gallery-5.jpeg', caption: 'Students in the library' },
  { photo: 'gallery-6.jpeg', caption: 'Prize distribution ceremony' },
  { photo: 'galley_7.jpg', caption: 'Prize  ceremony' },
  { photo: 'gallery_8.jpg', caption: ' distribution ceremony' }
  // { photo: 'gallery-9.jpeg', caption: 'Prize distribution ceremony' }

];

const galleryCaptionMap = new Map(
  GALLERY_CAPTIONS.map(item => [item.photo, item.caption])
);

const galleryImageOK = /\.(jpe?g|jfif|png|webp|gif|avif|bmp)$/i;

async function insertGalleryPhoto(photo, caption) {
  await db.execute({
    sql: `INSERT INTO gallery (photo, caption)
          SELECT ?, ?
          WHERE NOT EXISTS (
            SELECT 1 FROM gallery WHERE photo = ?
          )`,
    args: [photo, caption, photo]
  });
}

// Old pictures that were committed to public/img/gallery are added to the database once.
// Safe on Vercel: it only READS the folder, and never adds a picture twice.
async function importExistingGallery() {
  // 1) Clean up duplicate rows created by an earlier version of this import:
  //    remove "/img/gallery/<name>" rows when the plain "<name>" row already exists.
  await db.execute(`
    DELETE FROM gallery
    WHERE photo LIKE '/img/gallery/%'
      AND EXISTS (
        SELECT 1 FROM gallery g2
        WHERE g2.photo = substr(gallery.photo, 14)
      )
  `);

  // 2) Add pictures from public/img/gallery that are not in the database yet
  let files = [];
  try {
    files = fs.readdirSync(galleryDir).filter(file => galleryImageOK.test(file)).sort();
  } catch (e) {
    return; // folder not available: nothing to import
  }

  for (const file of files) {
    await db.execute({
      sql: `INSERT INTO gallery (photo, caption)
            SELECT ?, ?
            WHERE NOT EXISTS (
              SELECT 1 FROM gallery WHERE photo = ? OR photo = ?
            )`,
      args: [file, galleryCaptionMap.get(file) || '', file, '/img/gallery/' + file]
    });
  }
}

const galPath = require('path');
// (gallery rows are now loaded in the '/' route)

// ---- Leaders (home page) ----
// photo: file name in public/img/leaders/  (null = dummy picture)
// email / phone are optional: leave '' and the button is hidden
const LEADER_PLACEHOLDER = "This is a placeholder message. The leader's own message will be added here later, once it has been approved. It appears in full when a visitor clicks Read Full Message, and as a short preview on the card.";

app.locals.leaders = [
  { name: 'Mr. Syed Sardar Ali Shah', role: 'Minister of Education', org: 'Government of Sindh',
    photo: 'sardar_ali_shah.jpeg', email: '', phone: '', message: 'Education is the foundation of a progressive and prosperous society. We are committed to promoting quality education, innovation, and equal opportunities for every student across Sindh. I appreciate the efforts of our educational institutions in nurturing knowledge, character, and leadership among the youth.' },
  { name: 'Mr. Nadeem Rehman Memon', role: 'Secretary', org: 'College Education Department, Government of Sindh',
    photo: 'secy.jpg', email: '', phone: '', message: 'The College Education Department is dedicated to expanding access to quality higher education and fostering an environment of discipline, research, and innovation. I encourage all students and teachers to pursue excellence with commitment and integrity, helping build a brighter future for Sindh.' },
  { name: 'Prof. Zahid Hussain Rajper', role: 'Director General (Colleges)', org: 'Government of Sindh',
    photo: 'dg_ced.jpeg', email: '', phone: '', message: 'Education empowers individuals to shape their future and contribute to national development. We aim to strengthen academic standards, encourage modern teaching practices, and provide students with opportunities to develop the knowledge and skills needed to succeed in a changing world.' },
  { name: 'Prof. Hafeezullah Talpur', role: 'Regional Director', org: 'Mirpurkhas',
    photo: 'rd_mps.jpg', email: '', phone: '', message: 'Our mission is to ensure quality education, academic excellence, and effective institutional development. I encourage the faculty and students of Sadique Faqeer Government Boys Degree College, Mithi, to continue striving for excellence and contributing positively to the educational progress of our region.' }
  // { name: 'Prof. Bhawani Shankar Soni', role: 'Principal', org: 'Govt. Boys Degree College, Mithi',
  //   photo: null, email: '', phone: '', message: LEADER_PLACEHOLDER }
];

// ---- Error handler (shows a readable message and logs the real error in Vercel Logs) ----
app.use((err, req, res, next) => {
  console.error('Request error:', req.method, req.originalUrl, err);

  if (res.headersSent) return next(err);

  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).send('File is too large. Maximum size is 4 MB. Please choose a smaller file.');
  }
  if (err && err.name === 'MulterError') {
    return res.status(400).send('Upload error: ' + err.message);
  }
  const detail = req.session && req.session.admin ? ' Error: ' + err.message : '';
  res.status(500).type('text/plain').send('Something went wrong. Please go back and try again.' + detail);
});

const PORT = process.env.PORT || 3000;

// Locally: start a normal server. On Vercel the exported app is used instead.
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    ensureStartup().catch(() => {});
  });
}

module.exports = app;