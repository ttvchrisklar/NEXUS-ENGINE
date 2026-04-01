// --- Firebase Configuration (Reused from backend.js) ---
const firebaseConfig = {
    apiKey: "AIzaSyChhrf7-LILfrjogPnIWBwot4ft_8IZbvo",
    authDomain: "nexus-engine-dnd.firebaseapp.com",
    projectId: "nexus-engine-dnd",
    storageBucket: "nexus-engine-dnd.firebasestorage.app",
    messagingSenderId: "208783499458",
    appId: "1:208783499458:web:940b7753d03d1133111b5b",
    measurementId: "G-CNKGD626E9"
};

// Initialize Firebase
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();

// --- Constants & Data Structures ---
const SKILLS_CONFIG = [
    { name: "Acrobatics", attr: "dex" }, { name: "Animal Handling", attr: "wis" },
    { name: "Arcana", attr: "int" }, { name: "Athletics", attr: "str" },
    { name: "Deception", attr: "cha" }, { name: "History", attr: "int" },
    { name: "Insight", attr: "wis" }, { name: "Intimidation", attr: "cha" },
    { name: "Investigation", attr: "int" }, { name: "Medicine", attr: "wis" },
    { name: "Nature", attr: "int" }, { name: "Perception", attr: "wis" },
    { name: "Performance", attr: "cha" }, { name: "Persuasion", attr: "cha" },
    { name: "Religion", attr: "int" }, { name: "Sleight of Hand", attr: "dex" },
    { name: "Stealth", attr: "dex" }, { name: "Survival", attr: "wis" }
];

// --- Character State ---
let character = {
    id: "default_blank", // Using a fixed ID for now as requested "jump to blank"
    name: "",
    classLevel: "",
    race: "",
    alignment: "",
    xp: 0,
    stats: {
        str: "", dex: "", con: "", int: "", wis: "", cha: ""
    },
    proficiencies: [], // stores skill names
    saveProficiencies: [], // stores attribute keys like 'str', 'dex'
    actions: [],
    spells: [],
    spellSlots: {
        1: { max: 4, used: 0 },
        2: { max: 3, used: 0 },
        3: { max: 2, used: 0 },
        4: { max: 0, used: 0 },
        5: { max: 0, used: 0 },
        6: { max: 0, used: 0 },
        7: { max: 0, used: 0 },
        8: { max: 0, used: 0 },
        9: { max: 0, used: 0 }
    },
    inventory: [],
    features: [],
    inspiration: false,
    deathSaves: { success: 0, failure: 0 },
    hp: { current: 10, max: 10, temp: 0 },
    speed: "30ft",
    overrides: {
        strMod: null, dexMod: null, conMod: null, intMod: null, wisMod: null, chaMod: null,
        profBonus: null, initiative: null, ac: null
    }
};

// --- Core Logic ---

/**
 * Calculate Modifier from Score
 */
function getModifier(score) {
    if (score === "" || score === null || isNaN(score)) return 0;
    return Math.floor((score - 10) / 2);
}

function formatMod(mod) {
    return mod >= 0 ? `+${mod}` : mod;
}

/**
 * Main Update Loop: Sync State to UI
 */
