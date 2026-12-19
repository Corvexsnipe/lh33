import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import nodemailer from 'nodemailer';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import archiver from 'archiver';
import crypto from 'crypto';
import fs from 'fs';
import { z } from 'zod';
import { config } from './config';
import { one, pool, query, transaction } from './db';
import { audit, authenticate, AuthRequest, createSession, requireAdminRole, securityLog, sha256, signToken, uuid } from './auth';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: config.frontendUrl, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));

const pinLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 80, standardHeaders: true, legacyHeaders: false });

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxImageMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (imageTypes.has(file.mimetype)) cb(null, true);
    else cb(Object.assign(new Error('Only image uploads are allowed'), { status: 415 }));
  }
});

const asyncHandler = (fn: any) => (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
const page = (req: Request) => Math.max(1, Number(req.query.page || 1));
const pageSize = (req: Request, max = 100) => Math.min(max, Math.max(1, Number(req.query.pageSize || 25)));
const like = (value: any) => `%${String(value || '').replace(/[%_]/g, '')}%`;
const escapeHtml = (value: any) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char] || char));

async function createImageThumbnail(data: Buffer) {
  try {
    return await sharp(data).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch {
    return null;
  }
}

function settingValue(row: any) {
  if (!row) return null;
  if (typeof row.setting_value === 'string') {
    try { return JSON.parse(row.setting_value); } catch { return row.setting_value; }
  }
  return row.setting_value;
}

async function pinProtectionEnabled() {
  const row = await one('SELECT setting_value FROM website_settings WHERE setting_key=?', ['qr_pin_protection']);
  return settingValue(row)?.enabled !== false;
}

async function getProfileBundle(profileId: string, includePrivate = false) {
  const profile = await one(
    `SELECT p.*, q.card_id, q.status AS qr_status, u.email, u.status AS account_status
     FROM couple_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN qr_cards q ON q.id=p.qr_card_id WHERE p.id=?`,
    [profileId]
  );
  if (!profile) return null;
  const visibility = includePrivate ? ['PRIVATE', 'PUBLIC', 'QR'] : ['PUBLIC', 'QR'];
  const photos = await query(
    `SELECT pp.id, pp.title, pp.album_id, pp.sort_order, m.id AS media_id, m.mime_type, m.file_size, m.visibility, m.featured, m.created_at
     FROM profile_photos pp JOIN media_files m ON m.id=pp.media_file_id
     WHERE pp.profile_id=? AND m.deleted_at IS NULL AND m.visibility IN (?) ORDER BY pp.sort_order, m.created_at DESC`,
    [profileId, visibility]
  );
  const videos = await query(
    `SELECT vg.id, vg.title, vg.album_id, vg.sort_order, m.id AS media_id, m.mime_type, m.file_size, m.visibility, m.featured, m.created_at
     FROM video_gallery vg JOIN media_files m ON m.id=vg.media_file_id
     WHERE vg.profile_id=? AND m.deleted_at IS NULL AND m.visibility IN (?) ORDER BY vg.sort_order, m.created_at DESC`,
    [profileId, visibility]
  );
  const memories = await query(
    `SELECT memories.id,memories.title,memories.memory_date,memories.description,memories.media_file_id,memories.visibility,memories.created_at,media.mime_type AS media_mime_type
     FROM memories LEFT JOIN media_files media ON media.id=memories.media_file_id AND media.deleted_at IS NULL
     WHERE memories.profile_id=? AND memories.visibility IN (?) ORDER BY memories.memory_date IS NULL, memories.memory_date DESC, memories.created_at DESC`,
    [profileId, visibility]
  );
  const photoAlbums = await query('SELECT id,name,description,created_at FROM photo_albums WHERE profile_id=? ORDER BY created_at', [profileId]);
  const videoAlbums = await query('SELECT id,name,description,created_at FROM video_albums WHERE profile_id=? ORDER BY created_at', [profileId]);
  const settings = await one('SELECT * FROM user_settings WHERE user_id=?', [(profile as any).user_id]);
  delete (profile as any).password_hash;
  return { profile, photos, videos, memories, photoAlbums, videoAlbums, settings };
}

async function findQr(identifier: string | string[] | undefined) {
  const value = String(identifier || '');
  return one('SELECT * FROM qr_cards WHERE token=? OR card_id=?', [value, value]);
}

async function verifyPin(userId: string, pin: string) {
  const user = await one('SELECT pin_hash FROM users WHERE id=?', [userId]);
  return Boolean(user?.pin_hash && pin && await bcrypt.compare(pin, user.pin_hash));
}

function mediaToken(mediaId: string, actor: any) {
  return jwt.sign({ mediaId, actorId: actor.id, actorType: actor.type }, config.jwtSecret, { expiresIn: '10m' });
}

function validateMediaToken(token: string, mediaId: string) {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;
    return decoded.mediaId === mediaId;
  } catch { return false; }
}

function profileMediaToken(profileId: string) {
  return jwt.sign({ profileAccess: profileId }, config.jwtSecret, { expiresIn: '30m' });
}

function validateProfileMediaToken(token: string, media: any) {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as any;
    return decoded.profileAccess && decoded.profileAccess === media.profile_id;
  } catch { return false; }
}

app.get('/api/health', asyncHandler(async (_req: Request, res: Response) => {
  await query('SELECT 1');
  res.json({ ok: true, service: 'LUMA HEARTS API' });
}));

app.get('/api/public/site', asyncHandler(async (_req: Request, res: Response) => {
  const [settings, faqs, products, pages, testimonials] = await Promise.all([
    query('SELECT setting_key, setting_value FROM website_settings'),
    query('SELECT id,question,answer,sort_order FROM faqs WHERE published=1 ORDER BY sort_order,id'),
    query('SELECT id,name,description,price,currency,image_media_id FROM products WHERE active=1 ORDER BY sort_order,id'),
    query('SELECT slug,title,content FROM content_pages WHERE published=1'),
    query('SELECT id,customer_name,quote,rating FROM testimonials WHERE published=1 ORDER BY sort_order,id')
  ]);
  res.json({
    settings: Object.fromEntries(settings.map((row: any) => [row.setting_key, settingValue(row)])),
    faqs,
    products,
    pages,
    testimonials
  });
}));

app.post('/api/public/orders', asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ customer_name: z.string().min(2).max(180), email: z.string().email(), phone: z.string().max(60).optional(), quantity: z.coerce.number().int().min(1).max(500), notes: z.string().max(2000).optional() }).parse(req.body);
  await query('INSERT INTO orders (customer_name,email,phone,quantity,notes) VALUES (?,?,?,?,?)', [body.customer_name, body.email, body.phone || null, body.quantity, body.notes || null]);
  res.status(201).json({ ok: true });
}));

app.post('/api/public/support', asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ name: z.string().min(2).max(160), email: z.string().email(), subject: z.string().min(2).max(200), message: z.string().min(5).max(5000) }).parse(req.body);
  await query('INSERT INTO support_requests (name,email,subject,message) VALUES (?,?,?,?)', [body.name, body.email, body.subject, body.message]);
  res.status(201).json({ ok: true });
}));

app.get('/api/card/:identifier', asyncHandler(async (req: Request, res: Response) => {
  const qr = await findQr(req.params.identifier);
  if (!qr) return res.status(404).json({ error: 'Card not found' });
  const response: any = { cardId: qr.card_id, status: qr.status };
  if (qr.status === 'ACTIVATED') {
    const profile = await one('SELECT username, partner_one_name, partner_two_name FROM couple_profiles WHERE id=?', [qr.active_profile_id]);
    response.profileUsername = profile?.username;
    response.coupleNames = profile ? `${profile.partner_one_name} & ${profile.partner_two_name}` : null;
    response.pinRequired = await pinProtectionEnabled();
  }
  res.json(response);
}));

async function profileAccessResponse(res: Response, profile: any, includePrivate: boolean) {
  const bundle = await getProfileBundle(profile.id, includePrivate);
  res.json({ access: true, mediaAccessToken: includePrivate ? profileMediaToken(profile.id) : null, ...bundle });
}

