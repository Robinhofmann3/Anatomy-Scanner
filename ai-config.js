// Gemeinsamer KI-Zugang für das Team: Proxy auf Cloudflare (tools/ki-proxy-worker.js).
// Hier steht bewusst kein Schlüssel; der liegt nur im Worker als Secret.
// Eigener Zugang für Tests: ai-config.local.js (nicht im Git) oder „Einstellungen“ im Assistenten.
window.ANATOMY_AI_CONFIG = {
    provider: 'openai',
    baseUrl: 'https://anatomyscanner.hubeybalci.workers.dev/v1',
    model: 'gemini-flash-latest',
    apiKey: '',
};
