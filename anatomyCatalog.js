// Shared inventory API for a future category panel. Does not load geometry.
export async function loadAnatomyCatalog() {
    const response = await fetch(new URL('./Data/anatomy-catalog.json', import.meta.url));
    if (!response.ok) throw new Error(`Catalog request failed: ${response.status}`);
    return response.json();
}

export function getCategoryModels(catalog, categoryId, source) {
    if (!catalog.categories.some(category => category.id === categoryId)) {
        throw new Error(`Unknown category: ${categoryId}`);
    }
    const ids = new Set([categoryId]);
    let previousSize;
    do {
        previousSize = ids.size;
        for (const category of catalog.categories) {
            if (ids.has(category.parentId)) ids.add(category.id);
        }
    } while (ids.size !== previousSize);
    const sources = new Set(source ? [source] : catalog.viewerSources || [catalog.defaultSource]);
    return catalog.models.filter(model => sources.has(model.source) && ids.has(model.categoryId));
}

// Use the existing, more complete ISA muscle collection once, while keeping
// the current PARTOF structures for the rest of the male viewer.
export function createMaleViewerCatalog(catalog, additionalModels = []) {
    const muscles = catalog.models.filter(model => model.source === 'isa' && model.categoryId === 'muscles');
    const models = catalog.models.filter(model => model.source === catalog.defaultSource &&
        (model.categoryId !== 'muscles' || muscles.length === 0));
    models.push(...muscles, ...additionalModels.filter(model => model.categoryId === 'muscles'));
    return { ...catalog, models, viewerSources: [...new Set(models.map(model => model.source))] };
}

export async function loadMaleViewerCatalog(catalog) {
    let additionalModels = [];
    try {
        const response = await fetch(new URL('./Data/bp3d_v3_ergaenzung/ergaenzung.json', import.meta.url));
        if (response.ok) additionalModels = (await response.json()).models;
    } catch (error) {
        console.warn('Zusätzliche Muskelmodelle konnten nicht geladen werden.', error);
    }
    return createMaleViewerCatalog(catalog, additionalModels);
}
