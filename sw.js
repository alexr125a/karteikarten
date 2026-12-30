/* Offline-Start: Beim ersten Besuch werden alle Dateien der App gespeichert.
   Danach lädt die App aus dem Internet und greift nur ohne Verbindung auf den Vorrat zurück. */
const VORRAT = 'karteikarten-1';
const DATEIEN = ['./', 'style.css', 'app.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

async function holen(anfrage) {
  const vorrat = await caches.open(VORRAT);
  try {
    const antwort = await fetch(anfrage);
    if (antwort.ok) await vorrat.put(anfrage, antwort.clone());
    return antwort;
  } catch {
    return await vorrat.match(anfrage) ?? Response.error();
  }
}

addEventListener('install', e => e.waitUntil(caches.open(VORRAT).then(v => v.addAll(DATEIEN))));
addEventListener('fetch', e => {
  const eigene = e.request.url.startsWith(registration.scope);
  if (eigene && e.request.method === 'GET') e.respondWith(holen(e.request));
});
