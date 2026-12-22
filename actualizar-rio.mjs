const pin = process.argv[2];
if (!pin) {
  console.log('Uso: node actualizar-rio.mjs TU_PIN_ADMIN');
  process.exit(1);
}

const PREFECTURA_URL = 'https://contenidosweb.prefecturanaval.gob.ar/alturas/';
const ADMIN_URL = 'https://www.clorindasolidaria.com.ar/api/admin';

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

function formatFecha(raw) {
  if (!raw) return null;
  const meses = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
    ENE: '01', ABR: '04', AGO: '08', DIC: '12',
  };
  const m = raw.match(/(\d{1,2})\/([A-Z]{3})\/\d{2,4}\s*-\s*(\d{2})(\d{2})/i);
  if (!m) return raw;
  return `${m[1]}/${meses[m[2].toUpperCase()] || m[2]} • ${m[3]}:${m[4]} hs`;
}

const r = await fetch(PREFECTURA_URL, {
  headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36' },
});
if (!r.ok) throw new Error(`Prefectura HTTP ${r.status}`);
const html = await r.text();

const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
const row = rows.find((tr) => /data-label="Puerto:">\s*PILCOMAYO/i.test(tr) || />\s*PILCOMAYO\s*</i.test(tr));
if (!row) throw new Error('No se encontró la fila PILCOMAYO');

const campos = {};
const re = /<t[dh][^>]*data-label="([^"]+)"[^>]*>([\s\S]*?)<\/t[dh]>/gi;
let m;
while ((m = re.exec(row)) !== null) {
  const key = m[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  campos[key] = stripTags(m[2]);
}

const altura = toNum(campos.ultimoregistro);
const alerta = toNum(campos.alerta) ?? 5.35;
const evacuacion = toNum(campos.evacuacion) ?? 6.0;
const estado = campos.estado || '';

let nivel = 'normal';
if (/evac/i.test(estado) || altura >= evacuacion) nivel = 'evacuacion';
else if (/alert/i.test(estado) || altura >= alerta) nivel = 'alerta';

const datos = {
  ok: true,
  puerto: 'Puerto Pilcomayo',
  rio: 'Río Paraguay',
  altura,
  variacion: toNum(campos.variacion),
  periodoHoras: toNum(campos.periodo),
  anterior: toNum(campos.registroanterior),
  alerta,
  evacuacion,
  estado,
  nivel,
  fecha: formatFecha(campos.fechahora),
  url: PREFECTURA_URL,
};

console.log('Leído de Prefectura:', datos);

const up = await fetch(ADMIN_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ pin, action: 'guardar_rio', valor: datos }),
});
const resJson = await up.json();
if (!up.ok) {
  console.error('❌ Error al guardar:', resJson);
  process.exit(1);
}
console.log('✅ Altura del río actualizada en clorindasolidaria.com.ar');
