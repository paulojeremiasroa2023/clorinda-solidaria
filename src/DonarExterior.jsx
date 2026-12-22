import { useState } from 'react';

const REDES = {
  trc20: {
    id: 'trc20',
    boton: 'TRC-20 (Común)',
    nombre: 'TRON (TRC20)',
    direccion: 'TFUnMFydegPd1Qs5V1e2x2n8P9U72o45gs',
    badgeClass: 'bg-red-100 text-red-800 border-red-200',
  },
  polygon: {
    id: 'polygon',
    boton: 'Polygon (Gratis)',
    nombre: 'Polygon',
    direccion: '0x4870E6396Da9139236374ec6Cd5FD5e4316c4B46',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
};

export default function DonarExterior() {
  const [redId, setRedId] = useState('trc20');
  const [copiado, setCopiado] = useState(false);

  const red = REDES[redId];

  const cambiarRed = (id) => {
    setRedId(id);
    setCopiado(false);
  };

  const copiarDireccion = async () => {
    try {
      await navigator.clipboard.writeText(red.direccion);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = red.direccion;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  };

  return (
    <div className="border-t pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-700">
          Opción 3: 🌍 Desde el exterior (USDT)
        </p>
        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${red.badgeClass}`}>
          {red.nombre}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {Object.values(REDES).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => cambiarRed(item.id)}
            className={`text-[11px] font-bold py-1.5 px-2 rounded-lg border transition ${
              redId === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {item.boton}
          </button>
        ))}
      </div>

      <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-between gap-2">
        <div className="text-xs select-text min-w-0">
          <p className="font-mono font-bold text-[11px] text-slate-900 break-all leading-snug">
            {red.direccion}
          </p>
          <p className="text-[10px] text-amber-800 font-semibold mt-1">
            ⚠️ Enviar únicamente USDT por red {red.nombre} (desde cualquier billetera cripto)
          </p>
        </div>
        <button
          type="button"
          onClick={copiarDireccion}
          className="bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0"
        >
          {copiado ? '¡Copiado!' : 'Copiar'}
        </button>
      </div>
    </div>
  );
}
