import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createSkinMaterial } from './objects_all_obj_organs.js';

function categoryFor(key, system) {
    if (system === 'skin') return 'skin';
    if (system === 'muscles') return 'muscles';
    if (system === 'skeleton') {
        if (/skull|mandible|teeth/.test(key)) return 'skeleton.skull';
        if (/spine|ribs|sternum/.test(key)) return 'skeleton.axial';
        return 'skeleton.limbs';
    }
    if (system === 'vessels') {
        if (/vein|vena/.test(key)) return 'vessels.veins';
        if (/arter|aorta|carotid/.test(key)) return 'vessels.arteries';
        return 'vessels.mixed';
    }
    if (system === 'nerves' || /^(brain|brainstem|cerebellum)$/.test(key)) return 'organs.nervous';
    if (key === 'heart') return 'organs.heart';
    if (/^eye_/.test(key)) return 'organs.senses';
    if (/^adrenal_|pituitary/.test(key)) return 'organs.endocrine';
    if (/spleen|thymus/.test(key)) return 'organs.lymphatic';
    if (/^lung_|bronchi|trachea|larynx/.test(key)) return 'organs.respiratory';
    if (/kidney|ureter|bladder|uterus|ovary|fallopian|vagina|breast/.test(key)) return 'organs.urogenital';
    if (/appendix|colon|esophagus|gallbladder|liver|pancreas|pharynx|salivary|small_intestine|stomach|tongue/.test(key)) return 'organs.digestive';
    return 'unclassified';
}

// Viewer fitting for the independently sourced mammary meshes. Locate the
// breast bulges on this skin, fit each gland there and keep its surface beneath
// the sampled skin. This is a geometric display adaptation, not a medical fit.
function alignBreastPositions(model, skin) {
    model.updateMatrixWorld(true);
    const breasts = [model.getObjectByName('breast_l'), model.getObjectByName('breast_r')];
    if (breasts.some(mesh => !mesh)) return;
    const skinBounds = new THREE.Box3().setFromObject(skin);
    const height = skinBounds.max.y - skinBounds.min.y;
    const midline = (skinBounds.min.x + skinBounds.max.x) / 2;
    const raycaster = new THREE.Raycaster();
    const direction = new THREE.Vector3(0, 0, -1);
    const samples = new Map();
    skin.traverse(mesh => {
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.side = THREE.DoubleSide;
    });
    function frontAt(x, y) {
        const key = `${x.toFixed(5)},${y.toFixed(5)}`;
        if (!samples.has(key)) {
            raycaster.set(new THREE.Vector3(x, y, skinBounds.max.z + height), direction);
            samples.set(key, raycaster.intersectObject(skin, true)[0]?.point.z ?? null);
        }
        return samples.get(key);
    }
    for (const [index, mesh] of breasts.entries()) {
        const side = index === 0 ? 1 : -1;
        let anchor = null;
        let frontmost = -Infinity;
        for (let row = 0; row <= 7; row++) {
            const y = skinBounds.min.y + height * (0.715 + row * 0.005);
            for (let column = 0; column <= 4; column++) {
                const x = midline + side * height * (0.035 + column * 0.005);
                const front = frontAt(x, y);
                if (front !== null && front > frontmost) {
                    frontmost = front;
                    anchor = new THREE.Vector3(x, y, front);
                }
            }
        }
        if (!anchor) continue;
        const original = new THREE.Box3().setFromObject(mesh);
        const size = original.getSize(new THREE.Vector3());
        mesh.scale.multiply(new THREE.Vector3(height * 0.036 / size.x,
            height * 0.04 / size.y, height * 0.018 / size.z));
        mesh.updateMatrixWorld(true);
        const center = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
        const target = anchor.clone();
        target.y -= height * 0.002;
        target.z -= height * 0.012;
        mesh.position.add(mesh.parent.worldToLocal(target).sub(mesh.parent.worldToLocal(center)));
        mesh.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(mesh);
        const gridSize = 16;
        const rowWidth = gridSize + 1;
        const frontGrid = [];
        for (let row = 0; row <= gridSize; row++) {
            const y = THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, row / gridSize);
            for (let column = 0; column <= gridSize; column++) {
                const x = THREE.MathUtils.lerp(bounds.min.x, bounds.max.x, column / gridSize);
                frontGrid.push(frontAt(x, y));
            }
        }
        function skinFront(point) {
            const gx = THREE.MathUtils.clamp((point.x - bounds.min.x) / (bounds.max.x - bounds.min.x) * gridSize, 0, gridSize);
            const gy = THREE.MathUtils.clamp((point.y - bounds.min.y) / (bounds.max.y - bounds.min.y) * gridSize, 0, gridSize);
            const column = Math.min(Math.floor(gx), gridSize - 1);
            const row = Math.min(Math.floor(gy), gridSize - 1);
            const values = [frontGrid[row * rowWidth + column], frontGrid[row * rowWidth + column + 1],
                frontGrid[(row + 1) * rowWidth + column], frontGrid[(row + 1) * rowWidth + column + 1]];
            if (values.some(value => value === null)) return null;
            return THREE.MathUtils.lerp(THREE.MathUtils.lerp(values[0], values[1], gx - column),
                THREE.MathUtils.lerp(values[2], values[3], gx - column), gy - row);
        }
        const originalGeometry = mesh.geometry;
        const positions = originalGeometry.attributes.position;
        const fitted = new Float32Array(positions.count * 3);
        const point = new THREE.Vector3();
        const inverse = mesh.matrixWorld.clone().invert();
        for (let vertex = 0; vertex < positions.count; vertex++) {
            point.fromBufferAttribute(positions, vertex).applyMatrix4(mesh.matrixWorld);
            const front = skinFront(point);
            if (front !== null) point.z = Math.min(point.z, front - height * 0.004);
            point.applyMatrix4(inverse).toArray(fitted, vertex * 3);
        }
        const geometry = originalGeometry.clone();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(fitted, 3));
        geometry.deleteAttribute('normal');
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        mesh.geometry = geometry;
        originalGeometry.dispose();
    }
    model.updateMatrixWorld(true);
}

