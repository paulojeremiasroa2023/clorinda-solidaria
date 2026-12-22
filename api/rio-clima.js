import { createClient } from '@supabase/supabase-js';

const CLORINDA_LAT = -25.2847;
const CLORINDA_LON = -57.7186;
const PREFECTURA_URL = 'https://contenidosweb.prefecturanaval.gob.ar/alturas/';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function getSupabase() {
  if (!process.env.VITE_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function fetchWithTimeout(url, options = {}, ms = 5000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function toNum(v) {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function formatFechaPrefectura(raw) {
  if (!raw) return null;
  const meses = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
    ENE: '01', ABR: '04', AGO: '08', DIC: '12',
  };
  const m = raw.match(/(\d{1,2})\/([A-Z]{3})\/\d{2,4}\s*-\s*(\d{2})(\d{2})/i);
  if (!m) return raw;
  const mes = meses[m[2].toUpperCase()] || m[2];
  return `${m[1]}/${mes} • ${m[3]}:${m[4]} hs`;
}

async function getClima() {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${CLORINDA_LAT}&longitude=${CLORINDA_LON}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
    `&hourly=precipitation,precipitation_probability,weather_code` +
    `&daily=precipitation_sum,precipitation_probability_max` +
    `&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=3&past_days=1`;

  const r = await fetchWithTimeout(url, {}, 5000);
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
  const d = await r.json();

  const times = d.hourly?.time || [];
  const precs = d.hourly?.precipitation || [];
  const probs = d.hourly?.precipitation_probability || [];
  const codes = d.hourly?.weather_code || [];

  const nowHour = (d.current?.time || '').slice(0, 13) + ':00';
  let idx = times.indexOf(nowHour);
  if (idx === -1) idx = Math.min(24, Math.max(0, times.length - 1));

  let ult24 = 0;
  for (let i = Math.max(0, idx - 23); i <= idx; i++) ult24 += Number(precs[i] || 0);

  let prox24 = 0;
  let probMax24 = 0;
  let hayTormenta = false;
  for (let i = idx + 1; i <= Math.min(times.length - 1, idx + 24); i++) {
    prox24 += Number(precs[i] || 0);
    probMax24 = Math.max(probMax24, Number(probs[i] || 0));
    if (Number(codes[i] || 0) >= 95) hayTormenta = true;
  }

  const proximasHoras = [];
  for (let i = idx + 1; i <= Math.min(times.length - 1, idx + 12); i++) {
    proximasHoras.push({
      hora: (times[i] || '').slice(11, 16),
      mm: Number(Number(precs[i] || 0).toFixed(1)),
      prob: Number(probs[i] || 0),
      code: Number(codes[i] || 0),
    });
  }

  return {
    ok: true,
    temp: d.current?.temperature_2m ?? null,
    humedad: d.current?.relative_humidity_2m ?? null,
    viento: d.current?.wind_speed_10m ?? null,
    lluviaAhora: Number(Number(d.current?.precipitation || 0).toFixed(1)),
    weatherCode: d.current?.weather_code ?? 0,
    lluviaUlt24h: Number(ult24.toFixed(1)),
    lluviaProx24h: Number(prox24.toFixed(1)),
    probMaxProx24h: Math.round(probMax24),
    hayTormenta,
    proximasHoras,
  };
}

async function getRadar() {
  const r = await fetchWithTimeout('https://api.rainviewer.com/public/weather-maps.json', {}, 4500);
  if (!r.ok) throw new Error(`RainViewer ${r.status}`);
  const d = await r.json();
  const host = d.host || 'https://tilecache.rainviewer.com';
  const past = (d.radar?.past || []).slice(-6).map((f) => ({ time: f.time, path: f.path, tipo: 'pasado' }));
  const nowcast = (d.radar?.nowcast || []).slice(0, 2).map((f) => ({ time: f.time, path: f.path, tipo: 'pronostico' }));
  return { ok: past.length > 0, host, frames: [...past, ...nowcast] };
}

async function getRioPrefectura() {
  const r = await fetchWithTimeout(
    PREFECTURA_URL,
    {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-AR,es;q=0.9',
      },
    },
    6000
  );
  if (!r.ok) throw new Error(`Prefectura HTTP ${r.status}`);
  const html = await r.text();

  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const row = rows.find((tr) => /data-label="Puerto:">\s*PILCOMAYO/i.test(tr) || />\s*PILCOMAYO\s*</i.test(tr));
  if (!row) throw new Error('Fila PILCOMAYO no encontrada');

  const campos = {};
  const re = /<t[dh][^>]*data-label="([^"]+)"[^>]*>([\s\S]*?)<\/t[dh]>/gi;
  let m;
  while ((m = re.exec(row)) !== null) {
    const key = m[1]
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
    campos[key] = stripTags(m[2]);
  }

  const altura = toNum(campos.ultimoregistro);
  if (altura === null) throw new Error('Altura no legible');

  const variacion = toNum(campos.variacion);
  const periodoHoras = toNum(campos.periodo);
  const anterior = toNum(campos.registroanterior);
  const alerta = toNum(campos.alerta) ?? 5.35;
  const evacuacion = toNum(campos.evacuacion) ?? 6.0;
  const estado = campos.estado || '';

  let nivel = 'normal';
  if (/evac/i.test(estado) || altura >= evacuacion) nivel = 'evacuacion';
  else if (/alert/i.test(estado) || altura >= alerta) nivel = 'alerta';

  return {
    ok: true,
    puerto: 'Puerto Pilcomayo',
    rio: 'Río Paraguay',
    altura,
    variacion,
    periodoHoras,
    anterior,
    alerta,
    evacuacion,
    estado,
    nivel,
    fecha: formatFechaPrefectura(campos.fechahora),
    fuente: 'prefectura_vivo',
    url: PREFECTURA_URL,
  };
}

