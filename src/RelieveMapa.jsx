import { useEffect, useRef, useState } from 'react';
import L from './leaflet-setup';

const CLORINDA_COORDS = [-25.2914, -57.7186];
const tileCache = new Map();

const ESCENARIOS_DEFENSA = {
  leve: { id: 'leve', label: 'Leve', cota: 59.8 },
  moderado: { id: 'moderado', label: 'Moderado', cota: 60.8 },
  grave: { id: 'grave', label: 'Grave', cota: 61.8 },
};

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

        for (let i = 0; i < elevArr.length; i++) {
          const e = elevArr[i];
          const p = i * 4;
          let r = 0, g = 0, b = 0, a = 0;

          if (modo === 'altas') {
            if (e >= 62.2) { r = 21; g = 128; b = 61; a = 155; }
            else if (e >= 61.2) { r = 34; g = 197; b = 94; a = 115; }
            else if (e >= 60.5) { r = 132; g = 204; b = 22; a = 55; }
          } else if (modo === 'lluvia') {
            if (e <= 58.8) { r = 29; g = 78; b = 216; a = 165; }
            else if (e <= 59.8) { r = 14; g = 165; b = 233; a = 120; }
            else if (e <= 60.4) { r = 56; g = 189; b = 248; a = 60; }
          } else if (modo === 'defensa') {
            if (e <= cotaRio - 1.1) { r = 185; g = 28; b = 28; a = 170; }
            else if (e <= cotaRio) { r = 249; g = 115; b = 22; a = 120; }
            else if (e >= cotaRio + 1.0) { r = 22; g = 163; b = 74; a = 65; }
          }

          if (a > 0) {
            out[p] = r;
            out[p + 1] = g;
            out[p + 2] = b;
            out[p + 3] = a;
          }
        }

        ctx.putImageData(imgData, 0, 0);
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
          const elevArr = new Float32Array(256 * 256);

          for (let i = 0; i < elevArr.length; i++) {
            const p = i * 4;
            elevArr[i] = raw[p] * 256 + raw[p + 1] + raw[p + 2] / 256 - 32768;
          }

          if (tileCache.size >= 24) {
            const oldest = tileCache.keys().next().value;
            tileCache.delete(oldest);
          }
          tileCache.set(key, elevArr);
          onEstado('ok');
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
    tileSize: 256,
    maxNativeZoom: 12,
    minNativeZoom: 10,
    maxZoom: 19,
    minZoom: 9,
    zIndex: 320,
    updateWhenIdle: true,
    attribution: 'Alturas del terreno: AWS Terrarium DEM',
  });
}

export function useRelieveMapa(mapRef) {
  const [activo, setActivo] = useState(false);
  const [modo, setModo] = useState('defensa');
  const [escenario, setEscenario] = useState('moderado');
  const [estado, setEstado] = useState('idle');

  const layerRef = useRef(null);
  const configRef = useRef({ modo, escenario });
  configRef.current = { modo, escenario };

  useEffect(() => {
    const map = mapRef?.current;
    if (!map) return;

    if (!activo) {
      if (layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
      }
      return;
    }

    if (!layerRef.current) {
      setEstado('cargando');
      layerRef.current = crearCapaRelieve(configRef, setEstado).addTo(map);
    } else {
      layerRef.current.redraw();
    }
  }, [activo, modo, escenario, mapRef]);

  useEffect(() => {
    return () => {
      const map = mapRef?.current;
      if (map && layerRef.current) {
        map.removeLayer(layerRef.current);
        layerRef.current = null;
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

  return { activo, setActivo, toggleActivo, modo, setModo, escenario, setEscenario, estado };
}

export function PanelRelieve({ relieve }) {
  const { activo, setActivo, modo, setModo, escenario, setEscenario, estado } = relieve;
  if (!activo) return null;

  const modos = [
    { id: 'defensa', label: '🌊 Si pasa la defensa' },
    { id: 'lluvia', label: '💧 Agua de lluvia' },
    { id: 'altas', label: '🟢 Zonas altas' },
  ];

  return (
    <div className="bg-slate-900/95 text-white text-[11px] px-3 py-2.5 rounded-2xl shadow-lg border border-amber-400/50 flex flex-col gap-2 backdrop-blur-sm max-w-[calc(100vw-24px)] w-[310px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-amber-300">
          🗺️ Zonas de agua y altura {estado === 'cargando' ? '• cargando...' : ''}
        </span>
        <button
          type="button"
          onClick={() => setActivo(false)}
          className="text-slate-400 font-bold px-1"
          aria-label="Cerrar mapa de riesgo"
        >
          ✕
        </button>
      </div>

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
        <div className="flex items-center justify-between gap-1.5 bg-slate-800/90 rounded-lg px-2 py-1.5 border border-slate-700">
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
        <div className="space-y-1 text-[10px] text-slate-200 leading-snug">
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
        ℹ️ Referencia orientativa según altura satelital del terreno. No reemplaza los avisos oficiales de Defensa Civil ni de Prefectura.
      </div>
    </div>
  );
}
