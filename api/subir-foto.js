import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const memFotos = [];

function getSecret() {
  return process.env.ADMIN_PIN || process.env.SUPABASE_SERVICE_ROLE_KEY || 'clo';
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

function esTablaInexistente(err) {
  return Boolean(err && (err.code === '42P01' || /does not exist|schema cache/i.test(err.message || '')));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const { imageBase64, folder, pin } = req.body || {};
  const carpeta = folder === 'rendiciones' ? 'rendiciones' : 'puntos';

  if (carpeta === 'rendiciones') {
    if (!process.env.ADMIN_PIN || String(pin || '') !== String(process.env.ADMIN_PIN)) {
      return res.status(401).json({ error: 'PIN incorrecto' });
    }
  }

  if (typeof imageBase64 !== 'string') {
    return res.status(400).json({ error: 'Falta la imagen' });
  }

  const match = imageBase64.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Formato de imagen inválido' });
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const contentType = `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`;
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: 'La imagen es demasiado pesada (máx 2MB)' });
  }

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  // Límite anti-spam para fotos públicas de puntos
  if (carpeta === 'puntos') {
    const ipHash = crypto
      .createHash('sha256')
      .update(`${getClientIp(req)}:${getSecret()}`)
      .digest('hex')
      .slice(0, 32);

    const hace10Min = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const hace15Min = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const hace60Min = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const [{ count: ip15, error: errRl }, { count: ip60 }, { count: glob10 }] = await Promise.all([
      supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('tel_digits', 'act:foto').eq('ip_hash', ipHash).gte('created_at', hace15Min),
      supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('tel_digits', 'act:foto').eq('ip_hash', ipHash).gte('created_at', hace60Min),
      supabase.from('rate_limits').select('id', { count: 'exact', head: true }).eq('tel_digits', 'act:foto').gte('created_at', hace10Min),
    ]);

    if (!errRl) {
      if ((ip15 || 0) >= 4 || (ip60 || 0) >= 10) {
        return res.status(429).json({ error: 'Subiste demasiadas fotos seguidas. Esperá unos minutos.' });
      }
      if ((glob10 || 0) >= 20) {
        return res.status(429).json({ error: 'Mucha actividad en este momento. Reintentá subir la foto en unos minutos.' });
      }
      await supabase.from('rate_limits').insert({
        ip_hash: ipHash,
        tel_digits: 'act:foto',
        sig: `foto:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`,
      });
    } else if (esTablaInexistente(errRl)) {
      const ahora = Date.now();
      while (memFotos.length && memFotos[0].ts < ahora - 60 * 60 * 1000) memFotos.shift();
      const hitsIp = memFotos.filter((f) => f.ipHash === ipHash && f.ts >= ahora - 15 * 60 * 1000).length;
      if (hitsIp >= 4) {
        return res.status(429).json({ error: 'Subiste demasiadas fotos seguidas. Esperá unos minutos.' });
      }
      memFotos.push({ ipHash, ts: ahora });
    }
  }

  const filePath = `${carpeta}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  try {
    let { error } = await supabase.storage
      .from('fotos')
      .upload(filePath, buffer, { contentType, upsert: false });

    if (error && /not found|bucket/i.test(error.message || '')) {
      await supabase.storage.createBucket('fotos', { public: true });
      const retry = await supabase.storage
        .from('fotos')
        .upload(filePath, buffer, { contentType, upsert: false });
      error = retry.error;
    }

    if (error) throw error;

    const { data } = supabase.storage.from('fotos').getPublicUrl(filePath);
    return res.status(200).json({ ok: true, url: data.publicUrl });
  } catch (err) {
    return res.status(500).json({ error: 'No se pudo subir la foto' });
  }
}