app.post('/api/card/:identifier/access', pinLimiter, asyncHandler(async (req: Request, res: Response) => {
  const qr = await findQr(req.params.identifier);
  if (!qr) return res.status(404).json({ error: 'Card not found' });
  if (qr.status !== 'ACTIVATED' || !qr.active_profile_id) return res.status(409).json({ error: 'Card is not activated', registrationRequired: true });
  const profile = await one('SELECT * FROM couple_profiles WHERE id=? AND archived_at IS NULL', [qr.active_profile_id]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const pinRequired = await pinProtectionEnabled();
  if (pinRequired) {
    const ok = await verifyPin(profile.user_id, String(req.body.pin || ''));
    if (!ok) {
      await securityLog(req, 'ANONYMOUS', null, 'QR_PIN_FAILED', { cardId: qr.card_id });
      return res.status(401).json({ error: 'Incorrect PIN' });
    }
  }
  await profileAccessResponse(res, profile, pinRequired);
}));

app.post('/api/profile/:username/access', pinLimiter, asyncHandler(async (req: Request, res: Response) => {
  const profile = await one('SELECT * FROM couple_profiles WHERE username=? AND archived_at IS NULL', [req.params.username]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const ok = await verifyPin(profile.user_id, String(req.body.pin || ''));
  if (!ok) {
    await securityLog(req, 'ANONYMOUS', null, 'DIRECT_PROFILE_PIN_FAILED', { username: req.params.username });
    return res.status(401).json({ error: 'PIN is required' });
  }
  await profileAccessResponse(res, profile, true);
}));

app.post('/api/auth/register-card/:identifier', authLimiter, upload.single('profilePicture'), asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({
    partnerOneName: z.string().min(1).max(120),
    partnerTwoName: z.string().min(1).max(120),
    username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9_.-]+$/),
    email: z.string().email().max(255),
    password: z.string().min(8).max(200),
    confirmPassword: z.string(),
    firstMeetingDate: z.string().optional().nullable(),
    anniversaryDate: z.string().optional().nullable(),
    pin: z.string().min(4).max(12).regex(/^\d+$/),
    confirmPin: z.string()
  }).parse(req.body);
  if (body.password !== body.confirmPassword) return res.status(422).json({ error: 'Passwords do not match' });
  if (body.pin !== body.confirmPin) return res.status(422).json({ error: 'PINs do not match' });
  const identifier = req.params.identifier;
  const passwordHash = await bcrypt.hash(body.password, 12);
  const pinHash = await bcrypt.hash(body.pin, 12);
  const userId = uuid();
  const profileId = uuid();
  let mediaId: string | null = null;

  const result = await transaction(async (conn) => {
    const [qrRows]: any = await conn.query('SELECT * FROM qr_cards WHERE (token=? OR card_id=?) FOR UPDATE', [identifier, identifier]);
    const qr = qrRows[0];
    if (!qr) throw Object.assign(new Error('Card not found'), { status: 404 });
    if (!['UNUSED', 'UNREGISTERED'].includes(qr.status)) throw Object.assign(new Error('This QR card has already been activated'), { status: 409 });
    const [duplicates]: any = await conn.query('SELECT id FROM users WHERE username=? OR email=? LIMIT 1', [body.username, body.email]);
    if (duplicates.length) throw Object.assign(new Error('Username or email is already registered'), { status: 409 });

    await conn.query('INSERT INTO users (id,username,email,password_hash,pin_hash) VALUES (?,?,?,?,?)', [userId, body.username, body.email, passwordHash, pinHash]);
    await conn.query('INSERT INTO user_settings (user_id) VALUES (?)', [userId]);
    await conn.query(
      `INSERT INTO couple_profiles (id,user_id,qr_card_id,username,partner_one_name,partner_two_name,first_meeting_date,anniversary_date)
       VALUES (?,?,?,?,?,?,?,?)`,
      [profileId, userId, qr.id, body.username, body.partnerOneName, body.partnerTwoName, body.firstMeetingDate || null, body.anniversaryDate || null]
    );
    if (req.file) {
      if (!imageTypes.has(req.file.mimetype)) throw Object.assign(new Error('Profile picture must be an image'), { status: 422 });
      mediaId = uuid();
      const thumbnailData = await createImageThumbnail(req.file.buffer);
      await conn.query(
        `INSERT INTO media_files (id,owner_user_id,profile_id,qr_card_id,category,file_path,file_data,thumbnail_data,original_filename,mime_type,file_size,visibility,featured,uploaded_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [mediaId, userId, profileId, qr.id, 'PROFILE', req.file.originalname, req.file.buffer, thumbnailData, req.file.originalname, req.file.mimetype, req.file.size, 'PRIVATE', true, userId]
      );
      await conn.query('INSERT INTO media_visibility (media_file_id,visibility,allow_qr_access) VALUES (?,?,?)', [mediaId, 'PRIVATE', false]);
      await conn.query('UPDATE couple_profiles SET profile_picture_media_id=? WHERE id=?', [mediaId, profileId]);
    }
    await conn.query(
      `UPDATE qr_cards SET status='ACTIVATED', registered_user_id=?, active_profile_id=?, registered_at=NOW(), activated_at=NOW() WHERE id=?`,
      [userId, profileId, qr.id]
    );
    await conn.query('INSERT INTO activation_history (qr_card_id,user_id,profile_id,action,notes) VALUES (?,?,?,?,?)', [qr.id, userId, profileId, 'ACTIVATED', 'Customer registration automatically sold and activated card']);
    return { qr, profileId };
  });

  await securityLog(req, 'USER', userId, 'CARD_REGISTERED', { cardId: result.qr.card_id });
  const token = await createSession({ type: 'USER', id: userId, username: body.username }, req);
  res.status(201).json({ token, userId, profileId, cardId: result.qr.card_id, username: body.username });
}));

app.post('/api/auth/login', authLimiter, asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ identifier: z.string().min(1), password: z.string().min(1) }).parse(req.body);
  const user = await one('SELECT * FROM users WHERE email=? OR username=?', [body.identifier, body.identifier]);
  if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
    await securityLog(req, 'ANONYMOUS', null, 'USER_LOGIN_FAILED', { identifier: body.identifier });
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (user.status !== 'ACTIVE') {
    await securityLog(req, 'USER', user.id, 'SUSPENDED_USER_LOGIN_BLOCKED', {});
    return res.status(403).json({ error: 'Account is suspended' });
  }
  await query('UPDATE users SET last_login_at=NOW() WHERE id=?', [user.id]);
  const token = await createSession({ type: 'USER', id: user.id, username: user.username }, req);
  res.json({ token, user: { id: user.id, username: user.username, email: user.email } });
}));

app.post('/api/auth/forgot-password', authLimiter, asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ email: z.string().email() }).parse(req.body);
  const user = await one('SELECT id FROM users WHERE email=? AND status="ACTIVE"', [body.email]);
  if (user) {
    const raw = crypto.randomBytes(32).toString('hex');
    await query('INSERT INTO password_reset_tokens (id,user_id,token_hash,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 30 MINUTE))', [uuid(), user.id, sha256(raw)]);
    const resetUrl = `${config.publicAppUrl}/reset-password?token=${encodeURIComponent(raw)}`;
    if (config.smtp.host) {
      const transport = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.port === 465,
        auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      });
      await transport.sendMail({
        from: config.smtp.from,
        to: body.email,
        subject: 'Reset your LUMA HEARTS password',
        text: `Use this secure link within 30 minutes to reset your LUMA HEARTS password: ${resetUrl}`,
        html: `<p>Use this secure link within 30 minutes to reset your LUMA HEARTS password:</p><p><a href="${resetUrl}">Reset Password</a></p>`,
      });
    } else if (process.env.NODE_ENV !== 'production') {
      console.log(`Password reset link for ${body.email}: ${resetUrl}`);
    }
  }
  res.json({ ok: true, message: 'If the email exists, reset instructions have been created.' });
}));

app.post('/api/auth/reset-password', authLimiter, asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ token: z.string().min(32), password: z.string().min(8).max(200) }).parse(req.body);
  const row = await one('SELECT * FROM password_reset_tokens WHERE token_hash=? AND used_at IS NULL AND expires_at > NOW()', [sha256(body.token)]);
  if (!row) return res.status(400).json({ error: 'Invalid or expired reset token' });
  const hash = await bcrypt.hash(body.password, 12);
  await transaction(async (conn) => {
    await conn.query('UPDATE users SET password_hash=? WHERE id=?', [hash, row.user_id]);
    await conn.query('UPDATE password_reset_tokens SET used_at=NOW() WHERE id=?', [row.id]);
    await conn.query('UPDATE user_sessions SET revoked_at=NOW() WHERE actor_type="USER" AND actor_id=?', [row.user_id]);
  });
  res.json({ ok: true });
}));

app.post('/api/auth/logout', authenticate(), asyncHandler(async (req: AuthRequest, res: Response) => {
  const token = (req.headers.authorization || '').slice(7);
  await query('UPDATE user_sessions SET revoked_at=NOW() WHERE token_hash=?', [sha256(token)]);
  res.json({ ok: true });
}));

app.get('/api/me', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await one('SELECT id,username,email,status,last_login_at,created_at FROM users WHERE id=?', [req.actor!.id]);
  const profile = await one('SELECT * FROM couple_profiles WHERE user_id=? AND archived_at IS NULL', [req.actor!.id]);
  res.json({ user, profile });
}));

app.put('/api/me', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ email: z.string().email().optional(), username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9_.-]+$/).optional() }).parse(req.body);
  if (body.email || body.username) {
    const existing = await one('SELECT id FROM users WHERE (email=? OR username=?) AND id<>?', [body.email || '', body.username || '', req.actor!.id]);
    if (existing) return res.status(409).json({ error: 'Username or email already exists' });
  }
  await query('UPDATE users SET email=COALESCE(?,email), username=COALESCE(?,username) WHERE id=?', [body.email || null, body.username || null, req.actor!.id]);
  if (body.username) await query('UPDATE couple_profiles SET username=? WHERE user_id=?', [body.username, req.actor!.id]);
  res.json({ ok: true });
}));

app.post('/api/me/change-password', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ currentPassword: z.string(), newPassword: z.string().min(8).max(200) }).parse(req.body);
  const user = await one('SELECT password_hash FROM users WHERE id=?', [req.actor!.id]);
  if (!user || !(await bcrypt.compare(body.currentPassword, user.password_hash))) return res.status(401).json({ error: 'Current password is incorrect' });
  await query('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(body.newPassword, 12), req.actor!.id]);
  res.json({ ok: true });
}));

app.post('/api/me/change-pin', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ currentPin: z.string(), newPin: z.string().min(4).max(12).regex(/^\d+$/) }).parse(req.body);
  if (!(await verifyPin(req.actor!.id, body.currentPin))) return res.status(401).json({ error: 'Current PIN is incorrect' });
  await query('UPDATE users SET pin_hash=? WHERE id=?', [await bcrypt.hash(body.newPin, 12), req.actor!.id]);
  res.json({ ok: true });
}));

app.get('/api/me/profile', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=? AND archived_at IS NULL', [req.actor!.id]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  res.json(await getProfileBundle(profile.id, true));
}));

app.put('/api/me/profile', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({
    partner_one_name: z.string().min(1).max(120).optional(), partner_two_name: z.string().min(1).max(120).optional(),
    romantic_introduction: z.string().max(5000).nullable().optional(), love_story: z.string().max(20000).nullable().optional(),
    first_meeting_date: z.string().nullable().optional(), anniversary_date: z.string().nullable().optional(),
    welcome_message: z.string().max(2000).nullable().optional(), theme: z.string().max(80).optional(), background: z.string().max(120).optional(),
    visibility: z.enum(['PRIVATE','PUBLIC']).optional()
  }).parse(req.body);
  const fields = Object.keys(body).filter((key) => (body as any)[key] !== undefined);
  if (!fields.length) return res.json({ ok: true });
  const sets = fields.map((key) => `${key}=?`).join(',');
  await query(`UPDATE couple_profiles SET ${sets} WHERE user_id=? AND archived_at IS NULL`, [...fields.map((key) => (body as any)[key]), req.actor!.id]);
  res.json({ ok: true });
}));

app.post('/api/me/albums', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ type: z.enum(['PHOTO','VIDEO']), name: z.string().min(1).max(120), description: z.string().max(2000).optional() }).parse(req.body);
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=? AND archived_at IS NULL', [req.actor!.id]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const id = uuid();
  await query(`INSERT INTO ${body.type === 'PHOTO' ? 'photo_albums' : 'video_albums'} (id,profile_id,name,description) VALUES (?,?,?,?)`, [id, profile.id, body.name, body.description || null]);
  res.status(201).json({ id });
}));

app.put('/api/me/albums/:type/:id', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ name: z.string().min(1).max(120), description: z.string().max(2000).optional() }).parse(req.body);
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=?', [req.actor!.id]);
  const table = req.params.type === 'VIDEO' ? 'video_albums' : 'photo_albums';
  await query(`UPDATE ${table} SET name=?, description=? WHERE id=? AND profile_id=?`, [body.name, body.description || null, req.params.id, profile.id]);
  res.json({ ok: true });
}));

app.post('/api/me/media', authenticate('USER'), upload.single('file'), asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) return res.status(422).json({ error: 'File is required' });
  const category = String(req.body.category || '').toUpperCase();
  if (!['PROFILE','COVER','PHOTO','MEMORY'].includes(category)) return res.status(422).json({ error: 'Invalid media category — photo uploads only' });
  if (!imageTypes.has(req.file.mimetype)) return res.status(422).json({ error: 'Invalid image type' });
  const visibility = ['PRIVATE','PUBLIC','QR'].includes(String(req.body.visibility || '').toUpperCase()) ? String(req.body.visibility).toUpperCase() : 'PRIVATE';
  const profile = await one('SELECT * FROM couple_profiles WHERE user_id=? AND archived_at IS NULL', [req.actor!.id]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const qr = await one('SELECT id FROM qr_cards WHERE active_profile_id=?', [profile.id]);
  const id = uuid();
  const thumbnailData = await createImageThumbnail(req.file.buffer);
  await transaction(async (conn) => {
    await conn.query(
      `INSERT INTO media_files (id,owner_user_id,profile_id,qr_card_id,category,file_path,file_data,thumbnail_data,original_filename,mime_type,file_size,visibility,featured,uploaded_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, req.actor!.id, profile.id, qr?.id || null, category, req.file!.originalname, req.file!.buffer, thumbnailData, req.file!.originalname, req.file!.mimetype, req.file!.size, visibility, req.body.featured === 'true', req.actor!.id]
    );
    await conn.query('INSERT INTO media_visibility (media_file_id,visibility,allow_qr_access) VALUES (?,?,?)', [id, visibility, visibility !== 'PRIVATE']);
    if (category === 'PHOTO') await conn.query('INSERT INTO profile_photos (id,profile_id,album_id,media_file_id,title) VALUES (?,?,?,?,?)', [uuid(), profile.id, req.body.albumId || null, id, req.body.title || null]);
    if (category === 'PROFILE') await conn.query('UPDATE couple_profiles SET profile_picture_media_id=? WHERE id=?', [id, profile.id]);
    if (category === 'COVER') await conn.query('UPDATE couple_profiles SET cover_image_media_id=? WHERE id=?', [id, profile.id]);
  });
  res.status(201).json({ id });
}));

