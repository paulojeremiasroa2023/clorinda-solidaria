import { useEffect, useState } from 'react';

const CLORINDA_CENTER = { lat: -25.2914, lng: -57.7186 };

function trazarRectRedondeado(ctx, x, y, w, h, r) {
  const radio = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radio, y);
  ctx.arcTo(x + w, y, x + w, y + h, radio);
  ctx.arcTo(x + w, y + h, x, y + h, radio);
  ctx.arcTo(x, y + h, x, y, radio);
  ctx.arcTo(x, y, x + w, y, radio);
  ctx.closePath();
}

function latLngToTile(lat, lng, z) {
  const n = 2 ** z;
  const tx = ((lng + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const ty = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { tx, ty };
}

async function cargarImagenCors(url) {
  const resp = await fetch(url, { mode: 'cors' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objUrl);
      reject(err);
    };
    img.src = objUrl;
  });
}

async function cargarTileMapa(z, x, y) {
  const urls = [
    `https://a.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}@2x.png`,
    `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  ];
  for (const u of urls) {
    try {
      return await cargarImagenCors(u);
    } catch {
      // probar siguiente servidor
    }
  }
  return null;
}

async function obtenerAlturaRio() {
  try {
    const resp = await fetch('/api/rio-clima');
    if (!resp.ok) return null;
    const d = await resp.json();
    const val =
      d?.rio?.altura ??
      d?.rio?.nivel ??
      d?.altura ??
      d?.nivel ??
      d?.pilcomayo?.altura ??
      null;
    const num = Number(String(val ?? '').replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0 || num > 25) return null;
    return num.toFixed(2).replace('.', ',');
  } catch {
    return null;
  }
}

async function dibujarMapaReal(ctx, x, y, w, h, puntos, categorias, alturaRio) {
  ctx.save();
  trazarRectRedondeado(ctx, x, y, w, h, 34);
  ctx.clip();

  // Fondo por si algún tile demora o falla
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(x, y, w, h);

  const z = 13;
  const tileDrawSize = 360;
  const center = latLngToTile(CLORINDA_CENTER.lat, CLORINDA_CENTER.lng, z);
  const cx = x + w / 2;
  const cy = y + h / 2;

  const minTx = Math.floor(center.tx - (w / 2) / tileDrawSize);
  const maxTx = Math.floor(center.tx + (w / 2) / tileDrawSize);
  const minTy = Math.floor(center.ty - (h / 2) / tileDrawSize);
  const maxTy = Math.floor(center.ty + (h / 2) / tileDrawSize);

  const tareas = [];
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      tareas.push(
        cargarTileMapa(z, tx, ty).then((img) => ({ img, tx, ty }))
      );
    }
  }

  const resultados = await Promise.all(tareas);
  for (const { img, tx, ty } of resultados) {
    if (!img) continue;
    const dx = cx + (tx - center.tx) * tileDrawSize;
    const dy = cy + (ty - center.ty) * tileDrawSize;
    ctx.drawImage(img, dx, dy, tileDrawSize + 0.5, tileDrawSize + 0.5);
  }

  // Viñeta suave arriba y abajo para destacar badges
  const topFade = ctx.createLinearGradient(0, y, 0, y + 100);
  topFade.addColorStop(0, 'rgba(15, 23, 42, 0.38)');
  topFade.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(x, y, w, 100);

  // Dibujar pines activos (SOS arriba de todo)
  const lista = Array.isArray(puntos) ? [...puntos] : [];
  lista.sort((a, b) => (a.categoria === 'ayuda' ? 1 : 0) - (b.categoria === 'ayuda' ? 1 : 0));

  for (const p of lista) {
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const pt = latLngToTile(lat, lng, z);
    const px = cx + (pt.tx - center.tx) * tileDrawSize;
    const py = cy + (pt.ty - center.ty) * tileDrawSize;

    if (px < x + 16 || px > x + w - 16 || py < y + 16 || py > y + h - 16) continue;

    const cat = categorias?.[p.categoria] || categorias?.ayuda || { color: '#dc2626', emoji: '📍' };

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.arc(px, py, 21, 0, Math.PI * 2);
    ctx.fillStyle = cat.color || '#dc2626';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '20px system-ui, -apple-system, sans-serif';
    ctx.fillText(cat.emoji || '📍', px, py + 1);
  }

  ctx.textBaseline = 'alphabetic';

  // Etiqueta superior izquierda sobre el mapa
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const labelMapa = `🗺️ Mapa en vivo • Clorinda (${lista.length} puntos)`;
  ctx.font = `800 24px ${FONT}`;
  const pillW = Math.min(w - 36, ctx.measureText(labelMapa).width + 38);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  trazarRectRedondeado(ctx, x + 18, y + 18, pillW, 48, 24);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(labelMapa, x + 37, y + 50);

  // Etiqueta de altura del río si está disponible
  if (alturaRio) {
    const labelRio = `🌊 Río: ${alturaRio} m`;
    ctx.font = `800 24px ${FONT}`;
    const rioW = ctx.measureText(labelRio).width + 36;
    ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
    trazarRectRedondeado(ctx, x + w - rioW - 18, y + 18, rioW, 48, 24);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(labelRio, x + w - rioW / 2 - 18, y + 50);
  }

  ctx.restore();

  // Borde exterior del mapa
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 5;
  trazarRectRedondeado(ctx, x, y, w, h, 34);
  ctx.stroke();
}

async function generarPlacaPagina(puntos, categorias, totalDonado, rendicionesCount) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Fondo degradado oscuro
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a1628');
  bg.addColorStop(0.5, '#0f2342');
  bg.addColorStop(1, '#07101f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Halo celeste sutil arriba
  const glow = ctx.createRadialGradient(W / 2, 200, 30, W / 2, 200, 680);
  glow.addColorStop(0, 'rgba(14, 165, 233, 0.32)');
  glow.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 900);

  // Encabezado (zona segura para historias IG)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 56px ${FONT}`;
  ctx.fillText('🌊 CLORINDA SOLIDARIA', W / 2, 185);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = `700 28px ${FONT}`;
  ctx.fillText('MAPA VECINAL DE AYUDA • EMERGENCIA HÍDRICA', W / 2, 232);

  // Consultar altura del río en paralelo
  const alturaRio = await obtenerAlturaRio();

  // Tarjetas de datos en vivo
  const padX = 64;
  const contentW = W - padX * 2;
  const statsY = 266;
  const statsH = 92;
  const gap = 16;
  const colW = (contentW - gap) / 2;

  const stats = [
    {
      valor: `${Array.isArray(puntos) ? puntos.length : 0} puntos activos`,
      label: 'Pedidos y ayudas en el mapa',
      bg: 'rgba(30, 58, 138, 0.55)',
      border: 'rgba(96, 165, 250, 0.55)',
      color: '#ffffff',
    },
    {
      valor: `$${Number(totalDonado || 0).toLocaleString('es-AR')}`,
      label:
        rendicionesCount > 0
          ? `Recaudado • ${rendicionesCount} rendiciones`
          : 'Recaudado transparente',
      bg: 'rgba(6, 78, 59, 0.62)',
      border: 'rgba(52, 211, 153, 0.55)',
      color: '#a7f3d0',
    },
  ];

  stats.forEach((s, i) => {
    const sx = padX + i * (colW + gap);
    ctx.fillStyle = s.bg;
    trazarRectRedondeado(ctx, sx, statsY, colW, statsH, 24);
    ctx.fill();
    ctx.strokeStyle = s.border;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = s.color;
    ctx.font = `900 34px ${FONT}`;
    ctx.fillText(s.valor, sx + colW / 2, statsY + 46);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 21px ${FONT}`;
    ctx.fillText(s.label, sx + colW / 2, statsY + 76);
  });

  // Mapa real con pines activos
  const mapY = 382;
  const mapH = 515;
  await dibujarMapaReal(ctx, padX, mapY, contentW, mapH, puntos, categorias, alturaRio);

  // Tarjeta blanca con todo lo que tiene la página
  const cardY = mapY + mapH + 30;
  const cardH = 600;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#ffffff';
  trazarRectRedondeado(ctx, padX, cardY, contentW, cardH, 40);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 36px ${FONT}`;
  ctx.fillText('¿Qué podés hacer en la web?', padX + 42, cardY + 68);

  ctx.fillStyle = '#475569';
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText('Sumá tu necesidad o ayudá a un vecino en 1 toque:', padX + 42, cardY + 105);

  const items = [
    {
      emoji: '🆘',
      bg: '#fee2e2',
      titulo: 'Pedir u ofrecer ayuda en el mapa',
      desc: 'Fletes, alquileres / techo, mascotas y salud / acopio',
    },
    {
      emoji: '🌊',
      bg: '#e0f2fe',
      titulo: 'Altura del río en vivo y mapa de agua',
      desc: 'Zonas altas, lluvia y riesgo orientativo de defensa',
    },
    {
      emoji: '📲',
      bg: '#f3e8ff',
      titulo: 'Compartí casos en WhatsApp e Instagram',
      desc: 'Cada publicación arma su propia placa para difundir',
    },
    {
      emoji: '💙',
      bg: '#dcfce7',
      titulo: 'Donaciones y rendición transparente',
      desc: 'Mercado Pago, Alias closolidaria, PayPal y USDT',
    },
  ];

  let rowY = cardY + 136;
  const rowH = 108;

  for (const item of items) {
    ctx.fillStyle = '#f8fafc';
    trazarRectRedondeado(ctx, padX + 36, rowY, contentW - 72, 94, 24);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Ícono
    ctx.fillStyle = item.bg;
    trazarRectRedondeado(ctx, padX + 52, rowY + 14, 66, 66, 18);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '34px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.emoji, padX + 85, rowY + 49);
    ctx.textBaseline = 'alphabetic';

    // Textos
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText(item.titulo, padX + 138, rowY + 43);

    ctx.fillStyle = '#475569';
    ctx.font = `500 23px ${FONT}`;
    ctx.fillText(item.desc, padX + 138, rowY + 75);

    rowY += rowH;
  }

  // Pie CTA
  const ctaY = cardY + cardH + 40;
  const ctaW = 790;
  const ctaX = (W - ctaW) / 2;

  const ctaGrad = ctx.createLinearGradient(ctaX, ctaY, ctaX + ctaW, ctaY);
  ctaGrad.addColorStop(0, '#0284c7');
  ctaGrad.addColorStop(1, '#10b981');
  ctx.fillStyle = ctaGrad;
  trazarRectRedondeado(ctx, ctaX, ctaY, ctaW, 96, 48);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillText('🌐 clorindasolidaria.com.ar', W / 2, ctaY + 63);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 28px ${FONT}`;
  ctx.fillText('Compartí esta historia para que llegue a más vecinos 🤝', W / 2, ctaY + 146);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 21px ${FONT}`;
  ctx.fillText('Mapa orientativo entre vecinos • No reemplaza avisos oficiales de Defensa Civil', W / 2, ctaY + 186);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('No se pudo generar la imagen'));
        else resolve(blob);
      },
      'image/png',
      0.95
    );
  });
}

