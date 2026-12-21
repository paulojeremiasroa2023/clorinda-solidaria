export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const monto = Number(req.body?.monto);
  if (!monto || monto < 100) {
    return res.status(400).json({ error: 'Monto inválido (mínimo $100)' });
  }

  const baseUrl = `https://${req.headers.host}`;

  try {
    const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [
          {
            title: 'Donación Emergencia Hídrica Clorinda',
            quantity: 1,
            unit_price: monto,
            currency_id: 'ARS',
          },
        ],
        back_urls: {
          success: `${baseUrl}/?donacion=ok`,
          failure: `${baseUrl}/?donacion=error`,
          pending: `${baseUrl}/?donacion=pendiente`,
        },
        auto_return: 'approved',
        notification_url: `${baseUrl}/api/webhook-mp`,
      }),
    });

    const data = await mpRes.json();
    if (!mpRes.ok) {
      return res.status(500).json({ error: data.message || 'Error en Mercado Pago' });
    }

    return res.status(200).json({ init_point: data.init_point });
  } catch (err) {
    return res.status(500).json({ error: 'Error interno al crear donación' });
  }
}
