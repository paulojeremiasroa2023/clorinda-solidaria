import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).json({ ok: true });

  const type = req.body?.type || req.query?.type || req.query?.topic;
  const paymentId = req.body?.data?.id || req.query?.['data.id'] || req.query?.id;

  if ((type && type !== 'payment') || !paymentId) {
    return res.status(200).json({ ok: true });
  }

  try {
    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
    });
    const payment = await mpRes.json();

    if (payment.status === 'approved') {
      const supabase = createClient(
        process.env.VITE_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );
      await supabase.from('donaciones').upsert(
        {
          payment_id: String(payment.id),
          monto: Number(payment.transaction_amount),
          origen: 'mercadopago',
          donante: payment.payer?.first_name || 'Anónimo',
        },
        { onConflict: 'payment_id', ignoreDuplicates: true }
      );
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Error procesando webhook' });
  }
}
