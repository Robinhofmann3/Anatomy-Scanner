// KI-Anbindung: schickt den Chatverlauf an ein Sprachmodell und gibt Text
// und Werkzeugaufrufe zurück. Zwei Schnittstellen werden unterstützt:
//   'openai'    – OpenAI-kompatibel (/chat/completions), passt auch für viele
//                 Hochschul- und Open-Source-Gateways
//   'anthropic' – Anthropic Messages API (/messages)
// Die Zugangsdaten stehen nur im Browser (localStorage) oder in der lokalen,
// nicht eingecheckten Datei ai-config.local.js.

const STORAGE_KEY = 'anatomy.ai.config';

export const DEFAULTS = {
    openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    anthropic: { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5' },
};

export function loadConfig() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { /* leer */ }
    const file = window.ANATOMY_AI_CONFIG || {};
    const provider = stored.provider || file.provider || 'openai';
    return {
        provider,
        baseUrl: stored.baseUrl || file.baseUrl || DEFAULTS[provider].baseUrl,
        model: stored.model || file.model || DEFAULTS[provider].model,
        apiKey: stored.apiKey || file.apiKey || '',
    };
}

export function saveConfig(config) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch { /* privat-Modus */ }
}

// Direkte Anbieter brauchen einen Schlüssel im Browser. Ein eigener Proxy
// (tools/ki-proxy-worker.js) hält den Schlüssel auf dem Server, dann bleibt
// apiKey hier leer und die App funktioniert bei allen ohne Einrichtung.
const DIRECT = /api\.openai\.com|generativelanguage\.googleapis\.com|api\.anthropic\.com|api\.groq\.com/;

export function clearConfig() {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* egal */ }
}

export function isConfigured(config = loadConfig()) {
    return Boolean(config.baseUrl && config.model && (config.apiKey || !DIRECT.test(config.baseUrl)));
}

// Ein Gespräch mit Werkzeugen. tools: [{ name, description, parameters, run(args) }]
// Gibt { send(text) } zurück; send liefert die Antwort als Text.
export function createConversation({ system, tools, onTool, onModel }) {
    const config = loadConfig();
    const history = [];
    const byName = new Map(tools.map(tool => [tool.name, tool]));

    async function runTool(name, args) {
        const tool = byName.get(name);
        if (!tool) return { ok: false, error: `Unbekanntes Werkzeug ${name}` };
        onTool?.(name, args);
        try {
            return await tool.run(args || {});
        } catch (error) {
            return { ok: false, error: String(error.message || error) };
        }
    }

    async function post(url, headers, body) {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify(body),
        });
        const routed = response.headers.get('X-KI-Modell');   // vom Proxy gewähltes Modell
        if (routed) onModel?.(routed);
        if (!response.ok) {
            const detail = await response.text().catch(() => '');
            throw new Error(`KI-Dienst antwortet mit ${response.status}. ${detail.slice(0, 200)}`);
        }
        return response.json();
    }

    // ---------- OpenAI-kompatibel
    async function sendOpenAI(text) {
        history.push({ role: 'user', content: text });
        const toolDefs = tools.map(tool => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.parameters },
        }));
        for (let round = 0; round < 6; round++) {
            const data = await post(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`,
                config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
                { model: config.model, temperature: 0.4, messages: [{ role: 'system', content: system() }, ...history], tools: toolDefs });
            const message = data.choices?.[0]?.message;
            if (!message) throw new Error('Leere Antwort vom KI-Dienst');
            history.push(message);
            const calls = message.tool_calls || [];
            if (!calls.length) return message.content || '';
            for (const call of calls) {
                let args = {};
                try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* bleibt leer */ }
                const result = await runTool(call.function.name, args);
                history.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
            }
        }
        return 'Ich habe die Anfrage nicht abschließen können.';
    }

    // ---------- Anthropic Messages API
    async function sendAnthropic(text) {
        history.push({ role: 'user', content: text });
        const toolDefs = tools.map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.parameters }));
        for (let round = 0; round < 6; round++) {
            const data = await post(`${config.baseUrl.replace(/\/$/, '')}/messages`, {
                'x-api-key': config.apiKey,
                'anthropic-version': '2023-06-01',
                'anthropic-dangerous-direct-browser-access': 'true',
            }, { model: config.model, max_tokens: 1200, system: system(), messages: history, tools: toolDefs });
            const blocks = data.content || [];
            history.push({ role: 'assistant', content: blocks });
            const calls = blocks.filter(block => block.type === 'tool_use');
            if (!calls.length) return blocks.filter(block => block.type === 'text').map(block => block.text).join('\n');
            const results = [];
            for (const call of calls) {
                const result = await runTool(call.name, call.input);
                results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result) });
            }
            history.push({ role: 'user', content: results });
        }
        return 'Ich habe die Anfrage nicht abschließen können.';
    }

    return {
        config,
        send: text => (config.provider === 'anthropic' ? sendAnthropic(text) : sendOpenAI(text)),
    };
}