app.post('/api/me/media/:id/replace', authenticate('USER'), upload.single('file'), asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) return res.status(422).json({ error: 'Replacement file is required' });
  const media = await one('SELECT * FROM media_files WHERE id=? AND owner_user_id=? AND deleted_at IS NULL', [req.params.id, req.actor!.id]);
  if (!media) return res.status(404).json({ error: 'Media not found' });
  if (!imageTypes.has(req.file.mimetype)) return res.status(422).json({ error: 'Invalid image type' });
  const thumbnailData = await createImageThumbnail(req.file.buffer);
  await query('UPDATE media_files SET file_path=?,file_data=?,thumbnail_path=NULL,thumbnail_data=?,original_filename=?,mime_type=?,file_size=? WHERE id=?', [req.file.originalname, req.file.buffer, thumbnailData, req.file.originalname, req.file.mimetype, req.file.size, req.params.id]);
  res.json({ ok: true });
}));

app.patch('/api/me/media/:id', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ visibility: z.enum(['PRIVATE','PUBLIC','QR']).optional(), featured: z.boolean().optional(), title: z.string().max(160).optional() }).parse(req.body);
  const media = await one('SELECT * FROM media_files WHERE id=? AND owner_user_id=? AND deleted_at IS NULL', [req.params.id, req.actor!.id]);
  if (!media) return res.status(404).json({ error: 'Media not found' });
  if (body.visibility) {
    await query('UPDATE media_files SET visibility=? WHERE id=?', [body.visibility, req.params.id]);
    await query('UPDATE media_visibility SET visibility=?, allow_qr_access=? WHERE media_file_id=?', [body.visibility, body.visibility !== 'PRIVATE', req.params.id]);
  }
  if (body.featured !== undefined) await query('UPDATE media_files SET featured=? WHERE id=?', [body.featured, req.params.id]);
  if (body.title !== undefined) {
    await query('UPDATE profile_photos SET title=? WHERE media_file_id=?', [body.title, req.params.id]);
    await query('UPDATE video_gallery SET title=? WHERE media_file_id=?', [body.title, req.params.id]);
  }
  res.json({ ok: true });
}));

