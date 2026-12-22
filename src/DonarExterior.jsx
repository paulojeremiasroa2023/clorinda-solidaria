import { useState } from 'react';

const USDT_ADDRESS = '0x4870E6396Da9139236374ec6Cd5FD5e4316c4B46';
const USDT_RED = 'Polygon';

export default function DonarExterior() {
  const [copiado, setCopiado] = useState(false);

  const copiarDireccion = async () => {
    try {
      await navigator.clipboard.writeText(USDT_ADDRESS);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = USDT_ADDRESS;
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
        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 shrink-0">
          Red {USDT_RED}
        </span>
      </div>

      <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-between gap-2">
        <div className="text-xs select-text min-w-0">
          <p className="font-mono font-bold text-[11px] text-slate-900 break-all leading-snug">
            {USDT_ADDRESS}
          </p>
          <p className="text-[10px] text-amber-800 font-semibold mt-1">
            ⚠️ Enviar únicamente USDT por red {USDT_RED} (desde cualquier billetera cripto)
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
