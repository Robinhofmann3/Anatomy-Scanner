// Rahmen der Anwendung: Startauswahl (Kinder / Erwachsene), Umschalter für
// Modus und Körpermodell und Knopf für den KI-Assistenten.
//   Kinder:     Entdecken, Organ-Party mit Glücksrad, einfacher Assistent
//   Erwachsene: Entdecken, Muskel-Atlas, Assistent für Gesundheit und Training
import { createViewerApi } from './viewerApi.js';
import { createAssistant } from './assistant.js';

const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
};

function segmented(options, onPick) {
    const wrap = el('div', 'shell-seg');
    const buttons = options.map(([value, caption]) => {
        const button = el('button', '', caption);
        button.type = 'button';
        button.dataset.value = value;
        button.addEventListener('click', () => onPick(value));
        wrap.append(button);
        return button;
    });
    return {
        element: wrap,
        set(value) { for (const button of buttons) button.classList.toggle('active', button.dataset.value === value); },
        disable(flag) { for (const button of buttons) button.disabled = flag; },
    };
}

export function createAppShell(deps) {
    const api = createViewerApi(deps);
    let mode = null;

    const assistant = createAssistant({ api, getMode: () => mode || 'adult' });
    // KI-Zugang: ai-config.js (im Git, gemeinsamer Proxy ohne Schlüssel) und
    // ai-config.local.js (nicht im Git, eigener Schlüssel, hat Vorrang)
    import('../ai-config.js').catch(() => {})
        .then(() => import('../ai-config.local.js').catch(() => {}))
        .then(() => assistant.restart());

    // ---------- Leiste oben links unter den Spiel-Knöpfen
    const bar = el('div', 'shell-bar');
    const modeSwitch = segmented([['kids', 'Kinder'], ['adult', 'Erwachsene']], value => setMode(value));
    const bodySwitch = segmented([['male', 'Männlich'], ['female', 'Weiblich']], async value => {
        bodySwitch.disable(true);
        try { await api.setBody(value); } finally { bodySwitch.disable(false); bodySwitch.set(api.bodyType()); }
    });
    const aiButton = el('button', 'shell-ai', 'KI-Assistent');
    aiButton.type = 'button';
    aiButton.addEventListener('click', () => assistant.toggle());
    const talkButton = el('button', 'shell-ai', 'Sprechen');
    talkButton.type = 'button';
    talkButton.title = 'Frage oder Befehl einsprechen';
    talkButton.addEventListener('click', () => assistant.listen());
    bar.append(modeSwitch.element, bodySwitch.element, aiButton, talkButton);
    document.body.append(bar);
    bodySwitch.set('male');
    // Auswahl im Panel (Dropdown) und Umschalter synchron halten
    document.addEventListener('change', event => {
        if (event.target?.id === 'body-model') bodySwitch.set(event.target.value);
    });
    document.addEventListener('anatomy:body', event => bodySwitch.set(event.detail));

    function setMode(next) {
        if (mode === next) return;
        mode = next;
        document.body.classList.toggle('mode-kids', mode === 'kids');
        document.body.classList.toggle('mode-adult', mode === 'adult');
        modeSwitch.set(mode);
        aiButton.textContent = mode === 'kids' ? 'Frag den Körper' : 'KI-Assistent';
        assistant.restart();
    }

    // ---------- Startauswahl
    const start = el('div', 'shell-start');
    const card = el('div', 'shell-start-card');
    card.append(el('h1', '', 'Anatomy-Scanner'), el('p', 'shell-lead', 'Wer schaut heute in den Körper?'));
    const choices = el('div', 'shell-choices');
    for (const [value, heading, text] of [
        ['kids', 'Kinder', 'Den Körper entdecken, Organe finden und in der Organ-Party gegeneinander spielen.'],
        ['adult', 'Erwachsene', 'Organe und Muskeln im Detail, Fragen zur Gesundheit und Trainingspläne mit dem KI-Assistenten.'],
    ]) {
        const choice = el('button', `shell-choice ${value}`);
        choice.type = 'button';
        choice.append(el('strong', '', heading), el('span', '', text));
        choice.addEventListener('click', () => { setMode(value); start.remove(); });
        choices.append(choice);
    }
    card.append(choices);
    start.append(card);
    document.body.append(start);

    // Lupe nur zeigen, wenn die Haut sichtbar ist; ohne Haut verdeckt sie nur
    const ring = deps.organGame?.stage?.magnifier;
    setInterval(() => {
        if (!ring || document.body.classList.contains('game-active')) return;
        const skin = document.querySelector('.category-panel input[value="skin"]');
        const on = !skin || skin.checked;
        ring.visible = on;
        const overlay = document.getElementById('magnifier-controls');
        if (overlay) overlay.style.display = on ? '' : 'none';
    }, 300);

    // Für Tests in der Browser-Konsole
    window.anatomyApp = { api, assistant, setMode, get mode() { return mode; } };
    return window.anatomyApp;
}