app.delete('/api/me/media/:id', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  await query('UPDATE media_files SET deleted_at=NOW() WHERE id=? AND owner_user_id=?', [req.params.id, req.actor!.id]);
  res.json({ ok: true });
}));

app.get('/api/me/memories', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=?', [req.actor!.id]);
  res.json(await query('SELECT * FROM memories WHERE profile_id=? ORDER BY memory_date DESC, created_at DESC', [profile.id]));
}));

app.post('/api/me/memories', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ title: z.string().min(1).max(180), memory_date: z.string().nullable().optional(), description: z.string().max(10000).optional(), media_file_id: z.string().nullable().optional(), visibility: z.enum(['PRIVATE','PUBLIC','QR']).default('PRIVATE') }).parse(req.body);
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=?', [req.actor!.id]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  if (body.media_file_id) {
    const ownedMedia = await one('SELECT id FROM media_files WHERE id=? AND owner_user_id=? AND deleted_at IS NULL', [body.media_file_id, req.actor!.id]);
    if (!ownedMedia) return res.status(422).json({ error: 'Selected media is not available' });
  }
  const id = uuid();
  await query('INSERT INTO memories (id,profile_id,media_file_id,title,memory_date,description,visibility) VALUES (?,?,?,?,?,?,?)', [id, profile.id, body.media_file_id || null, body.title, body.memory_date || null, body.description || null, body.visibility]);
  res.status(201).json({ id });
}));

app.put('/api/me/memories/:id', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ title: z.string().min(1).max(180).optional(), memory_date: z.string().nullable().optional(), description: z.string().max(10000).optional(), visibility: z.enum(['PRIVATE','PUBLIC','QR']).optional() }).parse(req.body);
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=?', [req.actor!.id]);
  const fields = Object.keys(body).filter((key) => (body as any)[key] !== undefined);
  if (fields.length) await query(`UPDATE memories SET ${fields.map((key) => `${key}=?`).join(',')} WHERE id=? AND profile_id=?`, [...fields.map((key) => (body as any)[key]), req.params.id, profile.id]);
  res.json({ ok: true });
}));

app.delete('/api/me/memories/:id', authenticate('USER'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=?', [req.actor!.id]);
  await query('DELETE FROM memories WHERE id=? AND profile_id=?', [req.params.id, profile.id]);
  res.json({ ok: true });
}));

app.get('/api/media/:id/access', authenticate(), asyncHandler(async (req: AuthRequest, res: Response) => {
  const media = await one('SELECT * FROM media_files WHERE id=? AND deleted_at IS NULL', [req.params.id]);
  if (!media) return res.status(404).json({ error: 'Media not found' });
  const allowed = req.actor!.type === 'ADMIN' || media.owner_user_id === req.actor!.id;
  if (!allowed) return res.status(403).json({ error: 'Not authorized' });
  res.json({
    url: `/media/${media.id}/file?media_token=${encodeURIComponent(mediaToken(media.id, req.actor))}`,
    thumbnailUrl: (media.thumbnail_data || media.thumbnail_path) ? `/media/${media.id}/thumbnail?media_token=${encodeURIComponent(mediaToken(media.id, req.actor))}` : null,
  });
}));

app.get('/api/media/:id/thumbnail', asyncHandler(async (req: Request, res: Response) => {
  const media = await one('SELECT * FROM media_files WHERE id=? AND deleted_at IS NULL', [req.params.id]);
  const hasThumbnail = media && (media.thumbnail_data || (media.thumbnail_path && fs.existsSync(media.thumbnail_path)));
  if (!hasThumbnail) return res.status(404).json({ error: 'Thumbnail not found' });
  if (media.visibility === 'PRIVATE') {
    const token = String(req.query.media_token || '');
    const profileToken = String(req.query.profile_token || '');
    if (!validateMediaToken(token, media.id) && !validateProfileMediaToken(profileToken, media)) return res.status(401).json({ error: 'Media authorization required' });
  }
  res.type('image/webp');
  if (media.thumbnail_data) return res.send(media.thumbnail_data);
  fs.createReadStream(media.thumbnail_path).pipe(res);
}));

app.get('/api/media/:id/file', asyncHandler(async (req: Request, res: Response) => {
  const media = await one('SELECT * FROM media_files WHERE id=? AND deleted_at IS NULL', [req.params.id]);
  if (!media) return res.status(404).json({ error: 'Media not found' });
  if (media.visibility === 'PRIVATE') {
    const token = String(req.query.media_token || '');
    const profileToken = String(req.query.profile_token || '');
    if (!validateMediaToken(token, media.id) && !validateProfileMediaToken(profileToken, media)) return res.status(401).json({ error: 'Media authorization required' });
  }
  res.type(media.mime_type);
  if (media.file_data) return res.send(media.file_data);
  if (!media.file_path || !fs.existsSync(media.file_path)) return res.status(404).json({ error: 'Media not found' });
  fs.createReadStream(media.file_path).pipe(res);
}));

app.post('/api/admin/login', authLimiter, asyncHandler(async (req: Request, res: Response) => {
  const body = z.object({ username: z.string().min(1), password: z.string().min(1) }).parse(req.body);
  const admin = await one('SELECT * FROM admin_users WHERE username=? AND status="ACTIVE"', [body.username]);
  if (!admin || !(await bcrypt.compare(body.password, admin.password_hash))) {
    await securityLog(req, 'ANONYMOUS', null, 'ADMIN_LOGIN_FAILED', { username: body.username });
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  await query('UPDATE admin_users SET last_login_at=NOW() WHERE id=?', [admin.id]);
  const token = await createSession({ type: 'ADMIN', id: admin.id, username: admin.username }, req);
  res.json({ token, admin: { id: admin.id, username: admin.username } });
}));

app.get('/api/admin/overview', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const [cards] = await Promise.all([query('SELECT status, COUNT(*) count FROM qr_cards GROUP BY status')]);
  const stats = Object.fromEntries(cards.map((row: any) => [row.status, Number(row.count)]));
  const [users, photos, videos, memories, recent] = await Promise.all([
    one('SELECT COUNT(*) count FROM users WHERE status<>"DELETED"'),
    one('SELECT COUNT(*) count FROM media_files WHERE category IN ("PROFILE","COVER","PHOTO") AND deleted_at IS NULL'),
    one('SELECT COUNT(*) count FROM media_files WHERE category="VIDEO" AND deleted_at IS NULL'),
    one('SELECT COUNT(*) count FROM memories'),
    query('SELECT u.username,u.email,u.created_at,q.card_id,q.activated_at FROM users u LEFT JOIN couple_profiles p ON p.user_id=u.id LEFT JOIN qr_cards q ON q.active_profile_id=p.id ORDER BY u.created_at DESC LIMIT 10')
  ]);
  const total = (stats.UNUSED || 0) + (stats.ACTIVATED || 0) + (stats.UNREGISTERED || 0);
  res.json({
    totalGeneratedCards: total,
    unactivatedCards: (stats.UNUSED || 0) + (stats.UNREGISTERED || 0),
    activatedCards: stats.ACTIVATED || 0,
    soldCards: stats.ACTIVATED || 0,
    unregisteredCards: stats.UNREGISTERED || 0,
    totalRegisteredUsers: Number(users?.count || 0),
    totalUploadedPhotos: Number(photos?.count || 0),
    totalUploadedVideos: Number(videos?.count || 0),
    totalMemories: Number(memories?.count || 0),
    activationRate: total ? Math.round(((stats.ACTIVATED || 0) / total) * 100) : 0,
    recentRegistrations: recent
  });
}));

