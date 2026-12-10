import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createLights } from './lights.js';
import { loadFemaleBody } from './femaleBody.js';
import { loadAnatomyCatalog } from './anatomyCatalog.js';
import { createMagnifier, attachMagnifierDrag } from './magnifier.js';
import { createViewControls } from './viewControls.js';

const status = document.getElementById('female-status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeeeeee);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(0, 12, 40);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('WebGL-output').append(renderer.domElement);
createLights(scene);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 10, 0);
controls.enableDamping = true;
controls.screenSpacePanning = true;
controls.minDistance = 10;
controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
controls.update();
controls.saveState();
const cutout = {
    center: new THREE.Vector3(), axisX: new THREE.Vector3(1, 0, 0),
    axisY: new THREE.Vector3(0, 1, 0), radius: 0.96,
};
const ring = createMagnifier(scene, cutout);
const offset = new THREE.Vector2(0, 1.2);
function updateRing() {
    camera.updateMatrixWorld(true);
    const distance = camera.position.distanceTo(controls.target) * 0.5;
    ring.position.set(offset.x, offset.y, -distance).applyMatrix4(camera.matrixWorld);
    ring.lookAt(camera.position);
    ring.updateMatrixWorld(true);
    ring.getWorldPosition(cutout.center);
    cutout.axisX.setFromMatrixColumn(ring.matrixWorld, 0).normalize();
    cutout.axisY.setFromMatrixColumn(ring.matrixWorld, 1).normalize();
}
updateRing();
attachMagnifierDrag(ring, camera, renderer.domElement, controls, offset);
const view = createViewControls({ magnifier: ring, camera, canvas: renderer.domElement,
    controls, onReset() {
        controls.reset();
        offset.set(0, 1.2);
        view.resetSize();
        updateRing();
    },
});
const lensEnabled = document.getElementById('female-lens');
async function loadModel() {
    try {
        const catalog = await loadAnatomyCatalog();
        const body = await loadFemaleBody(catalog, cutout, () => {}, progress => {
            if (progress.total) status.textContent = `Modell wird geladen: ${Math.round(progress.loaded / progress.total * 100)} %`;
        });
        const inputs = [...document.querySelectorAll('[data-system]')];
        function applyLayers() {
            const systems = new Set(inputs.filter(input => input.checked).map(input => input.dataset.system));
            body.setSelected(body.catalog.models.filter(model => systems.has(model.system)).map(model => model.key));
        }
        for (const input of inputs) input.addEventListener('change', applyLayers);
        applyLayers();
        body.group.visible = true;
        scene.add(body.group);
        document.getElementById('female-layers').disabled = false;
        status.textContent = 'Frauenmodell geladen · Lupe bereit';
        status.dataset.state = 'ready';
    } catch (error) {
        console.error('Frauenmodell konnte nicht geladen werden', error);
        status.textContent = 'Laden fehlgeschlagen. Bitte den lokalen Webserver und die Internetverbindung prüfen und erneut laden.';
        status.dataset.state = 'error';
        document.getElementById('retry-model').hidden = false;
    }
}
document.getElementById('retry-model').addEventListener('click', () => location.reload());
loadModel();
renderer.setAnimationLoop(() => {
    controls.update();
    updateRing();
    cutout.radiusUniform.value = lensEnabled.checked ? cutout.radius : 0;
    view.updatePosition();
    renderer.render(scene, camera);
});
addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});
