import { useEffect, useRef, useState } from 'react';
import L from './leaflet-setup';

const CLORINDA_COORDS = [-25.2914, -57.7186];
const tileCache = new Map();

const ESCENARIOS_DEFENSA = {
  leve: { id: 'leve', label: 'Leve', cota: 59.8 },
  moderado: { id: 'moderado', label: 'Moderado', cota: 60.8 },
  grave: { id: 'grave', label: 'Grave', cota: 61.8 },
};

function inyectarEstilosRelieve() {
  if (document.getElementById('relieve-mapa-styles')) return;
  const style = document.createElement('style');
  style.id = 'relieve-mapa-styles';
  style.textContent = `
    .relieve-mapa-activo .leaflet-tile-pane .leaflet-layer:first-child {
      filter: grayscale(92%) contrast(1.08) brightness(1.06);
      transition: filter 0.25s ease;
    }
    .relieve-ocultar-pines .leaflet-marker-pane,
    .relieve-ocultar-pines .leaflet-shadow-pane {
      opacity: 0.12;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }
  `;
  document.head.appendChild(style);
}

function suavizarElevacion(src) {
  const size = 256;
  let a = src;
  let b = new Float32Array(size * size);

  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < size; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y2 = y < size - 1 ? y + 1 : size - 1;
      const row0 = y0 * size;
      const row1 = y * size;
      const row2 = y2 * size;

      for (let x = 0; x < size; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x2 = x < size - 1 ? x + 1 : size - 1;
        b[row1 + x] =
          (a[row0 + x0] + a[row0 + x] + a[row0 + x2] +
           a[row1 + x0] + a[row1 + x] * 2 + a[row1 + x2] +
           a[row2 + x0] + a[row2 + x] + a[row2 + x2]) * 0.1;
      }
    }
    const tmp = a;
    a = b;
    b = tmp;
  }

  return a;
}