app.post('/api/admin/qrs/generate', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ quantity: z.coerce.number().int().min(1).max(5000) }).parse(req.body);
  const created: any[] = await transaction(async (conn) => {
    const [rows]: any = await conn.query('SELECT MAX(CAST(SUBSTRING(card_id,4) AS UNSIGNED)) maxNum FROM qr_cards FOR UPDATE');
    let next = Number(rows[0]?.maxNum || 0) + 1;
    const output = [];
    for (let i = 0; i < body.quantity; i++, next++) {
      const cardId = `CC-${String(next).padStart(4, '0')}`;
      const tokenValue = crypto.randomBytes(32).toString('hex');
      const url = `${config.publicAppUrl}/card/${tokenValue}`;
      const png = await QRCode.toBuffer(url, { width: 600, margin: 2, color: { dark: '#5f1d2e', light: '#fff8f5' } });
      const [insert]: any = await conn.query('INSERT INTO qr_cards (card_id,token,status,qr_image,created_by) VALUES (?,?,?,?,?)', [cardId, tokenValue, 'UNUSED', png, req.actor!.id]);
      await conn.query('INSERT INTO activation_history (qr_card_id,admin_id,action,notes) VALUES (?,?,?,?)', [insert.insertId, req.actor!.id, 'GENERATED', 'Bulk QR generation']);
      output.push({ id: insert.insertId, cardId, token: tokenValue, url });
    }
    return output;
  });
  await audit(req, 'QR_GENERATED', 'qr_cards', null, { quantity: body.quantity });
  res.status(201).json({ created: created.length, first: created[0], last: created[created.length - 1], cards: created });
}));

app.get('/api/admin/qrs', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const p = page(req), size = pageSize(req, 5000), offset = (p - 1) * size;
  const conditions: string[] = [];
  const params: any[] = [];
  if (req.query.status) { conditions.push('q.status=?'); params.push(String(req.query.status).toUpperCase()); }
  if (req.query.search) { conditions.push('(q.card_id LIKE ? OR u.username LIKE ? OR u.email LIKE ? OR p.partner_one_name LIKE ? OR p.partner_two_name LIKE ?)'); const term = like(req.query.search); params.push(term, term, term, term, term); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await query(
    `SELECT q.id,q.card_id,q.token,q.status,q.registered_at,q.activated_at,q.created_at,u.username,u.email,p.username profile_username,p.partner_one_name,p.partner_two_name,p.id profile_id
     FROM qr_cards q LEFT JOIN users u ON u.id=q.registered_user_id LEFT JOIN couple_profiles p ON p.id=q.active_profile_id
     ${where} ORDER BY q.id DESC LIMIT ? OFFSET ?`, [...params, size, offset]
  );
  const total = await one(`SELECT COUNT(*) count FROM qr_cards q LEFT JOIN users u ON u.id=q.registered_user_id LEFT JOIN couple_profiles p ON p.id=q.active_profile_id ${where}`, params);
  const enrichedRows = (rows as any[]).map((row) => ({ ...row, url: `${config.publicAppUrl}/card/${row.token}` }));
  res.json({ rows: enrichedRows, total: Number(total?.count || 0), page: p, pageSize: size });
}));

app.post('/api/admin/qrs/rebuild-images', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const rows = await query('SELECT id,card_id,token FROM qr_cards ORDER BY id');
  for (const row of rows as any[]) {
    const png = await QRCode.toBuffer(`${config.publicAppUrl}/card/${row.token}`, { width: 600, margin: 2, color: { dark: '#5f1d2e', light: '#fff8f5' } });
    await query('UPDATE qr_cards SET qr_image=? WHERE id=?', [png, row.id]);
  }
  await audit(req, 'QR_IMAGES_REBUILT', 'qr_cards', null, { count: rows.length, publicAppUrl: config.publicAppUrl });
  res.json({ rebuilt: rows.length, publicAppUrl: config.publicAppUrl });
}));

app.get('/api/admin/qrs/export', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const rows = await query('SELECT card_id,status,registered_at,activated_at,created_at FROM qr_cards ORDER BY id');
  res.type('text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="luma-hearts-card-ids.csv"');
  res.send(['card_id,status,registered_at,activated_at,created_at', ...rows.map((r: any) => [r.card_id, r.status, r.registered_at || '', r.activated_at || '', r.created_at].join(','))].join('\n'));
}));

app.get('/api/admin/qrs.zip', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const rows = await query('SELECT card_id,qr_image,qr_image_path FROM qr_cards ORDER BY card_id');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="luma-hearts-qr-codes.zip"');
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  for (const row of rows as any[]) {
    if (row.qr_image) archive.append(row.qr_image, { name: `${row.card_id}.png` });
    else if (row.qr_image_path && fs.existsSync(row.qr_image_path)) archive.file(row.qr_image_path, { name: `${row.card_id}.png` });
  }
  await archive.finalize();
}));

app.get('/api/admin/qrs/print-sheet', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const rows = await query('SELECT card_id,qr_image,qr_image_path FROM qr_cards ORDER BY card_id');
  const cells = (rows as any[]).map((row) => {
    const png = row.qr_image || (row.qr_image_path && fs.existsSync(row.qr_image_path) ? fs.readFileSync(row.qr_image_path) : null);
    const data = png ? `data:image/png;base64,${png.toString('base64')}` : '';
    return `<div class="card"><img src="${data}"/><strong>${row.card_id}</strong><span>LUMA HEARTS</span></div>`;
  }).join('');
  res.type('html').send(`<!doctype html><title>LUMA HEARTS QR Sheet</title><style>body{font-family:Arial}.sheet{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.card{border:1px solid #ddd;padding:8px;text-align:center}.card img{width:100%;max-width:150px}.card span,.card strong{display:block}</style><div class="sheet">${cells}</div>`);
}));

app.get('/api/admin/qrs/:id/image', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const qr = await one('SELECT qr_image,qr_image_path FROM qr_cards WHERE id=?', [req.params.id]);
  if (!qr || (!qr.qr_image && !(qr.qr_image_path && fs.existsSync(qr.qr_image_path)))) return res.status(404).json({ error: 'QR image not found' });
  res.type('png');
  if (qr.qr_image) return res.send(qr.qr_image);
  fs.createReadStream(qr.qr_image_path).pipe(res);
}));

