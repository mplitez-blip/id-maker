import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import {
  getCookieName,
  signSessionToken,
  timingSafeEqualStrings,
  verifySessionToken,
  type SessionPayload,
} from './auth';
import { BUILTIN_SAMPLE_TEMPLATES } from './sampleTemplatesSeed';
import type { IdTemplate } from '../src/types/template';

type Bindings = {
  DB: D1Database;
  ASSETS_BUCKET: R2Bucket;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  APP_NAME?: string;
};

type Variables = {
  session: SessionPayload | null;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

function getSessionSecret(env: Bindings): string | null {
  return env.SESSION_SECRET || null;
}

function getAdminPassword(env: Bindings): string | null {
  return env.ADMIN_PASSWORD || null;
}

// Attach verified session to context
app.use('/api/*', async (c, next) => {
  const secret = getSessionSecret(c.env);
  const token = getCookie(c, getCookieName());
  if (token && secret) {
    const payload = await verifySessionToken(token, secret);
    c.set('session', payload);
  } else {
    c.set('session', null);
  }
  await next();
});

app.get('/api/health', (c) => c.json({ ok: true, app: c.env.APP_NAME ?? 'DepEd ID Maker' }));

app.get('/api/auth/me', (c) => {
  const session = c.get('session');
  if (!session) {
    return c.json({ authenticated: false });
  }
  return c.json({
    authenticated: true,
    role: session.role,
    sessionCode: session.sessionCode,
    schoolYear: session.schoolYear,
  });
});

app.post('/api/auth/admin-login', async (c) => {
  const adminPassword = getAdminPassword(c.env);
  const secret = getSessionSecret(c.env);
  if (!adminPassword || !secret) {
    return c.json({ error: 'Server secrets not configured. Set ADMIN_PASSWORD and SESSION_SECRET.' }, 503);
  }

  const body = await c.req.json<{ password?: string }>().catch(() => ({} as { password?: string }));
  const password = body.password ?? '';
  const valid = await timingSafeEqualStrings(password, adminPassword);
  if (!valid) {
    return c.json({ error: 'Invalid admin password' }, 401);
  }

  const payload: SessionPayload = {
    role: 'admin',
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const token = await signSessionToken(payload, secret);
  setCookie(c, getCookieName(), token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 12,
    secure: c.req.url.startsWith('https://'),
  });

  return c.json({ ok: true, role: 'admin' });
});

app.post('/api/auth/teacher-session', async (c) => {
  const secret = getSessionSecret(c.env);
  if (!secret) {
    return c.json({ error: 'Server SESSION_SECRET not configured.' }, 503);
  }

  const body = await c.req.json<{ code?: string }>().catch(() => ({} as { code?: string }));
  const code = (body.code ?? '').trim().toUpperCase();
  if (!code) {
    return c.json({ error: 'Session code is required' }, 400);
  }

  const row = await c.env.DB.prepare(
    'SELECT code, label, school_year, is_active, expires_at FROM session_codes WHERE code = ?'
  )
    .bind(code)
    .first<{
      code: string;
      label: string;
      school_year: string;
      is_active: number;
      expires_at: string | null;
    }>();

  if (!row || row.is_active !== 1) {
    return c.json({ error: 'Invalid or inactive session code' }, 401);
  }
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'This session code has expired' }, 401);
  }

  const payload: SessionPayload = {
    role: 'teacher',
    sessionCode: row.code,
    schoolYear: row.school_year,
    exp: Date.now() + 1000 * 60 * 60 * 8, // 8 hours
  };
  const token = await signSessionToken(payload, secret);
  setCookie(c, getCookieName(), token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 8,
    secure: c.req.url.startsWith('https://'),
  });

  return c.json({
    ok: true,
    role: 'teacher',
    sessionCode: row.code,
    schoolYear: row.school_year,
    label: row.label,
  });
});

app.post('/api/auth/logout', (c) => {
  deleteCookie(c, getCookieName(), { path: '/' });
  return c.json({ ok: true });
});

async function ensureSampleTemplatesSeeded(db: D1Database) {
  const countRow = await db.prepare('SELECT COUNT(*) as cnt FROM templates').first<{ cnt: number }>();
  if ((countRow?.cnt ?? 0) > 0) return;

  for (const tpl of BUILTIN_SAMPLE_TEMPLATES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO templates (id, name, description, orientation, width_mm, height_mm, front_json, back_json, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tpl.id,
        tpl.name,
        tpl.description,
        tpl.orientation,
        tpl.widthMm,
        tpl.heightMm,
        JSON.stringify(tpl.front),
        JSON.stringify(tpl.back),
        tpl.isSample ? 1 : 0
      )
      .run();
  }
}