function updateUI() {
    // Identity
    document.getElementById('char-name').value = character.name;
    document.getElementById('char-class').value = character.classLevel;
    document.getElementById('char-race').value = character.race;
    document.getElementById('char-alignment').value = character.alignment;
    document.getElementById('char-xp').value = character.xp;

    // Attributes
    Object.keys(character.stats).forEach(attr => {
        const score = character.stats[attr];
        const calculatedMod = getModifier(score);
        const overrideMod = character.overrides[`${attr}Mod`];
        const displayMod = overrideMod !== null ? overrideMod : calculatedMod;
        
        const scoreInput = document.getElementById(`${attr}-score`);
        const modInput = document.getElementById(`${attr}-mod`);
        const lockIcon = document.querySelector(`.lock-toggle[data-override="${attr}Mod"]`);

        scoreInput.value = score;
        modInput.value = formatMod(displayMod);
        
        if (overrideMod !== null) {
            modInput.removeAttribute('readonly');
            lockIcon.innerText = '🔒';
            lockIcon.classList.add('locked');
        } else {
            modInput.setAttribute('readonly', true);
            lockIcon.innerText = '🔓';
            lockIcon.classList.remove('locked');
        }
    });

    // Combat Stats
    const dexModRaw = character.overrides.dexMod !== null ? character.overrides.dexMod : getModifier(character.stats.dex);
    const initiativeVal = character.overrides.initiative !== null ? 
        character.overrides.initiative : dexModRaw;
    
    const calculatedAC = 10 + dexModRaw;
    const armorClassVal = character.overrides.ac !== null ? character.overrides.ac : calculatedAC;

    const acInput = document.getElementById('armor-class');
    const acLock = document.querySelector(`.lock-toggle[data-override="ac"]`);
    acInput.value = armorClassVal;
    
    if (character.overrides.ac !== null) {
        acInput.removeAttribute('readonly');
        acLock.innerText = '🔒';
        acLock.classList.add('locked');
    } else {
        acInput.setAttribute('readonly', true);
        acLock.innerText = '🔓';
        acLock.classList.remove('locked');
    }
    
    const initInput = document.getElementById('initiative');
    const initLock = document.querySelector(`.lock-toggle[data-override="initiative"]`);
    initInput.value = formatMod(initiativeVal);

    if (character.overrides.initiative !== null) {
        initInput.removeAttribute('readonly');
        initLock.innerText = '🔒';
        initLock.classList.add('locked');
    } else {
        initInput.setAttribute('readonly', true);
        initLock.innerText = '🔓';
        initLock.classList.remove('locked');
    }

    document.getElementById('speed').value = character.speed;
    document.getElementById('hp-current').value = character.hp.current;
    document.getElementById('hp-max').value = character.hp.max;

    // Skills & Saves
    renderSkills();
    renderSavingThrows();

    // Proficiency Bonus
    const profBonus = character.overrides.profBonus !== null ? character.overrides.profBonus : 2;
    document.getElementById('prof-bonus').value = formatMod(profBonus);

    // Phase 2: Other Tabs
    renderActions();
    renderSpells();
    renderInventory();
    renderFeatures();

    // Phase 3: Trackers
    renderSpellSlots();
    updateDeathSavesUI();
    updateInspirationUI();
}

function renderSavingThrows() {
    const list = document.getElementById('saves-list');
    if (!list) return;
    list.innerHTML = '';

    const profBonus = character.overrides.profBonus !== null ? character.overrides.profBonus : 2;

    Object.keys(character.stats).forEach(attr => {
        const baseMod = character.overrides[`${attr}Mod`] !== null ? 
                        character.overrides[`${attr}Mod`] : getModifier(character.stats[attr]);
        
        const isProficient = (character.saveProficiencies || []).includes(attr);
        const totalMod = isProficient ? baseMod + profBonus : baseMod;

        const li = document.createElement('li');
        li.className = 'skill-item';
        li.innerHTML = `
            <div class="skill-prof-dot ${isProficient ? 'active' : ''}" 
                onclick="toggleSaveProficiency('${attr}')"></div>
            <span class="skill-name">${attr.toUpperCase()} Save</span>
            <span class="skill-mod" onclick="rollSave('${attr}')">${formatMod(totalMod)}</span>
        `;
        list.appendChild(li);
    });
}

function toggleSaveProficiency(attr) {
    if (!character.saveProficiencies) character.saveProficiencies = [];
    const index = character.saveProficiencies.indexOf(attr);
    if (index === -1) character.saveProficiencies.push(attr);
    else character.saveProficiencies.splice(index, 1);
    updateUI();
    saveToFirebase();
}

function rollSave(attr) {
    const baseMod = character.overrides[`${attr}Mod`] !== null ? 
                    character.overrides[`${attr}Mod`] : getModifier(character.stats[attr]);
    const isProficient = (character.saveProficiencies || []).includes(attr);
    const profBonus = character.overrides.profBonus !== null ? character.overrides.profBonus : 2;
    const bonus = baseMod + (isProficient ? profBonus : 0);
    const d20 = Math.floor(Math.random() * 20) + 1;
    addLogEntry(`${attr.toUpperCase()} Saving Throw: ${d20} + ${bonus} = ${d20 + bonus}`, 'roll');
}

