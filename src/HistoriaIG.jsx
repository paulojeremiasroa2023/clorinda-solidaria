import { useEffect, useState } from 'react';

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

function dividirLineas(ctx, texto, maxWidth, maxLines) {
  const limpio = String(texto || '').replace(/\r/g, '').trim();
  if (!limpio) return [];

  const lineas = [];
  const parrafos = limpio.split('\n');

  for (const parrafo of parrafos) {
    const palabras = parrafo.trim().split(/\s+/).filter(Boolean);
    if (palabras.length === 0) continue;

    let actual = '';
    for (const palabra of palabras) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (ctx.measureText(prueba).width <= maxWidth) {
        actual = prueba;
      } else {
        if (actual) {
          lineas.push(actual);
          if (lineas.length >= maxLines) break;
        }
        if (ctx.measureText(palabra).width > maxWidth) {
          let trozo = '';
          for (const ch of palabra) {
            if (ctx.measureText(trozo + ch).width > maxWidth - 20) break;
            trozo += ch;
          }
          actual = trozo;
        } else {
          actual = palabra;
        }
      }
    }
    if (lineas.length >= maxLines) break;
    if (actual) {
      lineas.push(actual);
      if (lineas.length >= maxLines) break;
    }
  }

  if (lineas.length > maxLines) lineas.length = maxLines;

  // Si sobró texto, agregar puntos suspensivos en la última línea
  const textoUnido = lineas.join(' ').length;
  const originalPlano = limpio.replace(/\s+/g, ' ').length;
  if (lineas.length === maxLines && textoUnido < originalPlano) {
    let ult = lineas[maxLines - 1];
    while (ult.length > 3 && ctx.measureText(`${ult}…`).width > maxWidth) {
      ult = ult.slice(0, -1);
    }
    lineas[maxLines - 1] = `${ult.trimEnd()}…`;
  }

  return lineas;
}

async function cargarFotoCors(url) {
  const resp = await fetch(url, { mode: 'cors', cache: 'no-store' });
  if (!resp.ok) throw new Error('No se pudo cargar la foto');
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

function dibujarFotoCover(ctx, img, x, y, w, h, radius) {
  ctx.save();
  trazarRectRedondeado(ctx, x, y, w, h, radius);
  ctx.clip();

  // Fondo difuminado suave para rellenar los bordes si la foto es vertical
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, w, h);

  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }

  ctx.save();
  ctx.filter = 'blur(18px)';
  ctx.drawImage(img, sx, sy, sw, sh, x - 20, y - 20, w + 40, h + 40);
  ctx.restore();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.fillRect(x, y, w, h);

  // Foto completa centrada sin recortar
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);

  ctx.restore();
}

