/**
 * Analytics — JSONBin.io da saqlanadi
 * GET/JSONBIN_BIN_ID da "analytics" array saqlanadi
 */

const BASE = 'https://api.jsonbin.io/v3';

function hdrs() {
  return {
    'Content-Type': 'application/json',
    'X-Master-Key': process.env.JSONBIN_KEY || '',
  };
}

async function getAll() {
  const binId = process.env.JSONBIN_BIN_ID;
  if (!binId || !process.env.JSONBIN_KEY) return { config: null, analytics: [], admin_password: null };
  try {
    const r = await fetch(`${BASE}/b/${binId}/latest`, { headers: hdrs(), cache: 'no-store' });
    if (!r.ok) return { config: null, analytics: [], admin_password: null };
    const d = await r.json();
    return {
      config: d.record?.config || null,
      analytics: d.record?.analytics || [],
      admin_password: d.record?.admin_password || null,
    };
  } catch { return { config: null, analytics: [], admin_password: null }; }
}

async function putAll(data) {
  const binId = process.env.JSONBIN_BIN_ID;
  if (!binId || !process.env.JSONBIN_KEY) return;
  await fetch(`${BASE}/b/${binId}`, {
    method: 'PUT',
    headers: hdrs(),
    body: JSON.stringify(data),
  });
}

function parseDevice(ua) {
  if (!ua) return 'unknown';
  if (/bot|crawl|spider/i.test(ua)) return 'bot';
  if (/iPad/i.test(ua)) return 'tablet';
  if (/Mobile|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}
function parseBrowser(ua) {
  if (!ua) return 'unknown';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua)) return 'Opera';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Other';
}

export default async function handler(req, res) {
  // POST — tashrif yozish
  if (req.method === 'POST') {
    try {
      if (!process.env.JSONBIN_BIN_ID || !process.env.JSONBIN_KEY) {
        return res.status(200).json({ ok: true });
      }
      const ua = req.headers['user-agent'] || '';
      const device = parseDevice(ua);
      if (device === 'bot') return res.status(200).json({ ok: true });
      const browser = parseBrowser(ua);
      const country = req.headers['x-vercel-ip-country'] || 'UZ';
      const page = req.body?.page || '/';
      const today = new Date().toISOString().slice(0, 10);

      const existing = await getAll();
      const newEntry = { date: today, device, browser, country, page, ts: Date.now() };
      const analytics = [...(existing.analytics || []), newEntry];
      // Faqat so'ngi 5000 ta yozuv saqlaymiz (JSONBin limiti)
      if (analytics.length > 5000) analytics.splice(0, analytics.length - 5000);
      await putAll({ ...existing, analytics });
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(200).json({ ok: true });
    }
  }

  // GET — statistika
  if (req.method === 'GET') {
    const adminPass = req.headers['x-admin-pass'];
    if (!adminPass) return res.status(401).json({ error: 'Unauthorized' });

    const correctPass = process.env.ADMIN_PASSWORD || 'isft2026admin';
    if (adminPass !== correctPass) return res.status(401).json({ error: 'Wrong password' });

    if (!process.env.JSONBIN_BIN_ID || !process.env.JSONBIN_KEY) {
      return res.status(200).json({ total:0, today:0, week:0, devices:[], browsers:[], daily:[], countries:[], noDb:true });
    }

    try {
      const { analytics } = await getAll();
      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);
      const weekAgo = new Date(now - 7*24*60*60*1000).toISOString().slice(0, 10);

      const total = analytics.length;
      const todayCount = analytics.filter(a => a.date === todayStr).length;
      const weekCount = analytics.filter(a => a.date >= weekAgo).length;

      // Qurilmalar
      const devMap = {};
      analytics.forEach(a => { devMap[a.device] = (devMap[a.device]||0)+1; });
      const devices = Object.entries(devMap).map(([device,count])=>({device,count})).sort((a,b)=>b.count-a.count);

      // Brauzerlar
      const brMap = {};
      analytics.forEach(a => { brMap[a.browser] = (brMap[a.browser]||0)+1; });
      const browsers = Object.entries(brMap).map(([browser,count])=>({browser,count})).sort((a,b)=>b.count-a.count);

      // Kunlik (so'ngi 30 kun)
      const thirtyAgo = new Date(now - 30*24*60*60*1000).toISOString().slice(0, 10);
      const dayMap = {};
      analytics.filter(a=>a.date>=thirtyAgo).forEach(a => { dayMap[a.date]=(dayMap[a.date]||0)+1; });
      const daily = Object.entries(dayMap).map(([date,count])=>({date,count})).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30);

      // Davlatlar
      const ctrMap = {};
      analytics.forEach(a => { ctrMap[a.country]=(ctrMap[a.country]||0)+1; });
      const countries = Object.entries(ctrMap).map(([country,count])=>({country,count})).sort((a,b)=>b.count-a.count).slice(0,10);

      return res.status(200).json({ total, today: todayCount, week: weekCount, devices, browsers, daily, countries });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
