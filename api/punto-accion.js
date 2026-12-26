import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const memUniques = new Set();
const memEvents = [];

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

function esDuplicado(err) {
  return Boolean(err && (err.code === '23505' || /duplicate/i.test(err.message || '')));
}

function contarMem(tipo, ms, ipHash = null) {
  const corte = Date.now() - ms;
  while (memEvents.length && memEvents[0].ts < Date.now() - 60 * 60 * 1000) {
    memEvents.shift();
  }
  return memEvents.filter(
    (e) => e.tipo === tipo && e.ts >= corte && (ipHash === null || e.ipHash === ipHash)
  ).length;
}

function registrarMem(tipo, ipHash, sig = null) {
  if (sig) {
    if (memUniques.has(sig)) return false;
    memUniques.add(sig);
    if (memUniques.size > 2000) {
      memUniques.delete(memUniques.values().next().value);
    }
  }
  memEvents.push({ tipo, ipHash, ts: Date.now() });
  return true;
}

async function contarEventos(supabase, tipo, ms, ipHash = null) {
  const desde = new Date(Date.now() - ms).toISOString();
  let q = supabase
    .from('rate_limits')
    .select('id', { count: 'exact', head: true })
    .eq('tel_digits', tipo)
    .gte('created_at', desde);

  if (ipHash) q = q.eq('ip_hash', ipHash);

  const { count, error } = await q;
  if (error) {
    if (esTablaInexistente(error)) return contarMem(tipo, ms, ipHash);
    throw error;
  }
  return count || 0;
}

async function registrarEvento(supabase, tipo, ipHash, sig) {
  const { error } = await supabase.from('rate_limits').insert({
    ip_hash: ipHash,
    tel_digits: tipo,
    sig,
  });

  if (!error) return { ok: true, duplicado: false };
  if (esDuplicado(error)) return { ok: false, duplicado: true };
  if (esTablaInexistente(error)) {
    const ok = registrarMem(tipo, ipHash, sig);
    return { ok, duplicado: !ok };
  }
  throw error;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const { action, puntoId, ultimos4 } = req.body || {};
  if (!puntoId) return res.status(400).json({ error: 'Falta puntoId' });

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const ip = getClientIp(req);
  const ipHash = crypto
    .createHash('sha256')
    .update(`${ip}:${getSecret()}`)
    .digest('hex')
    .slice(0, 32);

  try {
    if (action === 'contactar') {
      const recientes = await contarEventos(supabase, 'act:contactar', 10 * 60 * 1000, ipHash);
      if (recientes >= 12) {
        return res.status(429).json({ error: 'Demasiadas acciones seguidas.' });
      }

      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('contactos, estado')
        .eq('id', puntoId)
        .single();
      if (errGet || !row || row.estado === 'resuelto') {
        return res.status(404).json({ error: 'Punto no encontrado' });
      }

      const sig = `ct:${puntoId}:${ipHash}`;
      const reg = await registrarEvento(supabase, 'act:contactar', ipHash, sig);
      if (reg.duplicado) {
        return res.status(200).json({ ok: true, contactos: Number(row.contactos) || 0, repetido: true });
      }

      const nuevo = (Number(row.contactos) || 0) + 1;
      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ contactos: nuevo })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      return res.status(200).json({ ok: true, contactos: nuevo });
    }

    if (action === 'reportar') {
      const recientes = await contarEventos(supabase, 'act:reportar', 60 * 60 * 1000, ipHash);
      if (recientes >= 3) {
        return res.status(429).json({ error: 'Ya enviaste varios reportes recientes. Esperá un momento.' });
      }

      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('reportes, estado')
        .eq('id', puntoId)
        .single();
      if (errGet || !row || row.estado === 'resuelto') {
        return res.status(404).json({ error: 'Punto no encontrado' });
      }

      const sig = `rp:${puntoId}:${ipHash}`;
      const reg = await registrarEvento(supabase, 'act:reportar', ipHash, sig);
      if (reg.duplicado) {
        return res.status(409).json({ error: 'Ya reportaste esta publicación.' });
      }

      const nuevo = (Number(row.reportes) || 0) + 1;
      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ reportes: nuevo })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      return res.status(200).json({ ok: true, reportes: nuevo });
    }

    if (action === 'resolver') {
      const digitos = String(ultimos4 || '').replace(/\D/g, '');
      if (digitos.length !== 4) {
        return res.status(400).json({ error: 'Ingresá los últimos 4 números del WhatsApp publicado.' });
      }

      const [intentosIp, bajasIp, bajasGlobales] = await Promise.all([
        contarEventos(supabase, 'act:resolver_try', 15 * 60 * 1000, ipHash),
        contarEventos(supabase, 'act:resolver_ok', 60 * 60 * 1000, ipHash),
        contarEventos(supabase, 'act:resolver_ok', 30 * 60 * 1000, null),
      ]);

      if (intentosIp >= 5) {
        return res.status(429).json({ error: 'Demasiados intentos seguidos. Esperá 15 minutos.' });
      }
      if (bajasIp >= 2) {
        return res.status(429).json({ error: 'Ya diste de baja publicaciones recientes desde esta conexión.' });
      }
      if (bajasGlobales >= 6) {
        return res.status(429).json({ error: 'Hay demasiadas bajas simultáneas. Reintentá en unos minutos.' });
      }

      await registrarEvento(
        supabase,
        'act:resolver_try',
        ipHash,
        `rtry:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`
      );

      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('telefono, estado')
        .eq('id', puntoId)
        .single();
      if (errGet || !row || row.estado === 'resuelto') {
        return res.status(404).json({ error: 'Punto no encontrado' });
      }

      const telDb = String(row.telefono || '').replace(/\D/g, '');
      if (!telDb.endsWith(digitos)) {
        return res.status(401).json({ error: 'Esos 4 números no coinciden con el WhatsApp de esta publicación.' });
      }

      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ estado: 'resuelto' })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      await registrarEvento(
        supabase,
        'act:resolver_ok',
        ipHash,
        `rok:${puntoId}:${Date.now()}`
      );

      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Acción inválida' });
  } catch (err) {
    return res.status(500).json({ error: 'Error actualizando el punto' });
  }
}
