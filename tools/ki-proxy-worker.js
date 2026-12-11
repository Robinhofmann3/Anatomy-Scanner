// KI-Proxy mit Router als Cloudflare Worker (kostenloser Tarif reicht).
// Die Schlüssel liegen nur hier als Secrets, nie im Browser und nie im Git.
// Die App schickt ihre Anfragen an diese Adresse. Der Worker probiert die
// Modelle der Reihe nach durch: Ist eines ausgelastet (429) oder gestört
// (5xx, 404), nimmt er automatisch das nächste.
//
// Variablen im Worker (Settings, Variables and Secrets):
//   GWDG_API_KEY        Secret, Schlüssel aus saia.gwdg.de/keys (erste Wahl)
//   GWDG_MODELS         Text, optional, Reihenfolge der GWDG-Modelle
//   GEMINI_API_KEY      Secret, Schlüssel aus Google AI Studio
//   OPENROUTER_API_KEY  Secret, Schlüssel von openrouter.ai (optional, kostenlos)
//   ALLOWED_ORIGINS     Text, erlaubte Seiten, z. B. "http://localhost:*,http://127.0.0.1:*"
//   GEMINI_MODELS       Text, optional, Reihenfolge der Gemini-Modelle
//   OPENROUTER_MODELS   Text, optional, Reihenfolge der OpenRouter-Modelle

const PROVIDERS = [
    {
        name: 'gwdg',   // Hochschulzugang (GWDG / KISSKI, Chat AI), erste Wahl
        url: 'https://chat-ai.academiccloud.de/v1/chat/completions',
        key: env => env.GWDG_API_KEY,
        models: env => env.GWDG_MODELS || 'openai-gpt-oss-120b,meta-llama-3.1-8b-instruct',
    },
    {
        name: 'gemini',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        key: env => env.GEMINI_API_KEY,
        models: env => env.GEMINI_MODELS || 'gemini-flash-latest,gemini-flash-lite-latest',
    },
    {
        name: 'openrouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        key: env => env.OPENROUTER_API_KEY,
        models: env => env.OPENROUTER_MODELS || 'openrouter/free',
    },
];

// Bei diesen Antworten lohnt sich der nächste Versuch (auch 401/403: Modell für diesen Schlüssel nicht freigegeben)
const RETRY = new Set([401, 403, 404, 408, 429, 500, 502, 503, 504]);

function originAllowed(origin, list) {
    if (!list.length) return true;
    return list.some(entry => (entry.endsWith('*') ? origin.startsWith(entry.slice(0, -1)) : origin === entry));
}

function routes(env) {
    return PROVIDERS.filter(provider => provider.key(env)).flatMap(provider =>
        provider.models(env).split(',').map(model => model.trim()).filter(Boolean)
            .map(model => ({ provider, model })));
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
            'Access-Control-Expose-Headers': 'X-KI-Modell',
            'Vary': 'Origin',
        };
        const reply = (text, status) => new Response(text, { status, headers: cors });
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
        if (!ok) return reply('Seite nicht freigegeben', 403);
        const url = new URL(request.url);
        if (request.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) return reply('Nicht gefunden', 404);
        const text = await request.text();
        if (text.length > 200000) return reply('Anfrage zu groß', 413);
        let body;
        try { body = JSON.parse(text); } catch { return reply('Ungültiges JSON', 400); }

        const list = routes(env);
        if (!list.length) return reply('Im Worker ist kein Schlüssel hinterlegt', 500);
        const failures = [];
        for (const { provider, model } of list) {
            const upstream = await fetch(provider.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.key(env)}` },
                body: JSON.stringify({ ...body, model }),
            });
            if (upstream.ok) {
                return new Response(upstream.body, {
                    status: 200,
                    headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'application/json', 'X-KI-Modell': `${provider.name}/${model}` },
                });
            }
            const detail = (await upstream.text()).slice(0, 300);
            failures.push(`${provider.name}/${model}: ${upstream.status}`);
            if (!RETRY.has(upstream.status)) {
                return new Response(detail, { status: upstream.status, headers: { ...cors, 'Content-Type': 'application/json' } });
            }
        }
        return reply(`Alle Modelle ausgelastet oder gestört: ${failures.join('; ')}`, 429);
    },
};
