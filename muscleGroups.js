// Display only the independently selectable structures available in each body.
const FEMALE_GROUPS = {
    neck_muscles: ['head-neck', 'Halsmuskeln'],
    deltoid: ['shoulder-chest', 'Deltamuskel'],
    chest_muscles: ['shoulder-chest', 'Brustmuskeln'],
    shoulder_muscles: ['shoulder-chest', 'Schultergürtelmuskeln'],
    rotator_cuff: ['shoulder-chest', 'Rotatorenmanschette'],
    intercostals: ['shoulder-chest', 'Zwischenrippenmuskeln'],
    trapezius: ['back', 'Trapezmuskel'], back_muscles: ['back', 'Rückenmuskeln'],
    abdominal_muscles: ['abdomen', 'Bauchmuskeln'], diaphragm: ['abdomen', 'Zwerchfell'],
    upper_arm_muscles: ['upper-arms', 'Oberarmmuskeln'],
    forearm_muscles: ['forearms-hands', 'Unterarmmuskeln'], hand_muscles: ['forearms-hands', 'Handmuskeln'],
    iliopsoas: ['pelvis', 'Hüftbeuger'], gluteal: ['pelvis', 'Gesäßmuskeln'], pelvic_floor: ['pelvis', 'Beckenboden'],
    quadriceps: ['legs-feet', 'Quadrizeps'], hamstrings: ['legs-feet', 'Hintere Oberschenkelmuskeln'],
    adductors: ['legs-feet', 'Adduktoren'], calf: ['legs-feet', 'Wadenmuskeln'],
    shin_muscles: ['legs-feet', 'Unterschenkelmuskeln'], foot_muscles: ['legs-feet', 'Fußmuskeln'],
};
const REGIONS = [
    ['head-neck', 'Kopf & Hals'], ['shoulder-chest', 'Schulter & Brust'],
    ['back', 'Rücken'], ['abdomen', 'Bauch & Zwerchfell'],
    ['upper-arms', 'Oberarme'], ['forearms-hands', 'Unterarme & Hände'],
    ['pelvis', 'Hüfte & Becken'], ['legs-feet', 'Beine & Füße'],
    ['support', 'Sehnen & Begleitstrukturen'], ['other', 'Weitere Muskeln'],
];
const REGION_RULES = [
    ['support', /ligament|retinaculum|membrane|tendon|trochlea/i],
    ['legs-feet', /foot|toe|hallucis|femoris|vastus|quadriceps|hamstring|calf|shin|tibialis|fibularis|peroneus|gastrocnemius|soleus|plantaris|popliteus|sartorius|gracilis|pectineus|adductor (brevis|longus|magnus|minimus)|semitendinosus|semimembranosus|digitorum (longus|brevis)/i],
    ['forearms-hands', /hand|wrist|forearm|carpi|pollicis|pronator|supinator|brachioradialis|extensor (digiti|minimi|digitorum|indicis)|flexor digitorum/i],
    ['upper-arms', /brachii|brachialis|coracobrachialis|anconeus|upper arm/i],
    ['shoulder-chest', /pectoralis|deltoid|intercostal|serratus anterior|subclavius|transversus thoracis|supraspinatus|infraspinatus|subscapularis|teres (major|minor)/i],
    ['pelvis', /glute|iliacus|psoas|piriformis|obturator|gemellus|quadratus femoris|sphincter|pelvic floor/i],
    ['abdomen', /abdomin|external oblique|diaphragm/i],
    ['back', /trapezius|rhomboid|latissimus|iliocostalis|longissimus thoracis|semispinalis thoracis|serratus posterior/i],
    ['head-neck', /rectus|oblique|palpebrae|longus colli|capitis|cervicis|hyoid|thyroid|digastric|palatini|uvular|levator scapulae|sternocleidomastoid/i],
];
const LABELS = {
    'pectoralis major': 'Großer Brustmuskel', 'pectoralis minor': 'Kleiner Brustmuskel',
    'latissimus dorsi': 'Breiter Rückenmuskel', 'rectus abdominis': 'Gerader Bauchmuskel',
    deltoid: 'Deltamuskel', trapezius: 'Trapezmuskel', diaphragm: 'Zwerchfell',
    'biceps brachii': 'Bizeps', 'triceps brachii': 'Trizeps', brachialis: 'M. brachialis',
    'external oblique': 'Äußerer schräger Bauchmuskel', 'psoas major': 'Großer Lendenmuskel',
    'gluteus maximus': 'Großer Gesäßmuskel', 'gluteus medius': 'Mittlerer Gesäßmuskel',
    'gluteus minimus': 'Kleiner Gesäßmuskel', 'biceps femoris': 'Beinbizeps',
    'gastrocnemius': 'Zweiköpfiger Wadenmuskel', soleus: 'Schollenmuskel',
    'serratus anterior': 'Vorderer Sägemuskel',
};
function describe(model) {
    const sourceName = model.nameEn;
    const femaleKey = model.fileId.replace(/_[lr]$/, '');
    const female = model.source === 'female' ? FEMALE_GROUPS[femaleKey] : null;
    const side = /\bleft\b|\(l\)$/i.test(sourceName) || /_l$/.test(model.fileId) ? 'links'
        : /\bright\b|\(r\)$/i.test(sourceName) || /_r$/.test(model.fileId) ? 'rechts' : '';
    // Several heads/parts of the same named muscle share one checkbox per side.
    const core = sourceName.toLowerCase()
        .replace(/^.*?\b(?:part|head) of (?:left|right) /, '')
        .replace(/\b(left|right)\b/g, '').replace(/\bmuscle\b/g, '')
        .replace(/\s+/g, ' ').trim();
    const region = female?.[0] || REGION_RULES.find(([, pattern]) => pattern.test(sourceName))?.[0] || 'other';
    const label = female?.[1] || LABELS[core] || core.charAt(0).toUpperCase() + core.slice(1);
    const identity = female ? femaleKey : core;
    return { region, identity: `${identity}-${side}`,
        label: side ? `${label} (${side})` : label };
}
export function getMuscleDisplayGroups(models) {
    const regions = new Map(REGIONS.map(([id, label]) => [id, {
        id: `muscles.${id}`, label, models: [], children: [],
    }]));
    const muscles = new Map();
    for (const model of models) {
        const descriptor = describe(model);
        const region = regions.get(descriptor.region);
        const id = `${region.id}.${descriptor.identity.replace(/[^a-z0-9]+/g, '-')}`;
        let muscle = muscles.get(id);
        if (!muscle) {
            muscle = { id, label: descriptor.label, models: [] };
            muscles.set(id, muscle);
            region.children.push(muscle);
        }
        muscle.models.push(model);
        region.models.push(model);
    }
    for (const region of regions.values()) region.children.sort((a, b) => a.label.localeCompare(b.label, 'de'));
    return [...regions.values()].filter(region => region.models.length);
}
