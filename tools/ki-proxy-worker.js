// KI-Proxy als Cloudflare Worker (kostenloser Tarif reicht).
// Der API-Schlüssel liegt nur hier als Secret GEMINI_API_KEY, nie im Browser
// und nie im Git. Die App schickt ihre Anfragen an diese Adresse statt direkt
// an Google, der Worker hängt den Schlüssel an und reicht die Antwort durch.
//
// Variablen im Worker (Settings, Variables and Secrets):
//   GEMINI_API_KEY   Secret, der Schlüssel aus Google AI Studio
//   ALLOWED_ORIGINS  Text, erlaubte Seiten, z. B. "http://localhost:*,http://127.0.0.1:*"
//   MODEL            optional, erzwingt ein Modell, z. B. "gemini-flash-latest"

const UPSTREAM = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

function originAllowed(origin, list) {
    if (!list.length) return true;
    return list.some(entry => (entry.endsWith('*') ? origin.startsWith(entry.slice(0, -1)) : origin === entry));
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
        const ok = originAllowed(origin, allowed);
        const cors = {
            'Access-Control-Allow-Origin': ok && origin ? origin : 'null',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            'Vary': 'Origin',
        };
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
        if (!ok) return new Response('Seite nicht freigegeben', { status: 403, headers: cors });
        const url = new URL(request.url);
        if (request.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
            return new Response('Nicht gefunden', { status: 404, headers: cors });
        }
        const text = await request.text();
        if (text.length > 200000) return new Response('Anfrage zu groß', { status: 413, headers: cors });
        let body;
        try { body = JSON.parse(text); } catch { return new Response('Ungültiges JSON', { status: 400, headers: cors }); }
        if (env.MODEL) body.model = env.MODEL;
        const upstream = await fetch(UPSTREAM, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GEMINI_API_KEY}` },
            body: JSON.stringify(body),
        });
        return new Response(upstream.body, {
            status: upstream.status,
            headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'application/json' },
        });
    },
};