function renderSkills() {
    const list = document.getElementById('skills-list');
    list.innerHTML = '';
    
    const profBonus = character.overrides.profBonus !== null ? character.overrides.profBonus : 2;

    SKILLS_CONFIG.forEach(skill => {
        const isProficient = character.proficiencies.includes(skill.name);
        const attrMod = character.overrides[`${skill.attr}Mod`] !== null ? 
                        character.overrides[`${skill.attr}Mod`] : getModifier(character.stats[skill.attr]);
        
        let skillBonus = attrMod + (isProficient ? profBonus : 0);
        
        const li = document.createElement('li');
        li.className = 'skill-item';
        li.innerHTML = `
            <div class="skill-prof-dot ${isProficient ? 'active' : ''}" data-skill="${skill.name}"></div>
            <span class="skill-name">${skill.name} <small>(${skill.attr})</small></span>
            <span class="skill-mod" style="cursor: pointer" data-roll="${skill.name}">${formatMod(skillBonus)}</span>
        `;
        list.appendChild(li);
    });

    // Add listeners to new dots
    document.querySelectorAll('.skill-prof-dot').forEach(dot => {
        dot.onclick = () => toggleProficiency(dot.dataset.skill);
    });

    // Add roll listeners
    document.querySelectorAll('[data-roll]').forEach(el => {
        el.onclick = () => rollSkill(el.dataset.roll);
    });
}

function toggleProficiency(skillName) {
    if (character.proficiencies.includes(skillName)) {
        character.proficiencies = character.proficiencies.filter(s => s !== skillName);
    } else {
        character.proficiencies.push(skillName);
    }
    updateUI();
    saveToFirebase();
}

// --- Phase 2: Tab Renderers ---

function renderActions() {
    renderGenericList('actions-list', 'actions', character.actions);
}

function renderSpells() {
    renderGenericList('spells-list', 'spells', character.spells);
}

function renderInventory() {
    renderGenericList('inventory-list', 'inventory', character.inventory);
    
    // Calculate weight
    const total = character.inventory.reduce((sum, item) => sum + (parseFloat(item.weight) || 0), 0);
    document.getElementById('total-weight').innerText = total.toFixed(1);
}

function renderFeatures() {
    renderGenericList('features-list', 'features', character.features);
}

function renderGenericList(elementId, collectionName, items) {
    const list = document.getElementById(elementId);
    if (!list) return;
    list.innerHTML = '';

    items.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'list-item';
        div.innerHTML = `
            <span class="item-delete" onclick="deleteListItem('${collectionName}', ${index})">🗑️</span>
            <div class="item-main">
                <input type="text" class="ghost-input item-title" value="${item.title}" 
                    oninput="updateListItem('${collectionName}', ${index}, 'title', this.value)">
                <input type="text" class="ghost-input item-meta" value="${item.meta || ''}" 
                    placeholder="Meta (e.g. 1 lb)" 
                    oninput="updateListItem('${collectionName}', ${index}, 'meta', this.value)">
            </div>
            <textarea class="ghost-input item-desc" 
                oninput="updateListItem('${collectionName}', ${index}, 'desc', this.value)">${item.desc}</textarea>
        `;
        list.appendChild(div);
    });
}

function addListItem(collection, template) {
    character[collection].push({ ...template, id: Date.now() });
    updateUI();
    saveToFirebase();
}

function deleteListItem(collection, index) {
    if (!confirm("Delete this entry?")) return;
    character[collection].splice(index, 1);
    updateUI();
    saveToFirebase();
}

/**
 * Universal update for list items. 
 * Special handling for 'weight' if it's inventory.
 */
// --- Phase 3: Combat & Magic Logic ---

function renderSpellSlots() {
    const container = document.getElementById('spell-slots-container');
    if (!container) return;
    container.innerHTML = '';

    for (let lvl = 1; lvl <= 9; lvl++) {
        const slotData = character.spellSlots[lvl];
        if (slotData.max === 0) continue;

        const col = document.createElement('div');
        col.className = 'slot-column';
        col.innerHTML = `
            <span class="slot-label">Lvl ${lvl}</span>
            <div class="slots-row">
                ${Array.from({ length: slotData.max }).map((_, i) => `
                    <div class="slot-bubble ${i < (slotData.max - slotData.used) ? 'active' : ''}" 
                        onclick="toggleSpellSlot(${lvl}, ${i})"></div>
                `).join('')}
            </div>
            <div class="slot-config">
                <input type="number" value="${slotData.max}" min="0" max="20" 
                    onchange="updateMaxSlots(${lvl}, this.value)">
            </div>
        `;
        container.appendChild(col);
    }
}

