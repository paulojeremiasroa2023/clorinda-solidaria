import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const CATEGORIAS_VALIDAS = new Set(['ayuda', 'flete', 'alquiler', 'mascotas', 'salud']);
const usedSigsMem = new Set();

function getSecret() {
  return process.env.ADMIN_PIN || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

function firmarDesafio(a, b, ts, nonce, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${a}:${b}:${ts}:${nonce}`)
    .digest('hex');
}

function compararSeguro(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

export default async function handler(req, res) {
  const secret = getSecret();
  if (!secret) {
    return res.status(500).json({ error: 'Falta configuración de seguridad en el servidor.' });
  }

  // 1) GET: emitir desafío anti-bot firmado de un solo uso
  if (req.method === 'GET') {
    const a = crypto.randomInt(1, 10);
    const b = crypto.randomInt(1, 10);
    const ts = Date.now();
    const nonce = crypto.randomBytes(8).toString('hex');
    const sig = firmarDesafio(a, b, ts, nonce, secret);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ a, b, ts, nonce, sig });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Solicitud inválida' });
  }

  // 2) Honeypot (campo invisible que solo completan bots)
  if (String(body.empresa || '').trim() !== '') {
    return res.status(400).json({ error: 'Solicitud rechazada.' });
  }

  // 3) Verificar cálculo anti-bot firmado
  const { captcha, captchaResp } = body;
  if (!captcha || typeof captcha !== 'object') {
    return res.status(400).json({ error: 'Falta la verificación anti-bots. Reintentá.' });
  }

  const a = Number(captcha.a);
  const b = Number(captcha.b);
  const ts = Number(captcha.ts);
  const nonce = String(captcha.nonce || '');
  const sig = String(captcha.sig || '');

  if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isFinite(ts) || !nonce || !sig) {
    return res.status(400).json({ error: 'Verificación inválida. Recargá el cálculo.' });
  }

  const expectedSig = firmarDesafio(a, b, ts, nonce, secret);
  if (!compararSeguro(sig, expectedSig)) {
    return res.status(400).json({ error: 'Verificación inválida. Recargá el cálculo.' });
  }

  const elapsed = Date.now() - ts;
  if (elapsed < 1800) {
    return res.status(400).json({ error: 'Enviado demasiado rápido. Revisá tus datos e intentá de nuevo.' });
  }
  if (elapsed > 45 * 60 * 1000) {
    return res.status(400).json({ error: 'La verificación venció. Resolvé el nuevo cálculo.' });
  }

  if (Number(String(captchaResp ?? '').trim()) !== a + b) {
    return res.status(400).json({ error: 'El resultado de la suma es incorrecto. Probá de nuevo.' });
  }

  if (usedSigsMem.has(sig)) {
    return res.status(400).json({ error: 'Esta verificación ya se usó. Resolvé el nuevo cálculo.' });
  }

  // 4) Validar campos del pin
  const categoria = String(body.categoria || '').trim();
  const titulo = String(body.titulo || '').trim();
  const descripcion = String(body.descripcion || '').trim();
  const telefono = String(body.telefono || '').trim();
  const telDigits = telefono.replace(/\D/g, '');
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const fotoRaw = body.foto_url ? String(body.foto_url).trim() : '';

  if (!CATEGORIAS_VALIDAS.has(categoria)) {
    return res.status(400).json({ error: 'Categoría inválida.' });
  }
  if (titulo.length < 4 || titulo.length > 140) {
    return res.status(400).json({ error: 'El título debe tener entre 4 y 140 caracteres.' });
  }
  if (descripcion.length < 4 || descripcion.length > 1200) {
    return res.status(400).json({ error: 'Agregá un poco más de detalle en la descripción.' });
  }
  if (telDigits.length < 7 || telDigits.length > 16) {
    return res.status(400).json({ error: 'Ingresá un número de WhatsApp válido.' });
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -26.5 || lat > -24.5 || lng < -59.0 || lng > -56.5) {
    return res.status(400).json({ error: 'La ubicación debe estar dentro de la zona de Clorinda / Formosa.' });
  }

  let foto_url = null;
  if (fotoRaw) {
    if (!/^https:\/\/.{10,500}$/.test(fotoRaw)) {
      return res.status(400).json({ error: 'URL de foto inválida.' });
    }
    foto_url = fotoRaw;
  }

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const ip = getClientIp(req);
  const ipHash = crypto.createHash('sha256').update(`${ip}:${secret}`).digest('hex').slice(0, 32);

  try {
    const hace2Min = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const hace10Min = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const hace15Min = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const hace60Min = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    // 5) Control persistente de un solo uso y límites por IP / teléfono
    const { data: sigUsada, error: rlErr } = await supabase
      .from('rate_limits')
      .select('id')
      .eq('sig', sig)
      .maybeSingle();

    if (!rlErr) {
      if (sigUsada) {
        return res.status(400).json({ error: 'Esta verificación ya se usó. Resolvé el nuevo cálculo.' });
      }

      const [{ count: ip10 }, { count: ip60 }, { count: tel15 }] = await Promise.all([
        supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hace10Min),
        supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hace60Min),
        supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('tel_digits', telDigits).gte('created_at', hace15Min),
      ]);

      if ((ip10 || 0) >= 5 || (ip60 || 0) >= 12) {
        return res.status(429).json({ error: 'Demasiadas publicaciones seguidas desde esta conexión. Esperá unos minutos.' });
      }
      if ((tel15 || 0) >= 2) {
        return res.status(429).json({ error: 'Ya cargaste publicaciones recientes con este WhatsApp. Esperá 15 minutos.' });
      }
    }

    // 6) Frenar duplicados exactos y ráfagas masivas globales
    const [{ count: dupCount }, { count: burstCount }] = await Promise.all([
      supabase.from('puntos_ayuda').select('id', { count: 'exact', head: true }).ilike('titulo', titulo).gte('created_at', hace10Min),
      supabase.from('puntos_ayuda').select('id', { count: 'exact', head: true }).gte('created_at', hace2Min),
    ]);

    if ((dupCount || 0) >= 1) {
      return res.status(409).json({ error: 'Ya existe una publicación idéntica recién cargada.' });
    }
    if ((burstCount || 0) >= 15) {
      return res.status(429).json({ error: 'Hay mucha actividad en este momento. Reintentá en 1 minuto.' });
    }

    // 7) Insertar el único pin válido
    const { data: inserted, error: insertErr } = await supabase
      .from('puntos_ayuda')
      .insert({
        categoria,
        titulo,
        descripcion,
        telefono,
        lat,
        lng,
        foto_url,
      })
      .select('id')
      .single();

    if (insertErr) throw insertErr;

    usedSigsMem.add(sig);
    if (usedSigsMem.size > 500) {
      usedSigsMem.delete(usedSigsMem.values().next().value);
    }

    if (!rlErr) {
      await supabase.from('rate_limits').insert({ ip_hash: ipHash, tel_digits: telDigits, sig });
    }

    return res.status(200).json({ ok: true, id: inserted?.id });
  } catch (err) {
    return res.status(500).json({ error: 'No se pudo guardar la publicación. Reintentá en unos segundos.' });
  }
}