app.get('/api/templates', async (c) => {
  const session = c.get('session');
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  await ensureSampleTemplatesSeeded(c.env.DB);

  const { results } = await c.env.DB.prepare(
    'SELECT id, name, description, orientation, width_mm, height_mm, front_json, back_json, is_sample, created_at, updated_at FROM templates ORDER BY is_sample DESC, updated_at DESC'
  ).all<{
    id: string;
    name: string;
    description: string;
    orientation: 'portrait' | 'landscape';
    width_mm: number;
    height_mm: number;
    front_json: string;
    back_json: string;
    is_sample: number;
    created_at: string;
    updated_at: string;
  }>();

  const templates: IdTemplate[] = results.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    orientation: r.orientation,
    widthMm: r.width_mm,
    heightMm: r.height_mm,
    front: JSON.parse(r.front_json),
    back: JSON.parse(r.back_json),
    isSample: r.is_sample === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return c.json({ templates });
});

app.post('/api/templates', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }

  const tpl = await c.req.json<IdTemplate>();
  const id = tpl.id || crypto.randomUUID();

  await c.env.DB.prepare(
    `INSERT INTO templates (id, name, description, orientation, width_mm, height_mm, front_json, back_json, is_sample, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       orientation = excluded.orientation,
       width_mm = excluded.width_mm,
       height_mm = excluded.height_mm,
       front_json = excluded.front_json,
       back_json = excluded.back_json,
       updated_at = datetime('now')`
  )
    .bind(
      id,
      tpl.name,
      tpl.description ?? '',
      tpl.orientation,
      tpl.widthMm,
      tpl.heightMm,
      JSON.stringify(tpl.front),
      JSON.stringify(tpl.back),
      tpl.isSample ? 1 : 0
    )
    .run();

  return c.json({ ok: true, id });
});

app.delete('/api/templates/:id', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM templates WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// Session code management (Admin only)
app.get('/api/session-codes', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  const { results } = await c.env.DB.prepare(
    'SELECT code, label, school_year, is_active, expires_at, created_at FROM session_codes ORDER BY created_at DESC'
  ).all<{
    code: string;
    label: string;
    school_year: string;
    is_active: number;
    expires_at: string | null;
    created_at: string;
  }>();

  return c.json({
    codes: results.map((r) => ({
      code: r.code,
      label: r.label,
      schoolYear: r.school_year,
      isActive: r.is_active === 1,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/session-codes', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  const body = await c.req.json<{ code?: string; label: string; schoolYear?: string; expiresAt?: string | null }>();
  const code = (body.code?.trim() || `DEPED-${crypto.randomUUID().slice(0, 6)}`).toUpperCase();
  const label = body.label?.trim() || 'Teacher Session';
  const schoolYear = body.schoolYear?.trim() || '2026-2027';

  await c.env.DB.prepare(
    'INSERT INTO session_codes (code, label, school_year, is_active, expires_at) VALUES (?, ?, ?, 1, ?)'
  )
    .bind(code, label, schoolYear, body.expiresAt ?? null)
    .run();

  return c.json({ ok: true, code });
});

app.patch('/api/session-codes/:code', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  const code = c.req.param('code').toUpperCase();
  const body = await c.req.json<{ isActive: boolean }>();
  await c.env.DB.prepare('UPDATE session_codes SET is_active = ? WHERE code = ?')
    .bind(body.isActive ? 1 : 0, code)
    .run();
  return c.json({ ok: true });
});

app.delete('/api/session-codes/:code', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  const code = c.req.param('code').toUpperCase();
  await c.env.DB.prepare('DELETE FROM session_codes WHERE code = ?').bind(code).run();
  return c.json({ ok: true });
});

// Template Asset upload/download (R2 - private, gated by session)
app.post('/api/assets', async (c) => {
  const session = c.get('session');
  if (!session || session.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }

  const formData = await c.req.formData();
  const file = formData.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'Missing file' }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return c.json({ error: 'File too large (max 5 MB)' }, 400);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const r2Key = `templates/${crypto.randomUUID()}.${ext}`;

  await c.env.ASSETS_BUCKET.put(r2Key, file.stream(), {
    httpMetadata: { contentType: file.type || 'image/png' },
  });

  return c.json({ ok: true, r2Key });
});

app.get('/api/assets/*', async (c) => {
  const session = c.get('session');
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const key = c.req.path.replace(/^\/api\/assets\//, '');
  if (!key || key.includes('..')) {
    return c.json({ error: 'Invalid asset key' }, 400);
  }

  const obj = await c.env.ASSETS_BUCKET.get(key);
  if (!obj) return c.json({ error: 'Not found' }, 404);

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'private, max-age=3600');
  return new Response(obj.body, { headers });
});

export default app;
