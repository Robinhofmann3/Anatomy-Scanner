// KI-Assistent: Chatfenster, Werkzeuge für die Oberfläche und Offline-Modus.
// Die KI steuert den Viewer ausschließlich über die Werkzeuge unten
// (Function Calling); was sie antwortet, erscheint im Chat.
import { createConversation, loadConfig, saveConfig, clearConfig, isConfigured, DEFAULTS } from './aiClient.js';

const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
};

// Kleine Markdown-Darstellung: **fett**, Listen, Absätze. Alles andere wird escaped.
function renderText(text) {
    const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const out = [];
    let list = null;
    for (const raw of String(text).split('\n')) {
        const line = raw.trim();
        const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
        if (item) {
            const tag = /^\d/.test(line) ? 'ol' : 'ul';
            if (!list || list.tag !== tag) { if (list) out.push(`</${list.tag}>`); list = { tag }; out.push(`<${tag}>`); }
            out.push(`<li>${inline(item[1])}</li>`);
            continue;
        }
        if (list) { out.push(`</${list.tag}>`); list = null; }
        if (/^#{1,4}\s/.test(line)) out.push(`<p><strong>${inline(line.replace(/^#+\s*/, ''))}</strong></p>`);
        else if (line) out.push(`<p>${inline(line)}</p>`);
    }
    if (list) out.push(`</${list.tag}>`);
    return out.join('');
}

const CHIPS = {
    kids: ['Wo ist das Herz?', 'Was macht der Magen?', 'Zeig mir die Knochen', 'Weiblicher Körper', 'Spiel starten'],
    adult: ['Zeig mir die Leber', 'Was macht die Bauchspeicheldrüse?', 'Trainingsplan für einen starken Rücken', 'Weibliches Modell zeigen', 'Ansicht zurücksetzen'],
};

export function createAssistant({ api, getMode }) {
    let atlasInfo = '';
    fetch('./Data/muscle-atlas.json').then(r => r.json()).then(data => {
        atlasInfo = data.regions.flatMap(region => region.groups.map(group => {
            const exercises = [group.main, ...(group.alternatives || [])].filter(Boolean).map(ex => ex.name).join(', ');
            return `${group.id} (${group.label}): ${exercises}`;
        })).join('\n');
    }).catch(() => {});

    // ---------- Oberfläche
    const panel = el('section', 'ai-panel');
    panel.setAttribute('aria-label', 'KI-Assistent');
    const head = el('header', 'ai-head');
    const title = el('h2', '', 'KI-Assistent');
    const status = el('span', 'ai-status');
    const speakButton = el('button', 'ai-icon', 'Vorlesen');
    speakButton.type = 'button';
    const settingsButton = el('button', 'ai-icon', 'Einstellungen');
    const closeButton = el('button', 'ai-icon', '✕');
    closeButton.setAttribute('aria-label', 'Schließen');
    head.append(title, status, speakButton, settingsButton, closeButton);
    const log = el('div', 'ai-log');
    log.setAttribute('role', 'log');
    const chips = el('div', 'ai-chips');
    const form = el('form', 'ai-input');
    const input = el('textarea');
    input.rows = 2;
    input.placeholder = 'Frage stellen oder Befehl eingeben …';
    const send = el('button', 'ai-send', 'Senden');
    send.type = 'submit';
    const mic = el('button', 'ai-mic');
    mic.type = 'button';
    mic.title = 'Diktieren';
    mic.setAttribute('aria-label', 'Diktieren');
    mic.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg>';
    form.append(mic, input, send);
    const settings = el('form', 'ai-settings');
    panel.append(head, log, chips, form, settings);
    document.body.append(panel);

    function buildSettings() {
        const config = loadConfig();
        settings.replaceChildren();
        settings.append(el('h3', '', 'Verbindung zum Sprachmodell'));
        const field = (label, control) => { const wrap = el('label', '', label); wrap.append(control); settings.append(wrap); return control; };
        const provider = field('Schnittstelle', el('select'));
        for (const [value, caption] of [['openai', 'OpenAI-kompatibel (/chat/completions)'], ['anthropic', 'Anthropic (/messages)']]) {
            const option = el('option', '', caption); option.value = value; provider.append(option);
        }
        provider.value = config.provider;
        const baseUrl = field('Basis-URL', el('input')); baseUrl.value = config.baseUrl;
        const model = field('Modell', el('input')); model.value = config.model;
        const key = field('API-Schlüssel', el('input')); key.type = 'password'; key.value = config.apiKey; key.autocomplete = 'off';
        provider.addEventListener('change', () => { baseUrl.value = DEFAULTS[provider.value].baseUrl; model.value = DEFAULTS[provider.value].model; });
        settings.append(el('p', 'ai-hint', 'Normalerweise ist hier nichts nötig: die App nutzt den Team-Zugang. Ein eigener Schlüssel bleibt nur in diesem Browser gespeichert.'));
        const row = el('div', 'ai-row');
        const save = el('button', 'ai-send', 'Speichern'); save.type = 'submit';
        const cancel = el('button', 'ai-icon', 'Abbrechen'); cancel.type = 'button';
        cancel.addEventListener('click', () => panel.classList.remove('settings-open'));
        const standard = el('button', 'ai-icon', 'Team-Zugang verwenden'); standard.type = 'button';
        standard.title = 'Eigene Einstellungen löschen und den gemeinsamen Proxy nutzen';
        standard.addEventListener('click', () => { clearConfig(); panel.classList.remove('settings-open'); restart(); });
        row.append(save, standard, cancel);
        settings.append(row);
        settings.onsubmit = event => {
            event.preventDefault();
            saveConfig({ provider: provider.value, baseUrl: baseUrl.value.trim(), model: model.value.trim(), apiKey: key.value.trim() });
            panel.classList.remove('settings-open');
            restart();
        };
    }
    settingsButton.addEventListener('click', () => { buildSettings(); panel.classList.toggle('settings-open'); });
    closeButton.addEventListener('click', () => close());

    function bubble(role, text) {
        const node = el('div', `ai-msg ${role}`);
        if (role === 'bot') node.innerHTML = renderText(text); else node.textContent = text;
        log.append(node);
        log.scrollTop = log.scrollHeight;
        return node;
    }
    function action(text) { bubble('act', text); }

    // ---------- Werkzeuge für die KI
    const tools = () => {
        const mode = getMode();
        const list = [
            {
                name: 'show_structures',
                description: 'Blendet Körperstrukturen ein oder aus. names sind deutsche Namen oder ids aus der Strukturliste (z. B. "Haut", "Herz", "Skelett", "Leber", "Muskeln"). mode: "only" zeigt nur diese, "add" nimmt sie dazu, "remove" blendet sie aus.',
                parameters: { type: 'object', properties: { names: { type: 'array', items: { type: 'string' } }, mode: { type: 'string', enum: ['only', 'add', 'remove'] } }, required: ['names'] },
                run: ({ names, mode: how }) => api.setStructures(names || [], how || 'only'),
            },
            {
                name: 'focus_structure',
                description: 'Zeigt eine einzelne Struktur (Organ, Organgruppe, Muskelgruppe) allein und fährt die Kamera nah heran. Für Fragen wie „Wo ist …?“ oder „Zeig mir …“.',
                parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
                run: ({ name }) => api.focus(name),
            },
            {
                name: 'set_body_model',
                description: 'Wechselt zwischen männlichem und weiblichem Körpermodell.',
                parameters: { type: 'object', properties: { body: { type: 'string', enum: ['male', 'female'] } }, required: ['body'] },
                run: ({ body }) => api.setBody(body),
            },
            {
                name: 'reset_view',
                description: 'Setzt Kamera und Ansicht auf die Ausgangsposition zurück.',
                parameters: { type: 'object', properties: {} },
                run: () => api.resetView(),
            },
            {
                name: 'list_structures',
                description: 'Liefert alle aktuell schaltbaren Strukturen mit id, Namen und Sichtbarkeit.',
                parameters: { type: 'object', properties: {} },
                run: () => ({ ok: true, structures: api.listStructures() }),
            },
        ];
        if (mode === 'adult') list.push({
            name: 'open_muscle_atlas',
            description: 'Öffnet den Muskel-Atlas mit Übungsanleitungen, optional direkt bei einer Muskelgruppe (id aus der Übungsliste, z. B. "latissimus", "bizeps", "quadrizeps").',
            parameters: { type: 'object', properties: { group: { type: 'string' } } },
            run: ({ group }) => { close(); return api.openMuscleAtlas(group); },
        });
        if (mode === 'kids') list.push({
            name: 'start_game',
            description: 'Startet die Organ-Party, die Spielesammlung mit Glücksrad.',
            parameters: { type: 'object', properties: {} },
            run: () => { close(); return api.startGame(); },
        });
        return list;
    };

    function systemPrompt() {
        const mode = getMode();
        const structures = api.listStructures().map(item => item.label).join(', ');
        const common = [
            'Du bist der Assistent im Anatomy-Scanner, einem interaktiven 3D-Körper im Browser (Hochschule Mainz).',
            `Aktuelles Körpermodell: ${api.bodyType() === 'female' ? 'weiblich' : 'männlich'}.`,
            `Schaltbare Strukturen: ${structures}.`,
            'Wenn eine Frage einen Körperteil betrifft, zeige ihn mit focus_structure, bevor du antwortest. Nutze die Werkzeuge, statt Bedienschritte zu beschreiben.',
            'Antworte auf Deutsch, kurz und klar.',
        ];
        if (mode === 'kids') return [...common,
            'Du sprichst mit Kindern zwischen 8 und 12 Jahren. Höchstens drei kurze Sätze, freundlich, mit einem Vergleich aus dem Alltag. Keine Angst machen.',
            'Bei Fragen zu Krankheiten oder Verletzungen: einfach erklären und sagen, dass sie mit ihren Eltern oder einer Ärztin sprechen sollen.',
        ].join('\n');
        return [...common,
            'Du sprichst mit Erwachsenen: Gesundheitsfragen, Funktion von Organen, Training und Fitness.',
            'Du stellst keine Diagnosen. Bei Beschwerden, Schmerzen oder Medikamentenfragen empfiehlst du ärztliche Abklärung, bei Notfällen die 112.',
            'Trainingspläne: frage, wenn nötig, kurz nach Ziel, Erfahrung und Tagen pro Woche. Baue den Plan aus diesen Übungen des Muskel-Atlas und nenne die Muskelgruppen; biete an, die Übung im Muskel-Atlas zu öffnen:',
            atlasInfo || '(Übungsliste wird geladen)',
        ].join('\n');
    }

    // ---------- Offline-Modus ohne Schlüssel: einfache Befehle
    async function offline(text) {
        const t = text.toLowerCase();
        if (/zur(ü|ue)ck|reset|ausgangs/.test(t)) { api.resetView(); return 'Ansicht zurückgesetzt.'; }
        if (/\b(frau|weiblich)/.test(t)) { await api.setBody('female'); return 'Weibliches Modell ist eingeblendet.'; }
        if (/\b(mann|männlich|maennlich)/.test(t)) { await api.setBody('male'); return 'Männliches Modell ist eingeblendet.'; }
        if (/spiel/.test(t) && getMode() === 'kids') { close(); api.startGame(); return 'Los geht die Organ-Party!'; }
        if (/muskel-?atlas|übung|uebung|trainingsplan/.test(t) && getMode() === 'adult') {
            close(); await api.openMuscleAtlas();
            return 'Ich habe den Muskel-Atlas geöffnet. Für persönliche Trainingspläne braucht der Assistent eine KI-Verbindung (Einstellungen).';
        }
        const hide = /\b(aus|ausblenden|weg|verstecke?)\b/.test(t);
        const items = api.listStructures().filter(item => item.label.length > 2 && t.includes(item.label.toLowerCase()));
        const words = t.replace(/[?!.,]/g, ' ').split(/\s+/).filter(word => word.length > 3);
        const guess = items[0] || words.map(word => api.resolve(word.replace(/(en|n|e|s)$/, ''))).find(Boolean);
        if (guess) {
            if (hide) { await api.setStructures([guess.id], 'remove'); return `${guess.label} ausgeblendet.`; }
            const result = await api.focus(guess.id);
            return result.ok ? `Hier siehst du: ${result.shown}.` : result.error;
        }
        return 'Ohne KI-Verbindung verstehe ich nur einfache Befehle, zum Beispiel „Zeig mir das Herz“, „Weibliches Modell“ oder „Ansicht zurücksetzen“. Den Zugang trägst du unter Einstellungen ein.';
    }

    // ---------- Sprache: Spracheingabe (Web Speech API) und Vorlesen
    // Die Spracherkennung wandelt nur Sprache in Text um. Verstanden wird der
    // Text danach genauso wie getippte Eingaben, also frei formuliert über die KI.
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognizer = null;
    let listening = false;
    let speakAnswers = false;
    try { speakAnswers = localStorage.getItem('anatomy.ai.speak') === '1'; } catch { /* egal */ }

    function updateSpeakButton() {
        speakButton.classList.toggle('on', speakAnswers);
        speakButton.title = speakAnswers ? 'Antworten werden vorgelesen' : 'Antworten nicht vorlesen';
        speakButton.setAttribute('aria-pressed', String(speakAnswers));
    }
    speakButton.addEventListener('click', () => {
        speakAnswers = !speakAnswers;
        try { localStorage.setItem('anatomy.ai.speak', speakAnswers ? '1' : '0'); } catch { /* egal */ }
        if (!speakAnswers) speechSynthesis?.cancel();
        updateSpeakButton();
    });
    updateSpeakButton();

    function speak(text) {
        if (!speakAnswers || !window.speechSynthesis) return;
        const plain = String(text).replace(/\*\*/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, '').replace(/#+\s*/g, '');
        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(plain);
        utterance.lang = 'de-DE';
        const voice = speechSynthesis.getVoices().find(v => v.lang?.startsWith('de'));
        if (voice) utterance.voice = voice;
        speechSynthesis.speak(utterance);
    }

    // Diktat wie in Chat-Apps: Mikrofon an, frei sprechen (Pausen sind egal),
    // Mikrofon aus. Der Text bleibt im Feld und kann korrigiert werden;
    // gesendet wird erst mit Enter oder „Senden“.
    let base = '';        // Text, der vor dem Diktat schon im Feld stand
    let spoken = '';      // fertig erkannte Sätze dieses Diktats
    let sendAfterStop = false;

    function setListening(flag) {
        listening = flag;
        mic.classList.toggle('listening', flag);
        mic.title = flag ? 'Diktat beenden' : 'Diktieren';
        input.placeholder = flag
            ? 'Ich höre zu … Zum Beenden Mikrofon erneut klicken.'
            : 'Frage stellen oder Befehl eingeben …';
    }

    function startRecognizer() {
        recognizer = new Recognition();
        recognizer.lang = 'de-DE';
        recognizer.continuous = true;      // nicht nach der ersten Pause aufhören
        recognizer.interimResults = true;
        recognizer.maxAlternatives = 1;
        recognizer.onresult = event => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const part = event.results[i][0].transcript;
                if (event.results[i].isFinal) spoken += (spoken && !spoken.endsWith(' ') ? ' ' : '') + part.trim();
                else interim += part;
            }
            input.value = [base, spoken, interim.trim()].filter(Boolean).join(' ');
        };
        recognizer.onerror = event => {
            if (event.error === 'not-allowed') {
                bubble('err', 'Mikrofon ist blockiert. In der Adresszeile auf das Schloss klicken und das Mikrofon erlauben.');
                setListening(false);
            } else if (!['no-speech', 'aborted', 'network'].includes(event.error)) {
                bubble('err', `Spracheingabe: ${event.error}`);
            }
        };
        // Chrome beendet die Erkennung nach längerer Stille trotzdem;
        // solange das Diktat läuft, starten wir einfach neu.
        recognizer.onend = () => {
            if (listening) { try { startRecognizer(); } catch { setListening(false); } return; }
            finishDictation();
        };
        recognizer.start();
    }

    function stopListening() {
        if (!listening) return;
        setListening(false);
        recognizer?.stop();
    }

    function finishDictation() {
        const text = [base, spoken].filter(Boolean).join(' ').trim();
        input.value = text;
        if (sendAfterStop && text) { input.value = ''; ask(text); }
        sendAfterStop = false;
        if (!text) input.focus();
    }

    function listen() {
        if (!Recognition) {
            bubble('err', 'Spracheingabe gibt es in diesem Browser nicht. Bitte Chrome oder Edge verwenden.');
            return;
        }
        if (listening) { stopListening(); return; }
        window.speechSynthesis?.cancel();
        base = input.value.trim();
        spoken = '';
        sendAfterStop = false;
        setListening(true);
        startRecognizer();
    }
    mic.addEventListener('click', listen);
    if (!Recognition) mic.title = 'Spracheingabe nur in Chrome oder Edge';

    // ---------- Ablauf
    let conversation = null;
    let busy = false;
    const TOOL_TEXT = {
        show_structures: a => `Ansicht: ${(a.names || []).join(', ')}`,
        focus_structure: a => `Zeige ${a.name}`,
        set_body_model: a => (a.body === 'female' ? 'Wechsel auf weibliches Modell' : 'Wechsel auf männliches Modell'),
        reset_view: () => 'Ansicht zurückgesetzt',
        open_muscle_atlas: a => `Muskel-Atlas${a.group ? `: ${a.group}` : ''}`,
        start_game: () => 'Organ-Party startet',
    };

    function restart() {
        conversation = null;
        log.replaceChildren();
        const mode = getMode();
        title.textContent = mode === 'kids' ? 'Frag den Körper' : 'KI-Assistent';
        const online = isConfigured();
        status.textContent = online ? `${loadConfig().model}` : 'offline';
        status.classList.toggle('on', online);
        bubble('bot', mode === 'kids'
            ? 'Hallo! Frag mich, wo etwas im Körper liegt oder was es macht. Ich zeige es dir.'
            : 'Ich beantworte Fragen zum Körper, zeige Organe und Muskeln und stelle dir Trainingspläne aus dem Muskel-Atlas zusammen. Medizinische Diagnosen ersetze ich nicht.');
        chips.replaceChildren(...CHIPS[mode].map(text => {
            const chip = el('button', 'ai-chip', text);
            chip.type = 'button';
            chip.addEventListener('click', () => ask(text));
            return chip;
        }));
    }

    async function ask(text) {
        text = text.trim();
        if (!text || busy) return;
        busy = true;
        send.disabled = true;
        bubble('user', text);
        const thinking = bubble('wait', '…');
        try {
            let answer;
            if (isConfigured()) {
                conversation ||= createConversation({
                    system: systemPrompt,
                    tools: tools(),
                    onTool: (name, args) => action(TOOL_TEXT[name]?.(args) || name),
                    onModel: model => { status.textContent = model.split('/').pop(); status.title = `Antwort über ${model}`; },
                });
                answer = await conversation.send(text);
            } else {
                answer = await offline(text);
            }
            thinking.remove();
            bubble('bot', answer || 'Erledigt.');
            speak(answer || 'Erledigt.');
        } catch (error) {
            thinking.remove();
            console.error(error);
            bubble('err', `Fehler: ${error.message}`);
        } finally {
            busy = false;
            send.disabled = false;
        }
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        if (listening) {   // während des Diktats abschicken: Erkennung still beenden
            listening = false;
            setListening(false);
            if (recognizer) { recognizer.onend = null; recognizer.abort?.(); }
        }
        const text = input.value;
        input.value = '';
        ask(text);
    });
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
    });

    function open() { panel.classList.add('open'); input.focus(); }
    function close() { panel.classList.remove('open'); }

    restart();
    return {
        open, close, restart, ask,
        toggle: () => (panel.classList.contains('open') ? close() : open()),
        listen: () => { open(); listen(); },
    };
}