app.get('/api/admin/couples', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const p = page(req), size = pageSize(req), offset = (p - 1) * size;
  const params: any[] = [];
  let where = 'WHERE p.archived_at IS NULL';
  if (req.query.search) { const term = like(req.query.search); where += ' AND (q.card_id LIKE ? OR p.username LIKE ? OR p.partner_one_name LIKE ? OR p.partner_two_name LIKE ? OR u.email LIKE ?)'; params.push(term, term, term, term, term); }
  if (req.query.status) { where += ' AND q.status=?'; params.push(String(req.query.status).toUpperCase()); }
  const rows = await query(
    `SELECT q.id qr_id,q.card_id,q.status qr_status,q.registered_at,q.activated_at,u.id user_id,u.username,u.email,u.status account_status,p.id profile_id,p.partner_one_name,p.partner_two_name,p.profile_picture_media_id
     FROM couple_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN qr_cards q ON q.active_profile_id=p.id ${where}
     ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, [...params, size, offset]
  );
  const total = await one(`SELECT COUNT(*) count FROM couple_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN qr_cards q ON q.active_profile_id=p.id ${where}`, params);
  res.json({ rows, total: Number(total?.count || 0), page: p, pageSize: size });
}));

app.get('/api/admin/customers/:userId', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await one('SELECT id,username,email,status,last_login_at,created_at FROM users WHERE id=?', [req.params.userId]);
  if (!user) return res.status(404).json({ error: 'Customer not found' });
  const profile = await one('SELECT * FROM couple_profiles WHERE user_id=? ORDER BY created_at DESC LIMIT 1', [req.params.userId]);
  const qr = profile ? await one('SELECT * FROM qr_cards WHERE active_profile_id=? OR id=?', [profile.id, profile.qr_card_id || 0]) : null;
  const media = profile ? await query('SELECT id,category,original_filename,mime_type,file_size,visibility,featured,created_at FROM media_files WHERE profile_id=? AND deleted_at IS NULL ORDER BY created_at DESC', [profile.id]) : [];
  const memories = profile ? await query('SELECT * FROM memories WHERE profile_id=? ORDER BY created_at DESC', [profile.id]) : [];
  const settings = await one('SELECT * FROM user_settings WHERE user_id=?', [req.params.userId]);
  await audit(req, 'CUSTOMER_VIEWED', 'users', req.params.userId);
  res.json({ user, profile, qr, media, memories, settings });
}));

app.get('/api/admin/customers/:userId/profile-preview', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const profile = await one('SELECT id FROM couple_profiles WHERE user_id=? ORDER BY created_at DESC LIMIT 1', [req.params.userId]);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  await audit(req, 'PROFILE_PREVIEWED', 'couple_profiles', profile.id, { userId: req.params.userId });
  res.json({ readOnly: true, ...(await getProfileBundle(profile.id, true)) });
}));

app.patch('/api/admin/customers/:userId/status', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ status: z.enum(['ACTIVE','SUSPENDED']) }).parse(req.body);
  await query('UPDATE users SET status=? WHERE id=?', [body.status, req.params.userId]);
  if (body.status === 'SUSPENDED') await query('UPDATE user_sessions SET revoked_at=NOW() WHERE actor_type="USER" AND actor_id=? AND revoked_at IS NULL', [req.params.userId]);
  await audit(req, `CUSTOMER_${body.status}`, 'users', req.params.userId);
  res.json({ ok: true });
}));

app.post('/api/admin/customers/:userId/reset-pin', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const pin = String(crypto.randomInt(100000, 999999));
  await query('UPDATE users SET pin_hash=? WHERE id=?', [await bcrypt.hash(pin, 12), req.params.userId]);
  await audit(req, 'CUSTOMER_PIN_RESET', 'users', req.params.userId);
  res.json({ ok: true, temporaryPin: pin });
}));

app.post('/api/admin/customers/:userId/reset-password', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const password = crypto.randomBytes(9).toString('base64url');
  await query('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(password, 12), req.params.userId]);
  await query('UPDATE user_sessions SET revoked_at=NOW() WHERE actor_type="USER" AND actor_id=?', [req.params.userId]);
  await audit(req, 'CUSTOMER_PASSWORD_RESET', 'users', req.params.userId);
  res.json({ ok: true, temporaryPassword: password });
}));

app.post('/api/admin/qrs/:id/unregister', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await transaction(async (conn) => {
    const [rows]: any = await conn.query('SELECT * FROM qr_cards WHERE id=? FOR UPDATE', [req.params.id]);
    const qr = rows[0];
    if (!qr) throw Object.assign(new Error('QR not found'), { status: 404 });
    if (qr.status !== 'ACTIVATED') throw Object.assign(new Error('Only activated QR cards can be unregistered'), { status: 409 });
    await conn.query('UPDATE couple_profiles SET qr_card_id=NULL, archived_at=NOW() WHERE id=?', [qr.active_profile_id]);
    await conn.query('UPDATE qr_cards SET status="UNREGISTERED", registered_user_id=NULL, active_profile_id=NULL, registered_at=NULL, activated_at=NULL WHERE id=?', [qr.id]);
    await conn.query('INSERT INTO activation_history (qr_card_id,user_id,profile_id,admin_id,action,notes) VALUES (?,?,?,?,?,?)', [qr.id, qr.registered_user_id, qr.active_profile_id, req.actor!.id, 'UNREGISTERED', 'QR released by admin; prior customer data remains isolated']);
    return qr;
  });
  await audit(req, 'QR_UNREGISTERED', 'qr_cards', req.params.id, { cardId: result.card_id });
  res.json({ ok: true });
}));

app.get('/api/admin/media', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const p = page(req), size = pageSize(req), offset = (p - 1) * size;
  const params: any[] = [];
  let where = 'WHERE m.deleted_at IS NULL';
  if (req.query.type) { where += ' AND m.category=?'; params.push(String(req.query.type).toUpperCase()); }
  if (req.query.search) { const term = like(req.query.search); where += ' AND (q.card_id LIKE ? OR u.username LIKE ? OR p.partner_one_name LIKE ? OR p.partner_two_name LIKE ?)'; params.push(term, term, term, term); }
  const rows = await query(
    `SELECT m.id,m.category,m.original_filename,m.mime_type,m.file_size,m.visibility,m.featured,m.created_at,(m.thumbnail_data IS NOT NULL OR m.thumbnail_path IS NOT NULL) AS has_thumbnail,q.card_id,u.username,p.partner_one_name,p.partner_two_name
     FROM media_files m JOIN users u ON u.id=m.owner_user_id LEFT JOIN couple_profiles p ON p.id=m.profile_id LEFT JOIN qr_cards q ON q.id=m.qr_card_id
     ${where} ORDER BY m.created_at DESC LIMIT ? OFFSET ?`, [...params, size, offset]
  );
  const total = await one(`SELECT COUNT(*) count FROM media_files m JOIN users u ON u.id=m.owner_user_id LEFT JOIN couple_profiles p ON p.id=m.profile_id LEFT JOIN qr_cards q ON q.id=m.qr_card_id ${where}`, params);
  res.json({ rows, total: Number(total?.count || 0), page: p, pageSize: size });
}));

app.get('/api/admin/memories', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const params: any[] = [];
  let where = 'WHERE 1=1';
  if (req.query.search) { const term = like(req.query.search); where += ' AND (q.card_id LIKE ? OR u.username LIKE ? OR p.partner_one_name LIKE ? OR p.partner_two_name LIKE ? OR m.title LIKE ?)'; params.push(term, term, term, term, term); }
  res.json(await query(
    `SELECT m.id,m.title,m.memory_date,m.description,m.visibility,m.created_at,q.card_id,u.username,p.partner_one_name,p.partner_two_name
     FROM memories m JOIN couple_profiles p ON p.id=m.profile_id JOIN users u ON u.id=p.user_id LEFT JOIN qr_cards q ON q.active_profile_id=p.id
     ${where} ORDER BY m.created_at DESC LIMIT 500`, params
  ));
}));

app.get('/api/admin/audit-logs', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  res.json(await query('SELECT a.*,u.username admin_username FROM admin_audit_logs a JOIN admin_users u ON u.id=a.admin_id ORDER BY a.created_at DESC LIMIT 500'));
}));

app.get('/api/admin/system', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const db = await one('SELECT DATABASE() db, VERSION() version');
  const tables = await query('SELECT TABLE_NAME name, TABLE_ROWS estimatedRows, DATA_LENGTH dataLength, INDEX_LENGTH indexLength FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
  res.json({ database: db, tables, mediaStorage: 'database' });
}));

app.get('/api/admin/security-settings', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  res.json({ qrPinProtection: await pinProtectionEnabled() });
}));

app.put('/api/admin/security-settings', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ qrPinProtection: z.boolean() }).parse(req.body);
  await query('INSERT INTO website_settings (setting_key,setting_value,updated_by) VALUES ("qr_pin_protection",JSON_OBJECT("enabled",?),?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by=VALUES(updated_by)', [body.qrPinProtection, req.actor!.id]);
  await audit(req, 'SECURITY_SETTINGS_UPDATED', 'website_settings', 'qr_pin_protection', body);
  res.json({ ok: true });
}));

app.get('/api/admin/admins', authenticate('ADMIN'), requireAdminRole('owner'), asyncHandler(async (_req: Request, res: Response) => {
  res.json(await query('SELECT u.id,u.username,u.email,u.status,u.last_login_at,u.created_at,r.name role FROM admin_users u JOIN admin_roles r ON r.id=u.role_id ORDER BY u.created_at'));
}));

app.post('/api/admin/admins', authenticate('ADMIN'), requireAdminRole('owner'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9_.-]+$/), email: z.string().email().optional(), password: z.string().min(12).max(200), role: z.enum(['OWNER','ADMIN']).default('ADMIN') }).parse(req.body);
  const existing = await one('SELECT id FROM admin_users WHERE username=? OR email=?', [body.username, body.email || '']);
  if (existing) return res.status(409).json({ error: 'Admin username or email already exists' });
  const role = await one('SELECT id FROM admin_roles WHERE name=?', [body.role]);
  if (!role) return res.status(422).json({ error: 'Invalid admin role' });
  const id = uuid();
  await query('INSERT INTO admin_users (id,username,email,password_hash,role_id) VALUES (?,?,?,?,?)', [id, body.username, body.email || null, await bcrypt.hash(body.password, 12), role.id]);
  await audit(req, 'ADMIN_CREATED', 'admin_users', id, { username: body.username, role: body.role });
  res.status(201).json({ id });
}));

app.patch('/api/admin/admins/:id/status', authenticate('ADMIN'), requireAdminRole('owner'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ status: z.enum(['ACTIVE','SUSPENDED']) }).parse(req.body);
  if (req.params.id === req.actor!.id && body.status === 'SUSPENDED') return res.status(422).json({ error: 'You cannot suspend your own admin account' });
  await query('UPDATE admin_users SET status=? WHERE id=?', [body.status, req.params.id]);
  if (body.status === 'SUSPENDED') await query('UPDATE user_sessions SET revoked_at=NOW() WHERE actor_type="ADMIN" AND actor_id=? AND revoked_at IS NULL', [req.params.id]);
  await audit(req, `ADMIN_${body.status}`, 'admin_users', req.params.id);
  res.json({ ok: true });
}));

app.post('/api/admin/admins/:id/reset-password', authenticate('ADMIN'), requireAdminRole('owner'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const password = crypto.randomBytes(12).toString('base64url');
  await query('UPDATE admin_users SET password_hash=? WHERE id=?', [await bcrypt.hash(password, 12), req.params.id]);
  await query('UPDATE user_sessions SET revoked_at=NOW() WHERE actor_type="ADMIN" AND actor_id=? AND revoked_at IS NULL', [req.params.id]);
  await audit(req, 'ADMIN_PASSWORD_RESET', 'admin_users', req.params.id);
  res.json({ ok: true, temporaryPassword: password });
}));

async function simpleList(table: string, req: Request, res: Response) {
  res.json(await query(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT 500`));
}

