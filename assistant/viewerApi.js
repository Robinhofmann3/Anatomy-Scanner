// Steuerschnittstelle für den Viewer. Die KI und die Bedienleiste rufen nur
// diese Funktionen auf. Sichtbarkeit läuft bewusst über die Checkboxen des
// Kategorie-Panels, damit Panel und 3D-Szene immer denselben Stand zeigen.
import * as THREE from 'three';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createViewerApi({ camera, controls, viewerRoot, changeBody, organGame }) {
    let flight = null;

    const panel = () => document.querySelector('.category-panel');
    const bodyType = () => panel()?.dataset.body || 'male';

    async function panelReady(timeout = 60000) {
        const start = performance.now();
        while (performance.now() - start < timeout) {
            const boxes = panel()?.querySelectorAll('input[type=checkbox][value]');
            if (boxes?.length && [...boxes].some(box => !box.disabled)) return true;
            await wait(150);
        }
        return false;
    }

    function checkbox(id) {
        return panel()?.querySelector(`input[type=checkbox][value="${CSS.escape(id)}"]`) || null;
    }

    // Alle schaltbaren Strukturen des aktiven Modells: id + deutscher Name
    function listStructures() {
        return [...(panel()?.querySelectorAll('input[type=checkbox][value]') || [])]
            .filter(box => !box.disabled)
            .map(box => ({
                id: box.value,
                label: box.parentElement.textContent.replace(/\s*\(\d+\)\s*$/, '').trim(),
                visible: box.checked || box.indeterminate,
            }));
    }

    // Name oder id auf eine Struktur abbilden (für Eingaben wie „Leber“)
    function resolve(nameOrId) {
        const list = listStructures();
        const query = String(nameOrId || '').toLowerCase().trim();
        if (!query) return null;
        return list.find(item => item.id.toLowerCase() === query)
            || list.find(item => item.label.toLowerCase() === query)
            || list.find(item => item.label.toLowerCase().startsWith(query))
            || list.find(item => item.label.toLowerCase().includes(query))
            || list.find(item => query.includes(item.label.toLowerCase()) && item.label.length > 3)
            || null;
    }

    function setChecked(id, on) {
        const box = checkbox(id);
        if (!box || box.disabled) return false;
        box.checked = on;
        box.indeterminate = false;
        box.dispatchEvent(new Event('change'));
        return true;
    }

    function clearAll() {
        const none = [...(panel()?.querySelectorAll('.category-toolbar button') || [])]
            .find(button => button.textContent.trim() === 'Keine');
        none?.click();
    }

    // mode: 'only' = nur diese zeigen, 'add' = dazunehmen, 'remove' = ausblenden
    async function setStructures(names, mode = 'only') {
        await panelReady();
        const found = [];
        const missing = [];
        for (const name of names) {
            const item = resolve(name);
            if (item) found.push(item); else missing.push(name);
        }
        if (mode === 'only') clearAll();
        for (const item of found) setChecked(item.id, mode !== 'remove');
        return { ok: found.length > 0, shown: found.map(item => item.label), missing, mode };
    }

    // Hüllquader aller gerade sichtbaren Modellteile
    function visibleBounds() {
        const bounds = new THREE.Box3();
        viewerRoot.updateMatrixWorld(true);
        viewerRoot.traverse(object => {
            if (!object.userData?.catalogKey) return;
            for (let o = object; o; o = o.parent) if (!o.visible) return;
            bounds.expandByObject(object);
        });
        return bounds.isEmpty() ? null : bounds;
    }

    function flyTo(target, distance) {
        const direction = camera.position.clone().sub(controls.target).normalize();
        const fromPos = camera.position.clone();
        const fromTarget = controls.target.clone();
        const toPos = target.clone().addScaledVector(direction, Math.max(distance, controls.minDistance + 0.5));
        const start = performance.now();
        const duration = 900;
        if (flight) cancelAnimationFrame(flight);
        return new Promise(done => {
            const step = now => {
                const t = Math.min(1, (now - start) / duration);
                const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
                camera.position.lerpVectors(fromPos, toPos, k);
                controls.target.lerpVectors(fromTarget, target, k);
                controls.update();
                if (t < 1) flight = requestAnimationFrame(step);
                else { flight = null; done(); }
            };
            flight = requestAnimationFrame(step);
        });
    }

    // Struktur allein einblenden und die Kamera darauf ausrichten
    async function focus(name, { keepOthers = false } = {}) {
        await panelReady();
        const item = resolve(name);
        if (!item) return { ok: false, error: `Struktur „${name}“ nicht gefunden` };
        if (!keepOthers) clearAll();
        setChecked(item.id, true);
        let bounds = null;
        for (let i = 0; i < 80 && !bounds; i++) {   // Modelle laden ggf. erst nach
            await wait(150);
            bounds = visibleBounds();
        }
        if (!bounds) return { ok: true, shown: item.label, focused: false };
        const center = bounds.getCenter(new THREE.Vector3());
        const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
        const fov = THREE.MathUtils.degToRad(camera.fov);
        await flyTo(center, (radius / Math.sin(fov / 2)) * 1.15);
        return { ok: true, shown: item.label, focused: true };
    }

    function resetView() {
        document.getElementById('reset-view')?.click();
        return { ok: true };
    }

    async function setBody(type) {
        const next = type === 'female' ? 'female' : 'male';
        if (bodyType() !== next) await changeBody(next);
        await panelReady();
        document.dispatchEvent(new CustomEvent('anatomy:body', { detail: next }));
        return { ok: true, body: next };
    }

    async function openMuscleAtlas(group) {
        if (!organGame?.atlas) return { ok: false, error: 'Muskel-Atlas nicht verfügbar' };
        await organGame.atlas.open();
        if (group) organGame.atlas.select(group);
        return { ok: true, group: group || null };
    }

    function startGame() {
        if (!organGame) return { ok: false };
        organGame.newGame();
        return { ok: true };
    }

    return { listStructures, resolve, setStructures, focus, resetView, setBody, bodyType, openMuscleAtlas, startGame, panelReady };
}
