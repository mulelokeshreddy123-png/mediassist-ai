const fetch = require('node-fetch');

// Simple in-memory TTL cache keyed by rounded lat/lng/radius so we don't
// hammer the public Overpass endpoint. TTL configurable via .env (~60s default).
const cache = new Map();
const TTL_MS = (Number(process.env.OVERPASS_CACHE_TTL_SECONDS) || 60) * 1000;

function cacheKey(lat, lng, radius) {
  return `${lat.toFixed(3)}:${lng.toFixed(3)}:${radius}`;
}

function buildQuery(lat, lng, radiusMeters) {
  return `
    [out:json][timeout:25];
    (
      node["amenity"~"^(hospital|clinic)$"](around:${radiusMeters},${lat},${lng});
      way["amenity"~"^(hospital|clinic)$"](around:${radiusMeters},${lat},${lng});
    );
    out center tags;
  `;
}

async function queryOverpass(lat, lng, radiusMeters) {
  const endpoint = process.env.OVERPASS_ENDPOINT || 'https://overpass-api.de/api/interpreter';
  const res = await fetch(endpoint, {
    method: 'POST',
    body: buildQuery(lat, lng, radiusMeters),
    headers: { 'Content-Type': 'text/plain' }
  });
  if (!res.ok) throw new Error(`Overpass request failed: ${res.status}`);
  const data = await res.json();
  return (data.elements || []).map((el) => {
    const center = el.center || { lat: el.lat, lon: el.lon };
    return {
      id: `${el.type}/${el.id}`,
      name: el.tags?.name || 'Unnamed facility',
      amenity: el.tags?.amenity,
      emergency: el.tags?.emergency === 'yes',
      phone: el.tags?.phone || el.tags?.['contact:phone'] || null,
      address: [el.tags?.['addr:housenumber'], el.tags?.['addr:street'], el.tags?.['addr:city']]
        .filter(Boolean).join(', '),
      lat: center.lat,
      lng: center.lon,
      tags: el.tags || {}
    };
  }).filter((h) => h.lat && h.lng);
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

// Auto-expands search radius if fewer than 3 results, as required by spec.
async function findNearbyHospitals(lat, lng, initialRadiusMeters = 3000) {
  let radius = initialRadiusMeters;
  let results = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const key = cacheKey(lat, lng, radius);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < TTL_MS) {
      results = cached.data;
    } else {
      results = await queryOverpass(lat, lng, radius);
      cache.set(key, { data: results, at: Date.now() });
    }
    if (results.length >= 3) break;
    radius *= 2; // widen and retry
  }

  return results
    .map((h) => ({ ...h, distanceKm: Number(haversineKm(lat, lng, h.lat, h.lng).toFixed(2)) }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

module.exports = { findNearbyHospitals };