// Imported anatomy can protrude through the independently fitted skin. When
// skin is selected, reveal internal layers only through the same viewing window.
function createInternalMaterial(color, cutout, skinVisible) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
        shader.uniforms.uFemaleSkinVisible = skinVisible;
        shader.uniforms.uFemaleRingCenter = { value: cutout.center };
        shader.uniforms.uFemaleRingAxisX = { value: cutout.axisX };
        shader.uniforms.uFemaleRingAxisY = { value: cutout.axisY };
        shader.uniforms.uFemaleRingRadius = cutout.radiusUniform || { value: cutout.radius };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `
            #include <common>
            varying vec3 vFemaleWorldPosition;
        `).replace('#include <worldpos_vertex>', `
            #include <worldpos_vertex>
            vFemaleWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
            #include <common>
            varying vec3 vFemaleWorldPosition;
            uniform float uFemaleSkinVisible;
            uniform vec3 uFemaleRingCenter;
            uniform vec3 uFemaleRingAxisX;
            uniform vec3 uFemaleRingAxisY;
            uniform float uFemaleRingRadius;
        `).replace('#include <clipping_planes_fragment>', `
            #include <clipping_planes_fragment>
            if (uFemaleSkinVisible > 0.5) {
                vec3 normal = normalize(cross(uFemaleRingAxisX, uFemaleRingAxisY));
                vec3 ray = vFemaleWorldPosition - cameraPosition;
                float denominator = dot(ray, normal);
                if (abs(denominator) < 0.00001) discard;
                float t = dot(uFemaleRingCenter - cameraPosition, normal) / denominator;
                vec3 delta = cameraPosition + ray * t - uFemaleRingCenter;
                vec2 ringPoint = vec2(dot(delta, uFemaleRingAxisX), dot(delta, uFemaleRingAxisY));
                if (t <= 0.0 || t >= 1.0 || length(ringPoint) >= uFemaleRingRadius) discard;
            }
        `);
    };
    material.customProgramCacheKey = () => 'female-covered-parts-v1';
    return material;
}