function toggleSpellSlot(lvl, index) {
    const slot = character.spellSlots[lvl];
    // Simple logic: clicking a bubble toggles it. 
    // We'll track 'used' by counting.
    // However, the UI works by filling bubbles FROM LEFT TO RIGHT.
    // If you click a bubble, we'll just toggle the 'used' count.
    if (index < (slot.max - slot.used)) {
        slot.used++; // Consume one
    } else {
        slot.used--; // Restore one
    }
    slot.used = Math.max(0, Math.min(slot.max, slot.used));
    renderSpellSlots();
    saveToFirebase();
}

function updateMaxSlots(lvl, value) {
    character.spellSlots[lvl].max = parseInt(value) || 0;
    renderSpellSlots();
    saveToFirebase();
}

function updateDeathSavesUI() {
    ['success', 'failure'].forEach(type => {
        const count = character.deathSaves[type];
        const bubbles = document.querySelectorAll(`.save-bubbles[data-type="${type}"] .bubble`);
        bubbles.forEach((b, i) => {
            b.classList.toggle('active', i < count);
            b.onclick = () => toggleDeathSave(type, i);
        });
    });
}

function toggleDeathSave(type, index) {
    const current = character.deathSaves[type];
    if (index === current - 1) character.deathSaves[type]--;
    else character.deathSaves[type] = index + 1;
    
    character.deathSaves[type] = Math.max(0, Math.min(3, character.deathSaves[type]));
    updateDeathSavesUI();
    saveToFirebase();
}

function updateInspirationUI() {
    const toggle = document.getElementById('inspiration-toggle');
    toggle.classList.toggle('active', character.inspiration);
    toggle.onclick = () => {
        character.inspiration = !character.inspiration;
        updateInspirationUI();
        saveToFirebase();
    };
}

function longRest() {
    if (!confirm("Start a Long Rest? (Restores HP and Spell Slots)")) return;
    
    character.hp.current = character.hp.max;
    Object.keys(character.spellSlots).forEach(lvl => {
        character.spellSlots[lvl].used = 0;
    });
    character.deathSaves = { success: 0, failure: 0 };
    
    addLogEntry("Finished a Long Rest. HP and Spell Slots restored.", 'info');
    updateUI();
    saveToFirebase();
}

function shortRest() {
    // Basic short rest resets death saves and maybe some future features
    character.deathSaves = { success: 0, failure: 0 };
    addLogEntry("Finished a Short Rest.", 'info');
    updateUI();
    saveToFirebase();
}

// --- Roll Logic ---
function addLogEntry(text, type = 'info') {
    const log = document.getElementById('roll-log');
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    if (type === 'roll') entry.style.borderLeftColor = 'var(--accent-gold)';
    entry.innerText = text;
    log.prepend(entry);
}

function rollDice(sides) {
    const roll = Math.floor(Math.random() * sides) + 1;
    addLogEntry(`Rolled 1d${sides}: ${roll}`, 'roll');
    return roll;
}

function rollSkill(skillName) {
    const skill = SKILLS_CONFIG.find(s => s.name === skillName);
    const isProficient = character.proficiencies.includes(skillName);
    const profBonus = character.overrides.profBonus !== null ? character.overrides.profBonus : 2;
    const attrMod = character.overrides[`${skill.attr}Mod`] !== null ? 
                    character.overrides[`${skill.attr}Mod`] : getModifier(character.stats[skill.attr]);
    
    const bonus = attrMod + (isProficient ? profBonus : 0);
    const d20 = Math.floor(Math.random() * 20) + 1;
    const total = d20 + bonus;
    
    addLogEntry(`${skillName} Roll: ${d20} + ${bonus} = ${total}`, 'roll');
}

// --- Firebase Sync ---

let saveTimeout = null;
function saveToFirebase() {
    clearTimeout(saveTimeout);
    document.getElementById('status-bar').style.display = 'block';
    document.getElementById('status-bar').innerText = 'Saving...';

    saveTimeout = setTimeout(async () => {
        try {
            await db.collection("characters").doc(character.id).set(character);
            document.getElementById('status-bar').innerText = 'Saved to Cloud';
            setTimeout(() => { document.getElementById('status-bar').style.display = 'none'; }, 2000);
        } catch (e) {
            console.error("Save failed", e);
            document.getElementById('status-bar').innerText = 'Save Failed!';
            document.getElementById('status-bar').style.color = 'var(--accent-red)';
        }
    }, 1000); // 1s debounce
}