async function generarPlacaHistoria(punto, cat, fechaTexto) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const colorCat = cat?.color || '#dc2626';

  // Fondo oscuro degradado
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1324');
  bg.addColorStop(0.5, '#111d36');
  bg.addColorStop(1, '#080e1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Halo de color sutil arriba
  const glow = ctx.createRadialGradient(W / 2, 220, 40, W / 2, 220, 680);
  glow.addColorStop(0, `${colorCat}55`);
  glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 920);

  // Encabezado de marca (en zona segura de historias)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 50px ${FONT}`;
  ctx.fillText('🌊 CLORINDA SOLIDARIA', W / 2, 185);

  ctx.fillStyle = '#93c5fd';
  ctx.font = `700 28px ${FONT}`;
  ctx.fillText('RED DE AYUDA VECINAL • COMPARTÍ PARA AYUDAR', W / 2, 232);

  // Intentar cargar foto si el pin tiene una
  let fotoImg = null;
  if (punto.foto_url) {
    try {
      fotoImg = await cargarFotoCors(punto.foto_url);
    } catch {
      fotoImg = null;
    }
  }

  // Tarjeta blanca principal
  const cardX = 64;
  const cardY = 278;
  const cardW = W - 128;
  const cardH = 1270;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 45;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#ffffff';
  trazarRectRedondeado(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.fill();
  ctx.restore();

  // Franja superior de color dentro de la tarjeta
  ctx.save();
  trazarRectRedondeado(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.clip();
  ctx.fillStyle = colorCat;
  ctx.fillRect(cardX, cardY, cardW, 20);
  ctx.restore();

  const innerX = cardX + 46;
  const innerW = cardW - 92;

  // Pill de categoría + fecha
  const badgeText = `${cat?.emoji || '📍'} ${(cat?.label || 'Ayuda').toUpperCase()}`;
  ctx.font = `800 30px ${FONT}`;
  const badgeW = Math.min(innerW, ctx.measureText(badgeText).width + 58);
  const badgeY = cardY + 52;
  ctx.fillStyle = colorCat;
  trazarRectRedondeado(ctx, innerX, badgeY, badgeW, 60, 30);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(badgeText, innerX + 29, badgeY + 41);

  if (fechaTexto) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText(`🕒 ${fechaTexto}`, cardX + cardW - 46, badgeY + 39);
  }

  // Espacio reservado abajo para el contacto
  const telLimpio = String(punto.telefono || '').trim();
  const boxContactoH = 166;
  const boxContactoY = cardY + cardH - boxContactoH - 42;

  let cursorY = badgeY + 90;

  // Foto si existe
  if (fotoImg) {
    const fotoH = 500;
    dibujarFotoCover(ctx, fotoImg, innerX, cursorY, innerW, fotoH, 28);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    trazarRectRedondeado(ctx, innerX, cursorY, innerW, fotoH, 28);
    ctx.stroke();
    cursorY += fotoH + 54;
  } else {
    cursorY += 36;
  }

  // Título
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  const titleSize = fotoImg ? 46 : 58;
  const titleLH = fotoImg ? 56 : 70;
  ctx.font = `800 ${titleSize}px ${FONT}`;
  const lineasTitulo = dividirLineas(ctx, punto.titulo, innerW, fotoImg ? 3 : 4);
  for (const linea of lineasTitulo) {
    ctx.fillText(linea, innerX, cursorY);
    cursorY += titleLH;
  }

  // Separador suave
  cursorY += 8;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(innerX, cursorY, innerW, 3);
  cursorY += 44;

  // Descripción adaptada al espacio libre
  const descSize = fotoImg ? 33 : 40;
  const descLH = fotoImg ? 45 : 54;
  const espacioDisp = Math.max(0, boxContactoY - 30 - cursorY);
  const maxDescLines = Math.max(2, Math.floor(espacioDisp / descLH));

  ctx.fillStyle = '#334155';
  ctx.font = `500 ${descSize}px ${FONT}`;
  const lineasDesc = dividirLineas(ctx, punto.descripcion, innerW, maxDescLines);
  for (const linea of lineasDesc) {
    if (cursorY > boxContactoY - 26) break;
    ctx.fillText(linea, innerX, cursorY);
    cursorY += descLH;
  }

  // Recuadro de contacto bien visible
  if (telLimpio) {
    ctx.fillStyle = '#ecfdf5';
    trazarRectRedondeado(ctx, innerX, boxContactoY, innerW, boxContactoH, 28);
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#047857';
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText('💬 CONTACTO / WHATSAPP', W / 2, boxContactoY + 54);

    ctx.fillStyle = '#064e3b';
    ctx.font = `900 54px ${FONT}`;
    ctx.fillText(telLimpio, W / 2, boxContactoY + 124);
  } else {
    ctx.fillStyle = '#eff6ff';
    trazarRectRedondeado(ctx, innerX, boxContactoY, innerW, boxContactoH, 28);
    ctx.fill();
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1d4ed8';
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText('📍 Ver ubicación y detalles en el mapa', W / 2, boxContactoY + 96);
  }

  // Pie con dominio bien legible
  const pillY = 1596;
  const pillW = 760;
  const pillX = (W - pillW) / 2;
  ctx.fillStyle = '#0ea5e9';
  trazarRectRedondeado(ctx, pillX, pillY, pillW, 92, 46);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText('📍 clorindasolidaria.com.ar', W / 2, pillY + 60);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 28px ${FONT}`;
  ctx.fillText('Subí esta placa a tu historia para que llegue a más vecinos 🤝', W / 2, 1742);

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

export default function ModalHistoriaIG({ punto, categorias, formatearFechaHora, linkParam = 'punto', onClose }) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [blobImg, setBlobImg] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!punto) return;
    let cancelado = false;
    let urlCreada = '';

    setCargando(true);
    setError('');
    setCopiado(false);
    setBlobImg(null);
    setPreviewUrl('');

    const cat = categorias?.[punto.categoria] || categorias?.ayuda;
    const fechaTxt = punto.created_at && formatearFechaHora ? formatearFechaHora(punto.created_at) : '';

    generarPlacaHistoria(punto, cat, fechaTxt)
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
  }, [punto, categorias, formatearFechaHora]);

  if (!punto) return null;

  const linkPin = `${window.location.origin}/?${linkParam}=${punto.id}`;

  const descargarImagen = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `clorinda-solidaria-${punto.id || 'historia'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const compartirHistoria = async () => {
    if (!blobImg) return;
    const archivo = new File([blobImg], `clorinda-solidaria-${punto.id || 'historia'}.png`, {
      type: 'image/png',
    });

    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try {
        await navigator.share({
          files: [archivo],
          title: `Clorinda Solidaria: ${punto.titulo}`,
          text: `${punto.titulo} — ${linkPin}`,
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
      await navigator.clipboard.writeText(linkPin);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = linkPin;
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
            <h3 className="font-bold text-sm text-slate-900">📸 Placa para Historia de Instagram</h3>
            <p className="text-[11px] text-slate-500">Formato vertical 9:16 listo para compartir</p>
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

        <div className="bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[54dvh]">
          {cargando ? (
            <p className="text-xs font-semibold text-slate-300 py-16">Armando placa con los datos...</p>
          ) : error ? (
            <p className="text-xs font-semibold text-amber-300 p-4 text-center">{error}</p>
          ) : (
            previewUrl && (
              <img
                src={previewUrl}
                alt="Vista previa historia de Instagram"
                className="max-h-[54dvh] w-auto object-contain"
              />
            )
          )}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={!blobImg || cargando}
            onClick={compartirHistoria}
            className="w-full bg-gradient-to-r from-fuchsia-600 via-pink-600 to-amber-500 disabled:opacity-50 text-white font-bold py-2.5 px-3 rounded-xl text-xs shadow-sm"
          >
            📤 Compartir en Historia de Instagram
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
              {copiado ? '✅ ¡Link copiado!' : '🔗 Copiar link del pin'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