function crearCapaRelieve(configRef, onEstado) {
  const CapaCanvas = L.GridLayer.extend({
    createTile(coords, done) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');

      const key = `${coords.z}/${coords.x}/${coords.y}`;

      const pintar = (elevArr) => {
        if (!elevArr) {
          done(null, tile);
          return;
        }

        const { modo, escenario } = configRef.current;
        const cotaRio = ESCENARIOS_DEFENSA[escenario]?.cota ?? 60.8;
        const imgData = ctx.createImageData(size.x, size.y);
        const out = imgData.data;
        const clases = new Uint8Array(elevArr.length);

        for (let i = 0; i < elevArr.length; i++) {
          const e = elevArr[i];
          const p = i * 4;
          let r = 0, g = 0, b = 0, a = 0, c = 0;

          if (modo === 'altas') {
            if (e >= 62.1) { r = 21; g = 128; b = 61; a = 175; c = 3; }
            else if (e >= 61.1) { r = 34; g = 197; b = 94; a = 125; c = 2; }
            else if (e >= 60.4) { r = 132; g = 204; b = 22; a = 68; c = 1; }
          } else if (modo === 'lluvia') {
            if (e <= 58.9) { r = 29; g = 78; b = 216; a = 185; c = 3; }
            else if (e <= 59.9) { r = 2; g = 132; b = 199; a = 138; c = 2; }
            else if (e <= 60.5) { r = 56; g = 189; b = 248; a = 78; c = 1; }
          } else if (modo === 'defensa') {
            if (e <= cotaRio - 1.0) { r = 220; g = 38; b = 38; a = 182; c = 3; }
            else if (e <= cotaRio) { r = 249; g = 115; b = 22; a = 142; c = 2; }
            else if (e >= cotaRio + 0.9) { r = 22; g = 163; b = 74; a = 92; c = 1; }
          }

          clases[i] = c;
          if (a > 0) {
            out[p] = r;
            out[p + 1] = g;
            out[p + 2] = b;
            out[p + 3] = a;
          }
        }

        // Borde sutil entre zonas para que los límites se distingan mejor
        const w = size.x;
        const h = size.y;
        for (let y = 0; y < h - 1; y++) {
          const row = y * w;
          for (let x = 0; x < w - 1; x++) {
            const i = row + x;
            const c = clases[i];
            if (c !== 0 && (c !== clases[i + 1] || c !== clases[i + w])) {
              const p = i * 4;
              out[p] = Math.round(out[p] * 0.68);
              out[p + 1] = Math.round(out[p + 1] * 0.68);
              out[p + 2] = Math.round(out[p + 2] * 0.68);
              out[p + 3] = Math.min(225, out[p + 3] + 42);
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        onEstado('ok');
        done(null, tile);
      };

      if (tileCache.has(key)) {
        setTimeout(() => pintar(tileCache.get(key)), 0);
        return tile;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const off = document.createElement('canvas');
          off.width = 256;
          off.height = 256;
          const octx = off.getContext('2d', { willReadFrequently: true });
          octx.drawImage(img, 0, 0, 256, 256);
          const raw = octx.getImageData(0, 0, 256, 256).data;
          const elevRaw = new Float32Array(256 * 256);

          for (let i = 0; i < elevRaw.length; i++) {
            const p = i * 4;
            elevRaw[i] = raw[p] * 256 + raw[p + 1] + raw[p + 2] / 256 - 32768;
          }

          const elevArr = suavizarElevacion(elevRaw);

          if (tileCache.size >= 36) {
            const oldest = tileCache.keys().next().value;
            tileCache.delete(oldest);
          }
          tileCache.set(key, elevArr);
          pintar(elevArr);
        } catch {
          onEstado('error');
          done(null, tile);
        }
      };
      img.onerror = () => {
        onEstado('error');
        done(null, tile);
      };
      img.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${coords.z}/${coords.x}/${coords.y}.png`;

      return tile;
    },
  });

  return new CapaCanvas({
    pane: 'relievePane',
    tileSize: 256,
    maxNativeZoom: 13,
    minNativeZoom: 10,
    maxZoom: 19,
    minZoom: 9,
    updateWhenIdle: true,
    attribution: 'Alturas del terreno: AWS Terrarium DEM',
  });
}

export function useRelieveMapa(mapRef) {
  const [activo, setActivo] = useState(false);
  const [modo, setModo] = useState('defensa');
  const [escenario, setEscenario] = useState('moderado');
  const [ocultarPines, setOcultarPines] = useState(false);
  const [estado, setEstado] = useState('idle');

  const layerRef = useRef(null);
  const configRef = useRef({ modo, escenario });
  configRef.current = { modo, escenario };

  useEffect(() => {
    inyectarEstilosRelieve();
  }, []);

  useEffect(() => {
    const map = mapRef?.current;
    if (!map) return;

    const container = map.getContainer();

    if (!activo) {
      container.classList.remove('relieve-mapa-activo', 'relieve-ocultar-pines');
      setOcultarPines(false);
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
      return;
    }

    container.classList.add('relieve-mapa-activo');

    if (!map.getPane('relievePane')) {
      const pane = map.createPane('relievePane');
      pane.style.zIndex = '340';
      pane.style.mixBlendMode = 'multiply';
      pane.style.pointerEvents = 'none';
    }

    if (!layerRef.current) {
      setEstado('cargando');
      layerRef.current = crearCapaRelieve(configRef, setEstado).addTo(map);
    } else {
      layerRef.current.redraw();
    }
  }, [activo, modo, escenario, mapRef]);

  useEffect(() => {
    const map = mapRef?.current;
    if (!map) return;
    const container = map.getContainer();
    container.classList.toggle('relieve-ocultar-pines', activo && ocultarPines);
  }, [activo, ocultarPines, mapRef]);

  useEffect(() => {
    return () => {
      const map = mapRef?.current;
      if (map) {
        map.getContainer().classList.remove('relieve-mapa-activo', 'relieve-ocultar-pines');
        if (layerRef.current) {
          map.removeLayer(layerRef.current);
          layerRef.current = null;
        }
      }
    };
  }, [mapRef]);

  const toggleActivo = () => {
    const map = mapRef?.current;
    if (!activo && map && map.getZoom() < 11) {
      map.setView(CLORINDA_COORDS, 13, { animate: true });
    }
    setActivo((prev) => !prev);
  };

  const toggleOcultarPines = () => setOcultarPines((prev) => !prev);

  return {
    activo,
    setActivo,
    toggleActivo,
    modo,
    setModo,
    escenario,
    setEscenario,
    ocultarPines,
    toggleOcultarPines,
    estado,
  };
}

export function PanelRelieve({ relieve }) {
  const {
    activo,
    setActivo,
    modo,
    setModo,
    escenario,
    setEscenario,
    ocultarPines,
    toggleOcultarPines,
    estado,
  } = relieve;
  const [minimizado, setMinimizado] = useState(false);

  if (!activo) return null;

  const modos = [
    { id: 'defensa', label: '🌊 Si pasa la defensa' },
    { id: 'lluvia', label: '💧 Agua de lluvia' },
    { id: 'altas', label: '🟢 Zonas altas' },
  ];

  const tituloModo =
    modo === 'defensa'
      ? `🌊 Defensa (${ESCENARIOS_DEFENSA[escenario]?.label})`
      : modo === 'lluvia'
      ? '💧 Agua de lluvia'
      : '🟢 Zonas altas';

  return (
    <div className="bg-slate-900/95 text-white text-[11px] px-2.5 py-2 rounded-2xl shadow-xl border border-amber-400/50 flex flex-col gap-1.5 backdrop-blur-sm max-w-[calc(100vw-24px)] w-[305px]">
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-bold text-amber-300 truncate">
          {minimizado
            ? tituloModo
            : `🗺️ Zonas de agua y altura${estado === 'cargando' ? ' • cargando...' : ''}`}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleOcultarPines}
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
              ocultarPines
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-slate-800 text-slate-200 border-slate-700'
            }`}
          >
            {ocultarPines ? '📍 Ver pines' : '👁️ Sin pines'}
          </button>
          <button
            type="button"
            onClick={() => setMinimizado((m) => !m)}
            className="text-slate-300 font-bold px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]"
            aria-label={minimizado ? 'Expandir panel' : 'Minimizar panel'}
          >
            {minimizado ? '▴' : '▾'}
          </button>
          <button
            type="button"
            onClick={() => setActivo(false)}
            className="text-slate-400 font-bold px-1"
            aria-label="Cerrar mapa de riesgo"
          >
            ✕
          </button>
        </div>
      </div>

      {!minimizado && (
        <>
          <div className="grid grid-cols-3 gap-1">
            {modos.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModo(m.id)}
                className={`px-1.5 py-1.5 rounded-lg font-bold text-[10px] leading-tight border transition ${
                  modo === m.id
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-800 text-slate-200 border-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {modo === 'defensa' && (
            <div className="flex items-center justify-between gap-1.5 bg-slate-800/90 rounded-lg px-2 py-1 border border-slate-700">
              <span className="text-[10px] text-slate-300 font-semibold shrink-0">
                Avance del agua:
              </span>
              <div className="flex items-center gap-1">
                {Object.values(ESCENARIOS_DEFENSA).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEscenario(item.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                      escenario === item.id
                        ? 'bg-red-500 text-white border-red-400'
                        : 'bg-slate-700 text-slate-200 border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {estado === 'error' ? (
            <div className="text-[10px] text-amber-300 leading-snug">
              ⚠️ No se pudo cargar el mapa de alturas en este momento.
            </div>
          ) : (
            <div className="space-y-0.5 text-[10px] text-slate-200 leading-snug">
              {modo === 'defensa' && (
                <>
                  <p>🔴 <strong>Rojo:</strong> Mayor riesgo de inundación tras superar la defensa.</p>
                  <p>🟠 <strong>Naranja:</strong> Riesgo moderado si el agua sigue avanzando.</p>
                  <p>🟢 <strong>Verde:</strong> Zonas más altas, menos expuestas al río.</p>
                </>
              )}
              {modo === 'lluvia' && (
                <>
                  <p>🔵 <strong>Azul oscuro:</strong> Zonas más bajas donde el agua de lluvia se junta más rápido.</p>
                  <p>🩵 <strong>Celeste:</strong> Sectores bajos con posible anegamiento o calles con agua.</p>
                </>
              )}
              {modo === 'altas' && (
                <>
                  <p>🟢 <strong>Verde oscuro:</strong> Zonas más altas de Clorinda (menor riesgo de agua).</p>
                  <p>🟩 <strong>Verde claro:</strong> Sectores de altura intermedia.</p>
                </>
              )}
            </div>
          )}

          <div className="text-[9px] text-slate-400 leading-tight border-t border-slate-800 pt-1">
            ℹ️ Referencia orientativa según altura satelital del terreno. No reemplaza avisos oficiales de Defensa Civil ni Prefectura.
          </div>
        </>
      )}
    </div>
  );
}
