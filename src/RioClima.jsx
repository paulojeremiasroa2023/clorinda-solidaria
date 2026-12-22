import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from './leaflet-setup';

function weatherIcon(code) {
  if (code >= 95) return '⛈️';
  if (code >= 61 || (code >= 80 && code <= 82)) return '🌧️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 2 && code <= 3) return '⛅';
  if (code === 45 || code === 48) return '🌫️';
  return '☀️';
}

function formatHoraAr(unixSec) {
  if (!unixSec) return '';
  return new Date(unixSec * 1000).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export default function RioClima({ mapRef }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [radarOn, setRadarOn] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  const radarLayerRef = useRef(null);

  const cargarDatos = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/rio-clima');
      if (r.ok) {
        const j = await r.json();
        setData(j);
        const frames = j.radar?.frames || [];
        if (frames.length > 0) {
          const lastPast = frames.reduce((acc, f, i) => (f.tipo === 'pasado' ? i : acc), frames.length - 1);
          setFrameIdx(lastPast);
        }
      }
    } catch {
      // Silencioso: la UI muestra enlaces oficiales de respaldo
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, []);

  const frames = data?.radar?.frames || [];
  const activeFrame = frames[frameIdx] || null;

  // Animación del radar cuando está prendido
  useEffect(() => {
    if (!radarOn || !playing || frames.length <= 1) return;
    const t = setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % frames.length);
    }, 900);
    return () => clearInterval(t);
  }, [radarOn, playing, frames.length]);

  // Capa de RainViewer sobre tu Leaflet actual
  useEffect(() => {
    const map = mapRef?.current;
    if (!map) return;

    if (!radarOn || !activeFrame || !data?.radar?.host) {
      if (radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
      return;
    }

    const tileUrl = `${data.radar.host}${activeFrame.path}/256/{z}/{x}/{y}/6/1_1.png`;
    if (!radarLayerRef.current) {
      radarLayerRef.current = L.tileLayer(tileUrl, {
        opacity: 0.65,
        zIndex: 350,
        maxNativeZoom: 7,
        maxZoom: 19,
        attribution: 'Radar: RainViewer',
      }).addTo(map);
    } else {
      radarLayerRef.current.setUrl(tileUrl);
    }
  }, [radarOn, activeFrame, data?.radar?.host, mapRef]);

  useEffect(() => {
    return () => {
      const map = mapRef?.current;
      if (map && radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
    };
  }, [mapRef]);

  const toggleRadar = async () => {
    if (!data) await cargarDatos();
    setRadarOn((prev) => !prev);
  };

  const abrirModal = () => {
    setModalOpen(true);
    if (!data) cargarDatos();
  };

  const clima = data?.clima;
  const rio = data?.rio;
  const smn = data?.smn;

  const rioLabel =
    rio?.ok && typeof rio.altura === 'number'
      ? `🌊 Río ${rio.altura.toFixed(2).replace('.', ',')}m`
      : '🌊 Río y Clima';

  return (
    <>
      <div className="absolute bottom-full mb-2 left-0 flex flex-col items-start gap-1.5 pointer-events-auto z-[450]">
        {radarOn && (
          <div className="bg-slate-900/95 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-full shadow-lg border border-sky-500/50 flex items-center gap-2 backdrop-blur-sm">
            {frames.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded-full font-bold"
                  aria-label={playing ? 'Pausar radar' : 'Reproducir radar'}
                >
                  {playing ? '⏸' : '▶'}
                </button>
                <span>
                  {activeFrame?.tipo === 'pronostico' ? 'Pronóst.' : 'Radar'}{' '}
                  {formatHoraAr(activeFrame?.time)} hs
                </span>
                <span className="flex items-center gap-0.5" title="Intensidad de lluvia">
                  <span className="w-2 h-2 rounded-full bg-sky-400" />
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span className="w-2 h-2 rounded-full bg-red-500" />
                </span>
              </>
            ) : (
              <span>{loading ? 'Cargando radar...' : 'Radar no disponible ahora'}</span>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleRadar}
            className={`text-xs font-bold px-3 py-2 rounded-full shadow-lg border transition ${
              radarOn
                ? 'bg-sky-500 text-white border-sky-400'
                : 'bg-slate-900/90 text-white border-slate-700'
            }`}
          >
            {radarOn ? '🌧️ Radar ON' : '🌧️ Lluvia'}
          </button>

          <button
            type="button"
            onClick={abrirModal}
            className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-full shadow-lg border border-slate-200 flex items-center gap-1"
          >
            <span>{rioLabel}</span>
            {smn?.alertas?.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            )}
          </button>
        </div>
      </div>

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="bg-white w-full max-w-md rounded-2xl p-4 space-y-3.5 max-h-[88dvh] overflow-y-auto shadow-2xl text-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
                <div>
                  <h2 className="font-bold text-base text-slate-900">🌊 Río y Clima • Clorinda</h2>
                  <p className="text-[11px] text-slate-500">
                    Datos meteorológicos e hidrológicos en tiempo real
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={cargarDatos}
                    disabled={loading}
                    className="text-xs font-bold text-sky-600 bg-sky-50 px-2.5 py-1.5 rounded-lg"
                  >
                    {loading ? '...' : '↻'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="text-slate-500 font-bold px-2 py-1 text-base"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Botón rápido para ver el radar en el mapa */}
              <button
                type="button"
                onClick={() => {
                  setRadarOn(true);
                  setModalOpen(false);
                }}
                className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 shadow"
              >
                <span>🌧️</span>
                <span>{radarOn ? 'Radar de lluvia activo en el mapa' : 'Ver radar de lluvia sobre el mapa'}</span>
              </button>

              {/* Bloque Río Paraguay - Puerto Pilcomayo */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-900">Río Paraguay • Puerto Pilcomayo</span>
                  <a
                    href={rio?.url || 'https://contenidosweb.prefecturanaval.gob.ar/alturas/'}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-sky-700 underline"
                  >
                    Prefectura ↗
                  </a>
                </div>

                {rio?.ok ? (
                  <div className="flex items-baseline justify-between pt-1">
                    <div>
                      <span className="text-2xl font-extrabold text-slate-900">
                        {rio.altura.toFixed(2).replace('.', ',')} m
                      </span>
                      {rio.estado && (
                        <span className="ml-2 text-xs font-bold px-2 py-0.5 rounded-full bg-white text-sky-800 border border-sky-200">
                          {rio.estado}
                        </span>
                      )}
                    </div>
                    {rio.fecha && <span className="text-[11px] text-slate-500">{rio.fecha}</span>}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    El servidor de Prefectura no respondió en este momento. Podés ver la tabla oficial directo en{' '}
                    <a
                      href="https://contenidosweb.prefecturanaval.gob.ar/alturas/"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-sky-700 underline"
                    >
                      Prefectura Naval
                    </a>
                    .
                  </p>
                )}
              </div>

              {/* Bloque Lluvias en Clorinda */}
              {clima?.ok ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
                      <div className="text-[10px] font-bold text-emerald-700 uppercase">Últ. 24 h</div>
                      <div className="text-base font-extrabold text-emerald-900">
                        {clima.lluviaUlt24h} mm
                      </div>
                    </div>
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-2">
                      <div className="text-[10px] font-bold text-sky-700 uppercase">Próx. 24 h</div>
                      <div className="text-base font-extrabold text-sky-900">
                        {clima.lluviaProx24h} mm
                      </div>
                      <div className="text-[10px] text-sky-700">{clima.probMaxProx24h}% prob.</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-2">
                      <div className="text-[10px] font-bold text-slate-600 uppercase">Ahora</div>
                      <div className="text-base font-extrabold text-slate-900">
                        {weatherIcon(clima.weatherCode)}{' '}
                        {clima.temp !== null ? `${Math.round(clima.temp)}°` : '--'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {clima.viento !== null ? `${Math.round(clima.viento)} km/h` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Próximas 12 horas */}
                  {clima.proximasHoras?.length > 0 && (
                    <div className="rounded-xl border border-slate-200 p-2.5">
                      <div className="text-[11px] font-bold text-slate-600 mb-2">
                        Pronóstico de lluvia • Próximas 12 horas
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {clima.proximasHoras.map((h) => (
                          <div
                            key={h.hora}
                            className={`shrink-0 w-12 rounded-lg p-1.5 text-center border ${
                              h.mm > 0 || h.prob >= 50
                                ? 'bg-sky-50 border-sky-200'
                                : 'bg-slate-50 border-slate-100'
                            }`}
                          >
                            <div className="text-[10px] font-bold text-slate-500">{h.hora}</div>
                            <div className="text-sm my-0.5">{weatherIcon(h.code)}</div>
                            <div className="text-[10px] font-extrabold text-sky-700">{h.prob}%</div>
                            <div className="text-[9px] text-slate-500">{h.mm}mm</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 p-3 text-xs text-slate-500 text-center">
                  {loading ? 'Cargando datos de lluvia de Clorinda...' : 'No se pudo cargar el pronóstico ahora.'}
                </div>
              )}

              {/* Alertas SMN */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900">⚠️ Alertas Oficiales (SMN)</span>
                  <a
                    href="https://www.smn.gob.ar/alertas"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-amber-800 underline"
                  >
                    Ver SMN ↗
                  </a>
                </div>
                {smn?.alertas?.length > 0 ? (
                  <div className="space-y-1.5">
                    {smn.alertas.map((a, idx) => (
                      <div key={idx} className="bg-white rounded-lg p-2 border border-amber-200 text-xs">
                        <div className="font-bold text-amber-900">{a.titulo}</div>
                        {a.descripcion && <p className="text-[11px] text-slate-600 mt-0.5">{a.descripcion}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Sin alertas específicas devueltas en el feed automático para Pilcomayo/Formosa. Confirmá siempre en el{' '}
                    <a
                      href="https://www.smn.gob.ar/alertas"
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-amber-800 underline"
                    >
                      mapa oficial del SMN
                    </a>
                    .
                  </p>
                )}
              </div>

              <div className="text-[10px] text-slate-400 text-center pt-1">
                Fuentes: Open-Meteo • RainViewer • Prefectura Naval • SMN
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
