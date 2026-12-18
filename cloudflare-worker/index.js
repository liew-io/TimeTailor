const ALLOWED_ORIGINS = new Set([
  'https://liew-io.github.io',
  'http://localhost:3000'
]);
const ORS_BASE = 'https://api.heigit.org/openrouteservice';
const PELIAS_BASE = 'https://api.heigit.org/pelias/v1';

function json(data, status, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin'
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return new Response(status === 204 ? null : JSON.stringify(data), {status, headers});
}

async function orsFetch(url, options, key) {
  const headers = new Headers(options?.headers || {});
  headers.set('Authorization', key);
  if (options?.body) headers.set('Content-Type', 'application/json');
  return fetch(url, {...options, headers});
}

async function resolveLocation(label, coordinates, key) {
  if (Array.isArray(coordinates) && coordinates.length === 2 && coordinates.every(Number.isFinite)) {
    const [lon, lat] = coordinates;
    if (lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90) return [lon, lat];
  }
  const url = new URL(`${PELIAS_BASE}/search`);
  url.searchParams.set('text', label);
  url.searchParams.set('focus.point.lat', '2.29');
  url.searchParams.set('focus.point.lon', '111.83');
  url.searchParams.set('boundary.country', 'MYS');
  url.searchParams.set('size', '1');
  const response = await orsFetch(url, undefined, key);
  if (!response.ok) throw new Error('Place lookup failed. Check the ORS key and location.');
  const payload = await response.json();
  const point = payload.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(point) || point.length < 2) throw new Error(`Could not find a route location for: ${label}`);
  return point;
}


async function photonAutocomplete(query) {
  const search = new URL('https://photon.komoot.io/api/');
  search.searchParams.set('q', query);
  search.searchParams.set('lat', '2.29');
  search.searchParams.set('lon', '111.83');
  search.searchParams.set('limit', '6');
  search.searchParams.set('lang', 'en');
  const response = await fetch(search, {headers: {'Accept-Language': 'en'}});
  if (!response.ok) return [];
  const body = await response.json();
  return (body.features || []).map(feature => {
    const properties = feature.properties || {};
    const label = [properties.name, properties.street, properties.city || properties.locality,
      properties.state, properties.country].filter(Boolean).filter((part, index, all) => all.indexOf(part) === index).join(', ');
    return {label, coordinates: feature.geometry?.coordinates};
  }).filter(item => item.label && Array.isArray(item.coordinates));
}

export default {
  async fetch(request, env) {
    const requestOrigin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.has(requestOrigin)) return json({error: 'Origin not allowed.'}, 403);
    if (request.method === 'OPTIONS') return json({}, 204, requestOrigin);
    const url = new URL(request.url);
    try {
      if (request.method === 'GET' && url.pathname.endsWith('/health')) {
        return json({ready: true, placeSearch: true, routing: Boolean(env.ORS_API_KEY)}, 200, requestOrigin);
      }

      if (request.method === 'GET' && url.pathname.endsWith('/autocomplete')) {
        const query = (url.searchParams.get('q') || '').trim();
        if (query.length < 2 || query.length > 160) return json({features: []}, 200, requestOrigin);
        let features = [];
        if (env.ORS_API_KEY) {
          const search = new URL(`${PELIAS_BASE}/autocomplete`);
          search.searchParams.set('text', query);
          search.searchParams.set('focus.point.lat', '2.29');
          search.searchParams.set('focus.point.lon', '111.83');
          search.searchParams.set('boundary.country', 'MYS');
          search.searchParams.set('size', '6');
          const response = await orsFetch(search, undefined, env.ORS_API_KEY);
          if (response.ok) {
            const body = await response.json();
            features = (body.features || []).map(feature => ({
              label: feature.properties?.label || feature.properties?.name,
              coordinates: feature.geometry?.coordinates
            })).filter(item => item.label && Array.isArray(item.coordinates));
          }
        }
        if (!features.length) features = await photonAutocomplete(query);
        return json({features}, 200, requestOrigin);
      }

      if (!env.ORS_API_KEY) return json({error: 'Worker secret ORS_API_KEY is not configured.'}, 503, requestOrigin);

      if (request.method === 'POST' && url.pathname.endsWith('/matrix')) {
        const body = await request.json();
        if (!Array.isArray(body.locations) || body.locations.length < 2 || body.locations.length > 25) {
          return json({error: 'Provide between 2 and 25 locations.'}, 400, requestOrigin);
        }
        const locations = await Promise.all(body.locations.map(item => {
          const label = String(item?.label || '').trim().slice(0, 200);
          if (!label) throw new Error('Each route location needs a label.');
          return resolveLocation(label, item.coordinates, env.ORS_API_KEY);
        }));
        const response = await orsFetch(`${ORS_BASE}/v2/matrix/driving-car`, {
          method: 'POST',
          body: JSON.stringify({locations, metrics: ['duration'], units: 'm'})
        }, env.ORS_API_KEY);
        if (!response.ok) return json({error: 'Route matrix is temporarily unavailable.'}, 502, requestOrigin);
        const matrix = await response.json();
        return json({durations: matrix.durations}, 200, requestOrigin);
      }
      return json({error: 'Not found.'}, 404, requestOrigin);
    } catch (error) {
      return json({error: error.message || 'Route request failed.'}, 400, requestOrigin);
    }
  }
};

