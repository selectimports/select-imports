/* Select Imports - modo sem internet. Guarda o app no aparelho; os dados continuam no Supabase (nunca guardados aqui). */
const V = 'si-v273', CORE = ['./', 'index.html', 'config.js', 'supabase-shim.js', 'login.css', 'qr.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/logotipo-escuro.png', 'icons/simbolo-escuro.png', 'icons/logo-recibo.png', 'icons/monograma-claro.png', 'icons/monograma-escuro.png', 'icons/monograma-topo.png', 'icons/logotipo-claro.png', 'icons/simbolo-claro.png', 'vitrine/index.html'];
/* si-v251 (cache novo; sem cards superiores) (cache novo; vitrine restaurada do GitHub f729dcb, so OG nova sem CATALOGO preservada) (cache novo; base si-v230): rede com prazo — conexão pendurada nunca trava a vitrine;
   vencido o prazo, serve a cópia guardada e a rede segue em segundo plano. */
function fetchPrazo(req, ms) {
  return new Promise((resolve, reject) => {
    let feito = false;
    const t = setTimeout(() => { if (!feito) { feito = true; reject(new Error('prazo')); } }, ms);
    fetch(req).then(r => { if (!feito) { feito = true; clearTimeout(t); resolve(r); } },
                   e => { if (!feito) { feito = true; clearTimeout(t); reject(e); } });
  });
}
self.addEventListener('message', e => { if (e.data && e.data.tipo === 'atualizar') self.skipWaiting(); });
self.addEventListener('install', e => { e.waitUntil(Promise.race([caches.open(V).then(c => c.addAll(CORE).catch(() => {})), new Promise(r => setTimeout(r, 8000))]).then(() => self.skipWaiting())); });
/* Fotos e recortes do banner têm cache próprio e sobrevivem às
   atualizações do site: é o que faz a foto aparecer junto com o texto
   nas visitas seguintes, sem baixar tudo de novo a cada versão. */
const MANTER = [V, 'si-fotos-v1', 'si-recortes-v10'];
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => MANTER.indexOf(k) === -1).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  /* Fotos dos produtos (Supabase Storage): servidas do aparelho na hora e
     atualizadas em segundo plano. O restante do Supabase (dados) nunca
     passa por cache. */
  if (u.hostname.endsWith('.supabase.co') && u.pathname.indexOf('/storage/v1/object/public/') !== -1) {
    e.respondWith(caches.open('si-fotos-v1').then(c => c.match(r).then(m => {
      const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()).catch(() => {}); return res; }).catch(() => m);
      return m || net;
    })));
    return;
  }
  if (u.hostname.endsWith('.supabase.co')) return;
  /* Vitrine: nunca devolver o app de gestão no lugar dela. Rede primeiro; sem rede, usa a cópia guardada da própria vitrine. */
  if (r.mode === 'navigate' && u.origin === location.origin && /\/vitrine(\/|$)/.test(u.pathname)) {
    e.respondWith(fetchPrazo(r, 4000).then(res => { if (res.ok && !res.redirected) { const cp = res.clone(); caches.open(V).then(c => c.put('vitrine/index.html', cp)); } return res; })
      .catch(() => caches.match('vitrine/index.html').then(m => m || new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vitrine</title><body style="font-family:system-ui;text-align:center;padding:48px 20px"><h1 style="font-size:20px">Sem conexão</h1><p>Não foi possível abrir a vitrine agora.</p><p><a href="./">Tentar de novo</a></p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))));
    return;
  }
  if (u.origin === location.origin && u.pathname.indexOf('/icons/') !== -1) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetchPrazo(r, 4000).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })
      .catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : undefined))));
  } else {
    e.respondWith(caches.match(r).then(m => { const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; }).catch(() => m); return m || net; }));
  }
});