async function getRioSupabase() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('configuracion')
    .select('valor, updated_at')
    .eq('clave', 'rio_pilcomayo')
    .maybeSingle();
  if (error || !data?.valor) return null;
  try {
    const parsed = JSON.parse(data.valor);
    if (!parsed?.ok || typeof parsed.altura !== 'number') return null;
    return { ...parsed, fuente: 'prefectura_guardado', syncedAt: data.updated_at, url: PREFECTURA_URL };
  } catch {
    return null;
  }
}

async function getAlertasSMN() {
  const url = 'https://ws.smn.gob.ar/alerts/type/AL';
  const r = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json', Referer: 'https://www.smn.gob.ar/' } },
    3000
  );
  if (!r.ok) throw new Error(`SMN HTTP ${r.status}`);
  const data = await r.json();
  const list = Array.isArray(data) ? data : [];

  const locales = list
    .filter((item) => {
      const txt = JSON.stringify(item).toLowerCase();
      return txt.includes('pilcomayo') || txt.includes('formosa') || txt.includes('clorinda');
    })
    .slice(0, 3)
    .map((item) => ({
      titulo: item.title || item.event || 'Alerta meteorológica',
      descripcion: (item.description || '').slice(0, 220),
      nivel: item.status || '',
      fecha: item.date || item.hour || '',
    }));

  return { ok: true, alertas: locales, url: 'https://www.smn.gob.ar/alertas' };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');

  try {
    const [climaRes, radarRes, rioLiveRes, rioDbRes, smnRes] = await Promise.allSettled([
      getClima(),
      getRadar(),
      getRioPrefectura(),
      getRioSupabase(),
      getAlertasSMN(),
    ]);

    let rio;
    if (rioLiveRes.status === 'fulfilled' && rioLiveRes.value?.ok) {
      rio = rioLiveRes.value;
      const supabase = getSupabase();
      if (supabase) {
        try {
          await supabase.from('configuracion').upsert(
            { clave: 'rio_pilcomayo', valor: JSON.stringify(rio), updated_at: new Date().toISOString() },
            { onConflict: 'clave' }
          );
        } catch {
          // Si falla el cacheo, devolvemos igual el dato en vivo
        }
      }
    } else if (rioDbRes.status === 'fulfilled' && rioDbRes.value?.ok) {
      rio = rioDbRes.value;
    } else {
      rio = {
        ok: false,
        error: rioLiveRes.reason?.message || 'Sin respuesta de Prefectura',
        url: PREFECTURA_URL,
      };
    }

    res.status(200).json({
      actualizado: new Date().toISOString(),
      clima: climaRes.status === 'fulfilled' ? climaRes.value : { ok: false },
      radar: radarRes.status === 'fulfilled' ? radarRes.value : { ok: false, frames: [] },
      rio,
      smn:
        smnRes.status === 'fulfilled'
          ? smnRes.value
          : { ok: false, alertas: [], url: 'https://www.smn.gob.ar/alertas' },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error interno' });
  }
}