// The same loader serves the main body selector and the standalone test page.
export async function loadFemaleBody(baseCatalog, cutout, onProgress = () => {}, onDownload = () => {}) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf, response] = await Promise.all([
        loader.loadAsync('./Data/female-preview/anatomy-female.glb', onDownload),
        fetch('./Data/female-preview/catalog.json'),
    ]);
    if (!response.ok) throw new Error('Female body catalog request failed');
    const metadata = new Map((await response.json()).map(part => [part.key, part]));
    const model = gltf.scene;
    const skin = model.getObjectByName('skin');
    if (!skin) throw new Error('Female skin group is missing');
    const skinMeshes = new Set();
    skin.traverse(part => { if (part.isMesh) skinMeshes.add(part); });
    const bounds = new THREE.Box3().setFromObject(model);
    const height = bounds.getSize(new THREE.Vector3()).y;
    if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid female body dimensions');
    model.scale.multiplyScalar(20 / height);
    model.updateMatrixWorld(true);
    bounds.setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.y -= bounds.min.y;
    model.position.z -= center.z;
    alignBreastPositions(model, skin);
    const skinMaterial = createSkinMaterial(cutout);
    const skinVisible = { value: 0 };
    const records = [];
    const meshes = new Map();
    const previousMaterials = new Set();
    model.traverse(part => {
        if (!part.isMesh) return;
        const info = metadata.get(skinMeshes.has(part) ? 'skin' : part.name);
        const key = info?.key || part.name;
        const system = info?.system || 'unclassified';
        let name = info?.label || part.name;
        if (/_l$/.test(key)) name = 'Left ' + name.replace(/\s*\(L\)$/, '');
        if (/_r$/.test(key)) name = 'Right ' + name.replace(/\s*\(R\)$/, '');
        const record = {
            key: `female:${part.name}`, source: 'female', fileId: key,
            nodeName: part.name, nameEn: name, system,
            categoryId: categoryFor(key, system),
        };
        records.push(record);
        meshes.set(record.key, part);
        part.userData.catalogKey = record.key;
        part.userData.categoryId = record.categoryId;
        for (const material of Array.isArray(part.material) ? part.material : [part.material]) previousMaterials.add(material);
        const color = info?.color || '#c18e78';
        if (record.categoryId === 'skin') part.material = skinMaterial;
        else if (/^eye_/.test(key)) {
            // Keep the eyes visible through the surface mesh's eye openings.
            part.material = new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide });
        } else part.material = createInternalMaterial(color, cutout, skinVisible);
        // Protruding source meshes must not cast shadows onto the outer skin.
        part.castShadow = false;
        part.receiveShadow = record.categoryId !== 'skin';
        part.visible = false;
    });
    for (const material of previousMaterials) material.dispose();
    const availableCategories = [
        ...baseCatalog.categories,
        { id: 'vessels.mixed', parentId: 'vessels', labelEn: 'Weitere Gefäße' },
    ];
    const included = new Set(records.map(record => record.categoryId));
    const parents = new Map(availableCategories.map(category => [category.id, category.parentId]));
    for (const record of records) {
        let id = record.categoryId;
        while (id) {
            included.add(id);
            id = parents.get(id);
        }
    }
    const catalog = {
        schemaVersion: 1, defaultSource: 'female',
        categories: availableCategories.filter(category => included.has(category.id)),
        models: records,
    };
    model.name = 'FEMALE_BODY';
    model.visible = false;
    return {
        catalog, group: model,
        setSelected(keys) {
            const selected = new Set(keys);
            skinVisible.value = records.some(record => record.categoryId === 'skin' && selected.has(record.key)) ? 1 : 0;
            for (const [key, mesh] of meshes) mesh.visible = selected.has(key);
            const total = records.filter(record => selected.has(record.key)).length;
            onProgress({ total, loaded: total, failed: 0 });
        },
    };
}