app.get('/api/admin/support', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => simpleList('support_requests', req, res)));
app.patch('/api/admin/support/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ status: z.enum(['OPEN','IN_PROGRESS','RESOLVED','CLOSED']) }).parse(req.body);
  await query('UPDATE support_requests SET status=? WHERE id=?', [body.status, req.params.id]);
  await audit(req, 'SUPPORT_STATUS_UPDATED', 'support_requests', req.params.id, body);
  res.json({ ok: true });
}));

app.get('/api/admin/orders', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => simpleList('orders', req, res)));
app.patch('/api/admin/orders/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ status: z.enum(['NEW','CONTACTED','FULFILLED','CANCELLED']) }).parse(req.body);
  await query('UPDATE orders SET status=? WHERE id=?', [body.status, req.params.id]);
  await audit(req, 'ORDER_STATUS_UPDATED', 'orders', req.params.id, body);
  res.json({ ok: true });
}));

app.get('/api/admin/faqs', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => res.json(await query('SELECT * FROM faqs ORDER BY sort_order,id'))));
app.post('/api/admin/faqs', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ question: z.string().min(2).max(500), answer: z.string().min(2), sort_order: z.coerce.number().int().default(0), published: z.boolean().default(true) }).parse(req.body);
  await query('INSERT INTO faqs (question,answer,sort_order,published) VALUES (?,?,?,?)', [body.question, body.answer, body.sort_order, body.published]);
  await audit(req, 'FAQ_CREATED', 'faqs', null, body);
  res.status(201).json({ ok: true });
}));
app.put('/api/admin/faqs/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ question: z.string().min(2).max(500), answer: z.string().min(2), sort_order: z.coerce.number().int(), published: z.boolean() }).parse(req.body);
  await query('UPDATE faqs SET question=?,answer=?,sort_order=?,published=? WHERE id=?', [body.question, body.answer, body.sort_order, body.published, req.params.id]);
  await audit(req, 'FAQ_UPDATED', 'faqs', req.params.id);
  res.json({ ok: true });
}));
app.delete('/api/admin/faqs/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  await query('DELETE FROM faqs WHERE id=?', [req.params.id]);
  await audit(req, 'FAQ_DELETED', 'faqs', req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/testimonials', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => res.json(await query('SELECT * FROM testimonials ORDER BY sort_order,id'))));
app.post('/api/admin/testimonials', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ customer_name: z.string().min(2).max(160), quote: z.string().min(2).max(3000), rating: z.coerce.number().int().min(1).max(5).nullable().optional(), sort_order: z.coerce.number().int().default(0), published: z.boolean().default(true) }).parse(req.body);
  await query('INSERT INTO testimonials (customer_name,quote,rating,sort_order,published) VALUES (?,?,?,?,?)', [body.customer_name, body.quote, body.rating || null, body.sort_order, body.published]);
  await audit(req, 'TESTIMONIAL_CREATED', 'testimonials', null, { customer_name: body.customer_name });
  res.status(201).json({ ok: true });
}));
app.put('/api/admin/testimonials/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ customer_name: z.string().min(2).max(160), quote: z.string().min(2).max(3000), rating: z.coerce.number().int().min(1).max(5).nullable().optional(), sort_order: z.coerce.number().int(), published: z.boolean() }).parse(req.body);
  await query('UPDATE testimonials SET customer_name=?,quote=?,rating=?,sort_order=?,published=? WHERE id=?', [body.customer_name, body.quote, body.rating || null, body.sort_order, body.published, req.params.id]);
  await audit(req, 'TESTIMONIAL_UPDATED', 'testimonials', req.params.id);
  res.json({ ok: true });
}));
app.delete('/api/admin/testimonials/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  await query('DELETE FROM testimonials WHERE id=?', [req.params.id]);
  await audit(req, 'TESTIMONIAL_DELETED', 'testimonials', req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/products', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => res.json(await query('SELECT * FROM products ORDER BY sort_order,id'))));
app.post('/api/admin/products', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ name: z.string().min(2).max(160), description: z.string().max(5000).optional(), price: z.coerce.number().min(0), currency: z.string().length(3).default('USD'), sort_order: z.coerce.number().int().default(0), active: z.boolean().default(true) }).parse(req.body);
  await query('INSERT INTO products (name,description,price,currency,sort_order,active) VALUES (?,?,?,?,?,?)', [body.name, body.description || null, body.price, body.currency, body.sort_order, body.active]);
  await audit(req, 'PRODUCT_CREATED', 'products', null, { name: body.name });
  res.status(201).json({ ok: true });
}));
app.put('/api/admin/products/:id', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ name: z.string().min(2).max(160), description: z.string().max(5000).optional(), price: z.coerce.number().min(0), currency: z.string().length(3), sort_order: z.coerce.number().int(), active: z.boolean() }).parse(req.body);
  await query('UPDATE products SET name=?,description=?,price=?,currency=?,sort_order=?,active=? WHERE id=?', [body.name, body.description || null, body.price, body.currency, body.sort_order, body.active, req.params.id]);
  await audit(req, 'PRODUCT_UPDATED', 'products', req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/website-settings', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  const rows = await query('SELECT setting_key,setting_value,updated_at FROM website_settings');
  res.json(Object.fromEntries(rows.map((row: any) => [row.setting_key, settingValue(row)])));
}));
app.put('/api/admin/website-settings/:key', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ value: z.any() }).parse(req.body);
  await query('INSERT INTO website_settings (setting_key,setting_value,updated_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by=VALUES(updated_by)', [req.params.key, JSON.stringify(body.value), req.actor!.id]);
  await audit(req, 'WEBSITE_SETTING_UPDATED', 'website_settings', req.params.key);
  res.json({ ok: true });
}));