export default function ModalCompartirMapa({
  abierto,
  onClose,
  puntos,
  categorias,
  totalDonado,
  rendicionesCount,
  onCompartirWhatsApp,
}) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [blobImg, setBlobImg] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    let cancelado = false;
    let urlCreada = '';

    setCargando(true);
    setError('');
    setCopiado(false);
    setBlobImg(null);
    setPreviewUrl('');

    generarPlacaPagina(puntos, categorias, totalDonado, rendicionesCount)
      .then((blob) => {
        if (cancelado) return;
        urlCreada = URL.createObjectURL(blob);
        setBlobImg(blob);
        setPreviewUrl(urlCreada);
      })
      .catch(() => {
        if (!cancelado) setError('No se pudo armar la placa en este momento.');
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });

    return () => {
      cancelado = true;
      if (urlCreada) URL.revokeObjectURL(urlCreada);
    };
  }, [abierto, puntos, categorias, totalDonado, rendicionesCount]);

  if (!abierto) return null;

  const urlSitio = window.location.origin;

  const descargarImagen = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = 'clorinda-solidaria-historia.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const compartirHistoriaIG = async () => {
    if (!blobImg) return;
    const archivo = new File([blobImg], 'clorinda-solidaria-historia.png', {
      type: 'image/png',
    });

    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try {
        await navigator.share({
          files: [archivo],
          title: 'Clorinda Solidaria — Mapa de ayuda vecinal',
          text: `🌊 Entrá al mapa solidario de Clorinda para pedir u ofrecer ayuda, ver el río en vivo o colaborar: ${urlSitio}`,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    descargarImagen();
    alert('Imagen guardada en tu celular. Abrí Instagram → Tu historia y elegila desde tu galería.');
  };

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(urlSitio);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = urlSitio;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 z-[2500] flex items-center justify-center p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-sm max-h-[92dvh] overflow-y-auto shadow-2xl p-3.5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900">📲 Compartir Clorinda Solidaria</h3>
            <p className="text-[11px] text-slate-500">Placa 9:16 con el mapa en vivo o envío por WhatsApp</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 font-bold px-2 py-1 text-base"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        <div className="bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[50dvh]">
          {cargando ? (
            <p className="text-xs font-semibold text-slate-300 py-16">Armando placa con el mapa en vivo...</p>
          ) : error ? (
            <p className="text-xs font-semibold text-amber-300 p-4 text-center">{error}</p>
          ) : (
            previewUrl && (
              <img
                src={previewUrl}
                alt="Vista previa historia de Clorinda Solidaria"
                className="max-h-[50dvh] w-auto object-contain"
              />
            )
          )}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={!blobImg || cargando}
            onClick={compartirHistoriaIG}
            className="w-full bg-gradient-to-r from-fuchsia-600 via-pink-600 to-amber-500 disabled:opacity-50 text-white font-bold py-2.5 px-3 rounded-xl text-xs shadow-sm"
          >
            📸 Compartir en Historia de Instagram
          </button>

          <button
            type="button"
            onClick={onCompartirWhatsApp}
            className="w-full bg-emerald-600 text-white font-bold py-2.5 px-3 rounded-xl text-xs shadow-sm"
          >
            💬 Enviar mensaje por WhatsApp
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!previewUrl || cargando}
              onClick={descargarImagen}
              className="bg-slate-900 disabled:opacity-50 text-white font-bold py-2 px-2 rounded-xl text-xs"
            >
              ⬇️ Guardar imagen
            </button>
            <button
              type="button"
              onClick={copiarLink}
              className="bg-slate-100 border border-slate-200 text-slate-800 font-bold py-2 px-2 rounded-xl text-xs"
            >
              {copiado ? '✅ ¡Link copiado!' : '🔗 Copiar link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
