// /api/client-ip.js — Retorna o endereço IP real da requisição para auditoria LGPD
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const forwarded = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For'] || '';
  const realIp = req.headers?.['x-real-ip'] || req.headers?.['X-Real-Ip'] || '';
  const firstForwarded = String(forwarded).split(',')[0].trim();
  const remoteAddr = req.socket?.remoteAddress || req.connection?.remoteAddress || '';
  const ip = firstForwarded || String(realIp).trim() || String(remoteAddr).replace(/^::ffff:/, '').trim() || null;

  return res.status(200).json({ ip });
}
