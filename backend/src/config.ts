import dotenv from 'dotenv';

dotenv.config();

export const config = {
  mysqlUrl: process.env.MYSQL_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'development-only-change-me',
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '0.0.0.0',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  publicAppUrl: process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000',
  maxImageMb: Number(process.env.MAX_IMAGE_MB || 10),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'LUMA HEARTS <no-reply@localhost>',
  },
};

if (!config.mysqlUrl) throw new Error('MYSQL_URL is required');
if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'development-only-change-me') {
  throw new Error('JWT_SECRET must be configured in production');
}
