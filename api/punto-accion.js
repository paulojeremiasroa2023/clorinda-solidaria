import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const { action, puntoId, ultimos4 } = req.body || {};
  if (!puntoId) return res.status(400).json({ error: 'Falta puntoId' });

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  try {
    if (action === 'contactar') {
      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('contactos')
        .eq('id', puntoId)
        .single();
      if (errGet || !row) return res.status(404).json({ error: 'Punto no encontrado' });

      const nuevo = (Number(row.contactos) || 0) + 1;
      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ contactos: nuevo })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      return res.status(200).json({ ok: true, contactos: nuevo });
    }

    if (action === 'reportar') {
      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('reportes')
        .eq('id', puntoId)
        .single();
      if (errGet || !row) return res.status(404).json({ error: 'Punto no encontrado' });

      const nuevo = (Number(row.reportes) || 0) + 1;
      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ reportes: nuevo })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      return res.status(200).json({ ok: true, reportes: nuevo });
    }

    if (action === 'resolver') {
      const digitos = String(ultimos4 || '').replace(/\D/g, '');
      if (digitos.length !== 4) {
        return res.status(400).json({ error: 'Ingresá los últimos 4 números del WhatsApp publicado.' });
      }

      const { data: row, error: errGet } = await supabase
        .from('puntos_ayuda')
        .select('telefono')
        .eq('id', puntoId)
        .single();
      if (errGet || !row) return res.status(404).json({ error: 'Punto no encontrado' });

      const telDb = String(row.telefono || '').replace(/\D/g, '');
      if (!telDb.endsWith(digitos)) {
        return res.status(401).json({ error: 'Esos 4 números no coinciden con el WhatsApp de esta publicación.' });
      }

      const { error: errUpd } = await supabase
        .from('puntos_ayuda')
        .update({ estado: 'resuelto' })
        .eq('id', puntoId);
      if (errUpd) throw errUpd;

      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Acción inválida' });
  } catch (err) {
    return res.status(500).json({ error: 'Error actualizando el punto' });
  }
}
