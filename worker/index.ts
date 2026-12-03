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
  await ensureSampleTemplatesSeeded(c.env.DB);

  const { results } = await c.env.DB.prepare(
    `SELECT id, name, description, orientation, width_mm, height_mm, front_json, back_json, is_sample, created_at, updated_at
     FROM templates
     ORDER BY CASE WHEN id = 'default-bnhs-green-portrait' THEN 0 ELSE 1 END, is_sample DESC, updated_at DESC`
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

// Template Asset upload/download (R2)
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
  const key = c.req.path.replace(/^\/api\/assets\//, '');
  if (!key || key.includes('..')) {
    return c.json({ error: 'Invalid asset key' }, 400);
  }

  const obj = await c.env.ASSETS_BUCKET.get(key);
  if (!obj) return c.json({ error: 'Not found' }, 404);

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=3600');
  return new Response(obj.body, { headers });
});

export default app;
