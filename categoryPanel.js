import { getCategoryModels } from './anatomyCatalog.js';
import { getOrganDisplayGroups } from './organGroups.js';
import { getMuscleDisplayGroups } from './muscleGroups.js';

const LABELS = {
    body: 'Körper', skin: 'Haut', muscles: 'Muskeln', skeleton: 'Skelett',
    'skeleton.skull': 'Schädel', 'skeleton.axial': 'Wirbelsäule & Brustkorb',
    'skeleton.limbs': 'Arme, Beine & Gürtel', vessels: 'Blutgefäße',
    'vessels.arteries': 'Arterien', 'vessels.veins': 'Venen', organs: 'Organe',
    'organs.heart': 'Herz', 'organs.heart.walls': 'Wände',
    'organs.heart.valves': 'Klappen', 'organs.heart.other': 'Weitere Herzstrukturen',
    'organs.respiratory': 'Atmung', 'organs.digestive': 'Verdauung',
    'organs.urogenital': 'Harn- & Geschlechtsorgane', 'organs.nervous': 'Nervensystem',
    'organs.senses': 'Sinnesorgane', 'organs.endocrine': 'Hormondrüsen',
    'organs.lymphatic': 'Lymphatische Organe', unclassified: 'Nicht zugeordnet',
};

export function createCategoryPanel(catalog, onChange, options = {}) {
    const panel = document.createElement('aside');
    panel.className = 'category-panel';
    panel.setAttribute('aria-label', 'Anatomische Kategorien');
    const title = document.createElement('h2');
    title.textContent = 'Körper anzeigen';
    panel.append(title);
    if (options.onBodyChange) {
        const label = document.createElement('label');
        label.className = 'body-choice';
        label.textContent = 'Körpermodell';
        const select = document.createElement('select');
        select.id = 'body-model';
        select.setAttribute('aria-label', 'Körpermodell');
        for (const [value, caption] of [['male', 'Männlich'], ['female', 'Weiblich']]) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = caption;
            select.append(option);
        }
        select.value = options.bodyType;
        select.addEventListener('change', () => options.onBodyChange(select.value));
        label.append(select);
        panel.append(label);
    }
    const help = document.createElement('p');
    help.textContent = 'Gruppen aufklappen und ganze Organe auswählen, z. B. Dünndarm oder Leber. Zugehörige Modellteile werden gemeinsam geschaltet. Haut ausblenden, um das Innere zu sehen.';
    panel.append(help);
    const toolbar = document.createElement('div');
    toolbar.className = 'category-toolbar';
    panel.append(toolbar);
    const selected = new Set(options.initialSelection || [
        ...getCategoryModels(catalog, 'skin'), ...getCategoryModels(catalog, 'organs'),
    ].map(model => model.key));
    const rows = [];

    function refresh() {
        for (const { checkbox, models } of rows) {
            const count = models.filter(model => selected.has(model.key)).length;
            checkbox.checked = count > 0 && count === models.length;
            checkbox.indeterminate = count > 0 && count < models.length;
        }
        onChange(new Set(selected));
    }

    for (const [text, enable] of [['Alle', true], ['Keine', false]]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', () => {
            selected.clear();
            if (enable) for (const model of getCategoryModels(catalog, 'body')) selected.add(model.key);
            refresh();
        });
        toolbar.append(button);
    }

    function selectionLabel(models, caption, modelKey) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.disabled = models.length === 0;
        if (modelKey) checkbox.value = modelKey;
        const text = document.createElement('span');
        text.textContent = caption;
        label.append(checkbox, text);
        // Labels toggle selection; the disclosure triangle toggles expansion.
        label.addEventListener('click', event => event.stopPropagation());
        checkbox.addEventListener('change', () => {
            for (const model of models) {
                if (checkbox.checked) selected.add(model.key);
                else selected.delete(model.key);
            }
            refresh();
        });
        rows.push({ checkbox, models });
        return label;
    }

    function addDisplayGroup(group, container) {
        let row;
        let nested;
        if (group.children?.length) {
            const details = document.createElement('details');
            row = document.createElement('summary');
            nested = document.createElement('div');
            nested.className = 'category-children';
            details.append(row, nested);
            container.append(details);
        } else {
            row = document.createElement('div');
            row.className = 'category-leaf';
            container.append(row);
        }
        row.append(selectionLabel(group.models, `${group.label} (${group.models.length})`, group.id));
        for (const child of group.children || []) addDisplayGroup(child, nested);
    }

    function addCategory(category, container) {
        const children = catalog.categories.filter(child => child.parentId === category.id);
        const models = getCategoryModels(catalog, category.id);
        const directModels = models.filter(model => model.categoryId === category.id);
        const displayGroups = category.id === 'muscles'
            ? getMuscleDisplayGroups(directModels) : getOrganDisplayGroups(category.id, directModels);
        let row;
        let nested;
        if (children.length || displayGroups.length) {
            const details = document.createElement('details');
            details.open = category.id === 'body';
            row = document.createElement('summary');
            details.append(row);
            nested = document.createElement('div');
            nested.className = 'category-children';
            details.append(nested);
            container.append(details);
        } else {
            row = document.createElement('div');
            row.className = 'category-leaf';
            container.append(row);
        }
        row.append(selectionLabel(models, `${LABELS[category.id] || category.labelEn} (${models.length})`, category.id));
        for (const child of children) addCategory(child, nested);
        for (const group of displayGroups) addDisplayGroup(group, nested);
    }
    addCategory(catalog.categories.find(category => category.id === 'body'), panel);
    const status = document.createElement('p');
    status.className = 'category-status';
    status.setAttribute('role', 'status');
    panel.append(status);
    const note = document.createElement('small');
    note.textContent = 'Vorläufige Zuordnung · Zahlen = Modelldateien. Nicht medizinisch geprüft.';
    panel.append(note);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Erneut versuchen';
    retry.hidden = true;
    panel.append(retry);
    if (options.bodyType === 'female') {
        const credit = document.createElement('p');
        credit.className = 'model-credit';
        credit.innerHTML = 'Modell: open-anatomy-3d; BodyParts3D © DBCLS; Human Reference Atlas, HuBMAP; MakeHuman. '
            + '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> (MakeHuman CC0). '
            + 'Für die Ansicht angepasst (Skalierung, Brustposition und Hautfenster). <a href="./Data/female-preview/ATTRIBUTION.md">Quellen</a>';
        panel.append(credit);
    }
    function setBusy(message) {
        for (const row of rows) row.checkbox.disabled = true;
        for (const button of toolbar.children) button.disabled = true;
        status.textContent = message;
        retry.hidden = true;
    }
    document.body.append(panel);
    refresh();
    return {
        element: panel,
        setBusy,
        setError(message, onRetry) {
            setBusy(message);
            retry.hidden = false;
            retry.onclick = onRetry;
        },
        setProgress({ total, loaded, failed }) {
            status.textContent = total === 0 ? 'Keine Modelle ausgewählt.'
                : `${loaded} / ${total} Modelle geladen${failed ? ` · ${failed} Fehler (zum Wiederholen ab- und anwählen)` : ''}`;
        },
    };
}