app.get('/api/admin/content-pages', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => res.json(await query('SELECT * FROM content_pages ORDER BY slug'))));
app.put('/api/admin/content-pages/:slug', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({ title: z.string().min(1).max(180), content: z.string().max(50000), published: z.boolean().default(true) }).parse(req.body);
  await query('INSERT INTO content_pages (slug,title,content,published,updated_by) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),content=VALUES(content),published=VALUES(published),updated_by=VALUES(updated_by)', [req.params.slug, body.title, body.content, body.published, req.actor!.id]);
  await audit(req, 'CONTENT_PAGE_UPDATED', 'content_pages', req.params.slug);
  res.json({ ok: true });
}));

app.get('/api/admin/card-designs', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  res.json(await query('SELECT * FROM card_designs ORDER BY created_at DESC'));
}));

app.post('/api/admin/card-designs', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  const body = z.object({
    name: z.string().min(2).max(120),
    primaryColor: z.string().max(30).default('#5f1d2e'),
    accentColor: z.string().max(30).default('#c94f6d'),
    backgroundColor: z.string().max(30).default('#fff8f3'),
    message: z.string().max(500).default('One Story. Two Hearts. Endless Memories.'),
    active: z.boolean().default(false)
  }).parse(req.body);
  const config = { primaryColor: body.primaryColor, accentColor: body.accentColor, backgroundColor: body.backgroundColor, message: body.message };
  await transaction(async (conn) => {
    if (body.active) await conn.query('UPDATE card_designs SET active=FALSE');
    await conn.query('INSERT INTO card_designs (name,front_config,back_config,active,created_by) VALUES (?,?,?,?,?)', [body.name, JSON.stringify(config), JSON.stringify(config), body.active, req.actor!.id]);
  });
  await audit(req, 'CARD_DESIGN_CREATED', 'card_designs', null, { name: body.name });
  res.status(201).json({ ok: true });
}));

app.post('/api/admin/card-designs/:id/activate', authenticate('ADMIN'), asyncHandler(async (req: AuthRequest, res: Response) => {
  await transaction(async (conn) => {
    await conn.query('UPDATE card_designs SET active=FALSE');
    await conn.query('UPDATE card_designs SET active=TRUE WHERE id=?', [req.params.id]);
  });
  await audit(req, 'CARD_DESIGN_ACTIVATED', 'card_designs', req.params.id);
  res.json({ ok: true });
}));

app.get('/api/admin/qrs/:id/print-card', authenticate('ADMIN'), asyncHandler(async (req: Request, res: Response) => {
  const qr = await one('SELECT * FROM qr_cards WHERE id=?', [req.params.id]);
  if (!qr) return res.status(404).json({ error: 'QR card not found' });
  const profile = qr.active_profile_id ? await one('SELECT * FROM couple_profiles WHERE id=?', [qr.active_profile_id]) : null;
  const design = await one('SELECT * FROM card_designs WHERE active=TRUE ORDER BY id DESC LIMIT 1');
  const config = design?.front_config ? (typeof design.front_config === 'string' ? JSON.parse(design.front_config) : design.front_config) : {};
  const primary = escapeHtml(config.primaryColor || '#5f1d2e');
  const accent = escapeHtml(config.accentColor || '#c94f6d');
  const background = escapeHtml(config.backgroundColor || '#fff8f3');
  const message = escapeHtml(config.message || 'One Story. Two Hearts. Endless Memories.');
  const names = profile ? `${escapeHtml(profile.partner_one_name)} & ${escapeHtml(profile.partner_two_name)}` : 'Couple Names';
  const firstMeeting = profile?.first_meeting_date ? new Date(profile.first_meeting_date).toISOString().slice(0, 10) : 'Not yet registered';
  const issueDate = qr.activated_at ? new Date(qr.activated_at).toISOString().slice(0, 10) : new Date(qr.created_at).toISOString().slice(0, 10);
  const qrPng = qr.qr_image || (qr.qr_image_path && fs.existsSync(qr.qr_image_path) ? fs.readFileSync(qr.qr_image_path) : null);
  const image = qrPng ? `data:image/png;base64,${qrPng.toString('base64')}` : '';
  res.type('html').send(`<!doctype html><html><head><title>LUMA HEARTS ${escapeHtml(qr.card_id)}</title><style>
    @page{size:A4;margin:12mm}body{font-family:Georgia,serif;background:#eee;color:${primary}}.sheet{display:flex;gap:10mm;flex-wrap:wrap}.card{width:85.6mm;height:53.98mm;border-radius:5mm;padding:5mm;box-sizing:border-box;background:linear-gradient(135deg,${background},white);border:1px solid ${accent};position:relative;overflow:hidden}.back{background:linear-gradient(135deg,${primary},${accent});color:white}.brand{font-size:7mm;letter-spacing:.08em}.heart{position:absolute;right:5mm;top:4mm;color:${accent};font-size:9mm}.label{font-size:2.7mm;text-transform:uppercase;letter-spacing:.16em;color:${accent}}.back .label{color:#ffdce5}.names{font-size:6mm;margin:8mm 0 4mm}.meta{position:absolute;bottom:5mm;left:5mm;right:5mm;display:flex;justify-content:space-between;font-size:2.8mm}.qr{width:32mm;height:32mm;background:white;padding:2mm;border-radius:2mm;margin:auto}.center{text-align:center}.message{font-size:4.2mm;margin:3mm 0}.print{margin:20px;padding:10px 20px}@media print{.print{display:none}body{background:white}}
  </style></head><body><button class="print" onclick="print()">Print</button><div class="sheet">
    <div class="card"><div class="brand">LUMA HEARTS</div><div class="heart">♥</div><div class="label">Together Forever</div><div class="names">${names}</div><div>${message}</div><div class="meta"><span>Card ID<br><b>${escapeHtml(qr.card_id)}</b></span><span>Date of Issue<br><b>${issueDate}</b></span><span>First Meeting<br><b>${firstMeeting}</b></span></div></div>
    <div class="card back"><div class="brand">LUMA HEARTS</div><div class="center"><img class="qr" src="${image}"/><div class="message">${message}</div><div class="label">Lifetime Membership • Valid Forever — No Expiration</div></div><div class="meta"><span>${escapeHtml(qr.card_id)}</span><span>Expiry: LIFETIME</span></div></div>
  </div></body></html>`);
}));

app.get('/api/admin/sales-activations', authenticate('ADMIN'), asyncHandler(async (_req: Request, res: Response) => {
  res.json(await query(
    `SELECT h.*,q.card_id,u.username,a.username admin_username FROM activation_history h
     JOIN qr_cards q ON q.id=h.qr_card_id LEFT JOIN users u ON u.id=h.user_id LEFT JOIN admin_users a ON a.id=h.admin_id
     ORDER BY h.created_at DESC LIMIT 500`
  ));
}));

app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  if (error instanceof z.ZodError) return res.status(422).json({ error: 'Validation failed', details: error.issues });
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: `Image exceeds the ${config.maxImageMb} MB limit` });
  }
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Internal server error' });
});

app.listen(config.port, config.host, () => {
  console.log(`LUMA HEARTS API listening on port ${config.port}`);
});

process.on('SIGTERM', async () => { await pool.end(); process.exit(0); });
