import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { NextFunction, Request, Response } from 'express';
import { config } from './config';
import { one, query } from './db';

export type ActorType = 'USER' | 'ADMIN';

export interface AuthRequest extends Request {
  actor?: { type: ActorType; id: string; username: string; role?: string };
}

export function uuid() {
  return crypto.randomUUID();
}

export function sha256(value: string) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signToken(actor: { type: ActorType; id: string; username: string }) {
  return jwt.sign(actor, config.jwtSecret, { expiresIn: '7d' });
}

export async function createSession(actor: { type: ActorType; id: string; username: string }, req: Request) {
  const token = signToken(actor);
  await query(
    'INSERT INTO user_sessions (id, actor_type, actor_id, token_hash, ip_address, user_agent, expires_at) VALUES (?,?,?,?,?,?,DATE_ADD(NOW(), INTERVAL 7 DAY))',
    [uuid(), actor.type, actor.id, sha256(token), req.ip || null, String(req.headers['user-agent'] || '').slice(0, 500)]
  );
  return token;
}

export function authenticate(type?: ActorType) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    try {
      const payload = jwt.verify(token, config.jwtSecret) as any;
      if (type && payload.type !== type) return res.status(403).json({ error: 'Insufficient permissions' });
      const session = await one('SELECT id FROM user_sessions WHERE token_hash=? AND revoked_at IS NULL AND expires_at > NOW()', [sha256(token)]);
      if (!session) return res.status(401).json({ error: 'Session expired or revoked' });
      let role: string | undefined;
      if (payload.type === 'USER') {
        const user = await one('SELECT status FROM users WHERE id=?', [payload.id]);
        if (user?.status !== 'ACTIVE') return res.status(403).json({ error: 'Account is not active' });
      } else if (payload.type === 'ADMIN') {
        const admin = await one('SELECT u.status,r.name role FROM admin_users u JOIN admin_roles r ON r.id=u.role_id WHERE u.id=?', [payload.id]);
        if (admin?.status !== 'ACTIVE') return res.status(403).json({ error: 'Admin account is not active' });
        role = admin?.role;
      }
      req.actor = { type: payload.type, id: payload.id, username: payload.username, role };
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }
  };
}

export function requireAdminRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.actor?.type !== 'ADMIN' || !roles.includes(String(req.actor.role || '').toLowerCase())) return res.status(403).json({ error: 'Insufficient admin role permissions' });
    next();
  };
}

export async function audit(req: AuthRequest, action: string, entityType?: string, entityId?: string | string[] | null, metadata: any = null) {
  if (!req.actor || req.actor.type !== 'ADMIN') return;
  await query(
    'INSERT INTO admin_audit_logs (admin_id, action, entity_type, entity_id, metadata, ip_address) VALUES (?,?,?,?,?,?)',
    [req.actor.id, action, entityType || null, entityId || null, metadata ? JSON.stringify(metadata) : null, req.ip || null]
  );
}

export async function securityLog(req: Request, actorType: ActorType | 'ANONYMOUS', actorId: string | null, event: string, metadata: any = null) {
  await query(
    'INSERT INTO security_logs (actor_type, actor_id, event, ip_address, user_agent, metadata) VALUES (?,?,?,?,?,?)',
    [actorType, actorId, event, req.ip || null, String(req.headers['user-agent'] || '').slice(0, 500), metadata ? JSON.stringify(metadata) : null]
  );
}
