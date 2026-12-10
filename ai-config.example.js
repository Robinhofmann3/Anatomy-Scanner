// Vorlage für den KI-Zugang. Kopieren als ai-config.local.js (wird nicht eingecheckt)
// und Schlüssel eintragen. Alternativ im Assistenten unter „Einstellungen“ eingeben.
window.ANATOMY_AI_CONFIG = {
    provider: 'openai',                    // 'openai' (OpenAI-kompatibel) oder 'anthropic'
    baseUrl: 'https://api.openai.com/v1',  // bei Hochschul-Gateways deren Basis-URL
    model: 'gpt-4o-mini',
    apiKey: '',
};
