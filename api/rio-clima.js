const CLORINDA_LAT = -25.2847;
const CLORINDA_LON = -57.7186;

async function fetchWithTimeout(url, options = {}, ms = 4500) {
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
  for (let i = idx + 1; i <= Math.min(times.length - 1, idx + 24); i++) {
    prox24 += Number(precs[i] || 0);
    probMax24 = Math.max(probMax24, Number(probs[i] || 0));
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
  const url = 'https://contenidosweb.prefecturanaval.gob.ar/alturas/';
  const r = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ClorindaSolidaria/1.0)' } },
    5000
  );
  if (!r.ok) throw new Error(`Prefectura ${r.status}`);
  const html = await r.text();

  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const row = rows.find((tr) => /pilcomayo/i.test(tr));
  if (!row) return { ok: false, url };

  const cells = (row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(stripTags).filter(Boolean);
  const nums = cells
    .map((c) => c.replace(',', '.'))
    .filter((c) => /^\d+(\.\d{1,2})?$/.test(c))
    .map(Number);

  const altura = nums[0] ?? null;
  const estado = cells.find((c) => /(crece|baja|estac|inact)/i.test(c)) || null;
  const fecha = cells.find((c) => /\d{1,2}[/-]\d{1,2}/.test(c) || /\d{1,2}:\d{2}/.test(c)) || null;

  return {
    ok: altura !== null,
    puerto: 'Puerto Pilcomayo',
    rio: 'Río Paraguay',
    altura,
    estado,
    fecha,
    url,
  };
}

async function getAlertasSMN() {
  const url = 'https://ws.smn.gob.ar/alerts/type/AL';
  const r = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 4500);
  if (!r.ok) throw new Error(`SMN ${r.status}`);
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
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  const [climaRes, radarRes, rioRes, smnRes] = await Promise.allSettled([
    getClima(),
    getRadar(),
    getRioPrefectura(),
    getAlertasSMN(),
  ]);

  res.status(200).json({
    actualizado: new Date().toISOString(),
    clima: climaRes.status === 'fulfilled' ? climaRes.value : { ok: false },
    radar: radarRes.status === 'fulfilled' ? radarRes.value : { ok: false, frames: [] },
    rio:
      rioRes.status === 'fulfilled'
        ? rioRes.value
        : { ok: false, url: 'https://contenidosweb.prefecturanaval.gob.ar/alturas/' },
    smn:
      smnRes.status === 'fulfilled'
        ? smnRes.value
        : { ok: false, alertas: [], url: 'https://www.smn.gob.ar/alertas' },
  });
}