async function loadFromFirebase() {
    try {
        const doc = await db.collection("characters").doc(character.id).get();
        if (doc.exists) {
            character = { ...character, ...doc.data() };
            updateUI();
        } else {
            console.log("No character found, starting with blank.");
            updateUI();
        }
    } catch (e) {
        console.error("Load failed", e);
        updateUI();
    }
}

// --- Event Listeners ---

function setupListeners() {
    // Text inputs
    const textInputs = ['char-name', 'char-class', 'char-race', 'char-alignment', 'char-xp', 'armor-class', 'speed', 'hp-current', 'hp-max'];
    textInputs.forEach(id => {
        document.getElementById(id).addEventListener('input', (e) => {
            const val = e.target.value;
            const keys = id.split('-');
            if (keys.length === 2 && character[keys[1]] !== undefined) character[keys[1]] = val;
            else if (id === 'char-name') character.name = val;
            else if (id === 'char-class') character.classLevel = val;
            else if (id === 'char-race') character.race = val;
            else if (id === 'char-alignment') character.alignment = val;
            else if (id === 'char-xp') character.xp = val === "" ? "" : parseInt(val);
            else if (id === 'armor-class') character.ac = val === "" ? "" : parseInt(val);
            else if (id === 'hp-current') character.hp.current = val === "" ? "" : parseInt(val);
            else if (id === 'hp-max') character.hp.max = val === "" ? "" : parseInt(val);
            
            saveToFirebase();
        });
    });

    // Attributes & Combat Overrides (Locks)
    document.querySelectorAll('.lock-toggle').forEach(lock => {
        lock.onclick = () => {
            const field = lock.dataset.override;
            if (character.overrides[field] === null) {
                // Lock it (activate override)
                let currentVal;
                if (field === 'initiative') currentVal = document.getElementById('initiative').value;
                else if (field === 'ac') currentVal = document.getElementById('armor-class').value;
                else currentVal = document.getElementById(field.replace('Mod', '-mod')).value;
                
                character.overrides[field] = parseInt(currentVal.replace('+', '')) || 0;
            } else {
                // Unlock it (return to auto)
                character.overrides[field] = null;
            }
            updateUI();
            saveToFirebase();
        };
    });

    // Override Inputs (writing values)
    document.querySelectorAll('.attr-mod-input, #initiative, #armor-class').forEach(input => {
        input.addEventListener('input', (e) => {
            let field = null;
            if (input.id === 'initiative') field = 'initiative';
            else if (input.id === 'armor-class') field = 'ac';
            else field = input.id.replace('-mod', 'Mod');

            if (character.overrides[field] !== null) {
                character.overrides[field] = parseInt(e.target.value.replace('+', '')) || 0;
                saveToFirebase();
            }
        });
    });

    // Attribute Scores
    Object.keys(character.stats).forEach(attr => {
        document.getElementById(`${attr}-score`).addEventListener('input', (e) => {
            const val = e.target.value;
            character.stats[attr] = val === "" ? "" : parseInt(val);
            updateUI();
            saveToFirebase();
        });
    });

    // Dice Buttons
    document.querySelectorAll('.dice-btn').forEach(btn => {
        btn.onclick = () => rollDice(parseInt(btn.dataset.dice));
    });

    // Tab Switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.onclick = () => {
            const targetTab = btn.dataset.tab;
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            document.getElementById(`tab-${targetTab}`).classList.add('active');
        };
    });

    // Add Buttons
    document.getElementById('add-action').onclick = () => addListItem('actions', { title: "New Action", meta: "Action", desc: "Description here..." });
    document.getElementById('add-spell').onclick = () => addListItem('spells', { title: "New Spell", meta: "Level 1", desc: "Spell effect here..." });
    document.getElementById('add-item').onclick = () => addListItem('inventory', { title: "New Item", meta: "1 lb", desc: "Item details...", weight: 1 });
    document.getElementById('add-feature').onclick = () => addListItem('features', { title: "New Feature", meta: "Source", desc: "Feature text..." });

    // Rest Buttons
    document.getElementById('btn-long-rest').onclick = longRest;
    document.getElementById('btn-short-rest').onclick = shortRest;

    // Override manual PROF bonus
    document.getElementById('prof-bonus').addEventListener('input', (e) => {
        const val = parseInt(e.target.value.replace('+', '')) || 2;
        character.overrides.profBonus = val;
        updateUI();
        saveToFirebase();
    });
}

// Init
window.onload = () => {
    loadFromFirebase().then(() => {
        setupListeners();
    });
};
