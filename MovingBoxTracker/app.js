// ── Room colour palette ──────────────────────────────────────────────────────
const ROOM_COLORS = {
  'kitchen':'#FF6B35','living room':'#4CAF50','lounge':'#4CAF50',
  'bedroom':'#4f6ef7','master bedroom':'#3a58e0','bathroom':'#9C27B0',
  'en suite':'#9C27B0','toilet':'#9C27B0','office':'#607D8B','study':'#607D8B',
  'garage':'#795548','storage':'#9E9E9E','loft':'#78909C','attic':'#78909C',
  'basement':'#5D4037','dining room':'#FF9800',"kids' room":'#E91E63',
  'kids room':'#E91E63',"children's room":'#E91E63','nursery':'#F06292',
  'hallway':'#00BCD4','utility room':'#26C6DA','laundry':'#26C6DA',
  'gym':'#66BB6A','spare room':'#AB47BC','guest room':'#AB47BC',
};
const COLOR_POOL = ['#e74c3c','#e67e22','#f1c40f','#2ecc71','#1abc9c','#3498db','#9b59b6','#e91e63','#00bcd4','#8bc34a'];
function getRoomColor(room) {
  const key = room.trim().toLowerCase();
  if (ROOM_COLORS[key]) return ROOM_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return COLOR_POOL[hash % COLOR_POOL.length];
}

// ── App-owned Firebase config, Projects & Local Box persistence ─────────────────
// Replace these placeholder values with the Firebase web config from your own Firebase project.
// End users never see or enter Firebase settings.
const APP_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDkUgNZAxIfB7rz9uSPzo59Rlai0N9X4-o',
  authDomain: 'box-tracker-public.firebaseapp.com',
  projectId: 'box-tracker-public',
  appId: '1:512803617405:web:ed250e3e9e706b1b9b0f14'
};
const LEGACY_CODE_KEY      = 'bt_move_code';
const LEGACY_BOXES_KEY     = 'bt_local_boxes';
const PROJECTS_KEY         = 'bt_projects';
const ACTIVE_PROJECT_KEY   = 'bt_active_project_id';
function hasOwnerFirebaseConfig() {
  return APP_FIREBASE_CONFIG.projectId && !String(APP_FIREBASE_CONFIG.projectId).startsWith('REPLACE_WITH_');
}
function genShareId()     { return randomToken(8); }
function genInviteSecret(){ return randomToken(18); }
function normalizeBoxes(list) {
  return Array.isArray(list) ? list.map(b => ({
    id: b.id || uid(),
    number: String(b.number || ''),
    room: String(b.room || '').trim() || 'Unsorted',
    label: String(b.label || ''),
    packedFrom: String(b.packedFrom || b.from || ''),
    items: Array.isArray(b.items) ? b.items.map(String).filter(Boolean) : [],
    photos: Array.isArray(b.photos) ? b.photos.map(String).filter(Boolean) : []
  })).filter(b => b.number) : [];
}
function readJsonKey(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function createProject({ id = uid(), name = 'My Move', subtitle = '', createdAt, updatedAt, boxes = [], moveCode = null, inviteSecret = null } = {}) {
  const now = new Date().toISOString();
  return {
    id,
    name: String(name || 'Untitled project').trim() || 'Untitled project',
    subtitle: String(subtitle || '').trim(),
    createdAt: createdAt || now,
    updatedAt: updatedAt || now,
    boxes: normalizeBoxes(boxes),
    moveCode: moveCode || null,
    inviteSecret: inviteSecret || null
  };
}
function normalizeProjects(list) {
  return Array.isArray(list) ? list.map(p => createProject(p)).filter(p => p.id) : [];
}
function loadProjectsFromStorage() {
  const stored = normalizeProjects(readJsonKey(PROJECTS_KEY, []));
  if (stored.length) return stored;
  const legacyBoxes = normalizeBoxes(readJsonKey(LEGACY_BOXES_KEY, []));
  const legacyCode = localStorage.getItem(LEGACY_CODE_KEY) || null;
  return [createProject({ name: 'My Move', boxes: legacyBoxes, moveCode: legacyCode })];
}
function saveProjects() {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}
function saveActiveProjectId(id) {
  activeProjectId = id;
  localStorage.setItem(ACTIVE_PROJECT_KEY, id);
}
function loadProjects() {
  projects = loadProjectsFromStorage();
  const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
  const active = projects.find(p => p.id === savedId) || projects[0] || createProject();
  if (!projects.includes(active)) projects.push(active);
  saveActiveProjectId(active.id);
  saveProjects();
  return projects;
}
function getActiveProject() {
  return projects.find(p => p.id === activeProjectId) || projects[0] || null;
}
function ensureActiveProject() {
  let project = getActiveProject();
  if (!project) {
    project = createProject();
    projects.push(project);
    saveActiveProjectId(project.id);
  }
  return project;
}
function touchProject(project) {
  project.updatedAt = new Date().toISOString();
}
function loadMoveCode() {
  const project = getActiveProject();
  return project && project.moveCode ? project.moveCode : null;
}
function loadInviteSecret() {
  const project = getActiveProject();
  return project && project.inviteSecret ? project.inviteSecret : null;
}
function saveSharing(shareId, inviteSecret) {
  const project = ensureActiveProject();
  project.moveCode = shareId || null;
  project.inviteSecret = inviteSecret || null;
  touchProject(project);
  saveProjects();
  updateActiveProjectHeader();
}
function loadLocalBoxes() {
  const project = ensureActiveProject();
  return normalizeBoxes(project.boxes || []);
}
function saveLocalBoxes() {
  const project = ensureActiveProject();
  project.boxes = normalizeBoxes(boxes);
  touchProject(project);
  saveProjects();
  updateActiveProjectHeader();
  if (document.body.classList.contains('dashboard-mode')) renderDashboard();
}

// ── Firebase / Firestore ─────────────────────────────────────────────────────
let db = null;
let auth = null;
let currentUser = null;
let unsubscribe = null;
let firebaseApi = null;
let firebasePersistenceRequested = false;
let nativeIdToken = null;
let syncActive = false;

function isCapacitorNative() {
  return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
}

function firestoreBaseUrl() {
  return `https://firestore.googleapis.com/v1/projects/${APP_FIREBASE_CONFIG.projectId}/databases/(default)/documents`;
}

function firestorePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

async function nativeAnonymousSignIn() {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${APP_FIREBASE_CONFIG.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error && data.error.message ? data.error.message : `Firebase auth failed (${res.status})`);
  nativeIdToken = data.idToken;
  currentUser = { uid: data.localId };
  return currentUser;
}

function toFirestoreValue(value) {
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFirestoreValue) } };
  if (value && typeof value === 'object') return { mapValue: { fields: toFirestoreFields(value) } };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number' && Number.isFinite(value)) return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return { stringValue: String(value ?? '') };
}

function toFirestoreFields(data) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toFirestoreValue(value)]));
}

function fromFirestoreValue(value) {
  if (!value) return '';
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue' in value) return fromFirestoreFields(value.mapValue.fields || {});
  return '';
}

function fromFirestoreFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).map(([key, value]) => [key, fromFirestoreValue(value)]));
}

async function nativeFirestoreRequest(method, path, data = null, updateMask = []) {
  const query = updateMask.map(field => `updateMask.fieldPaths=${encodeURIComponent(field)}`).join('&');
  const url = `${firestoreBaseUrl()}/${firestorePath(path)}${query ? `?${query}` : ''}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Authorization': `Bearer ${nativeIdToken}`,
      'Content-Type': 'application/json'
    },
    body: data ? JSON.stringify({ fields: toFirestoreFields(data) }) : undefined
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error && body.error.message ? body.error.message : `Firestore request failed (${res.status})`);
  return body;
}

async function nativeSetDoc(path, data, updateMask = []) {
  await nativeFirestoreRequest('PATCH', path, data, updateMask);
}

async function nativeDeleteDoc(path) {
  await nativeFirestoreRequest('DELETE', path);
}

async function nativeListCollection(path) {
  const res = await fetch(`${firestoreBaseUrl()}/${firestorePath(path)}`, {
    headers: { 'Authorization': `Bearer ${nativeIdToken}` }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error && body.error.message ? body.error.message : `Firestore request failed (${res.status})`);
  return (body.documents || []).map(doc => fromFirestoreFields(doc.fields || {}));
}

async function initFirebase() {
  if (!hasOwnerFirebaseConfig()) {
    throw new Error('Sharing is not ready yet. Add your Firebase web config in app.js.');
  }
  if (isCapacitorNative()) {
    db = db || { native: true };
    if (!currentUser || !nativeIdToken) await nativeAnonymousSignIn();
    return { db, user: currentUser };
  }
  if (!firebaseApi) {
    const appApi = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js');
    const authApi = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
    const firestoreApi = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');
    firebaseApi = { ...appApi, ...authApi, ...firestoreApi };
  }
  const app = firebaseApi.getApps().length ? firebaseApi.getApp() : firebaseApi.initializeApp(APP_FIREBASE_CONFIG);
  db = db || firebaseApi.getFirestore(app);
  auth = firebaseApi.getAuth(app);
  if (!firebasePersistenceRequested) {
    firebasePersistenceRequested = true;
    try { await firebaseApi.enableIndexedDbPersistence(db); } catch (_) {}
  }
  if (!currentUser) {
    const credential = await firebaseApi.signInAnonymously(auth);
    currentUser = credential.user;
  }
  return { db, user: currentUser };
}

function projectDoc(shareId) {
  return firebaseApi.doc(db, 'sharedProjects', shareId);
}

function boxesCol(shareId) {
  return firebaseApi.collection(db, 'sharedProjects', shareId, 'boxes');
}

function participantDoc(shareId) {
  return firebaseApi.doc(db, 'sharedProjects', shareId, 'participants', currentUser.uid);
}

async function ensureParticipant(shareId, inviteSecret) {
  const data = { joinedAt: new Date().toISOString(), inviteSecret };
  if (isCapacitorNative()) {
    await nativeSetDoc(`sharedProjects/${shareId}/participants/${currentUser.uid}`, data);
    return;
  }
  await firebaseApi.setDoc(participantDoc(shareId), {
    joinedAt: firebaseApi.serverTimestamp(),
    inviteSecret
  }, { merge: true });
}

async function createSharedProject() {
  await initFirebase();
  const shareId = genShareId();
  const inviteSecret = genInviteSecret();
  const now = new Date().toISOString();
  if (isCapacitorNative()) {
    await nativeSetDoc(`sharedProjects/${shareId}`, { ownerUid: currentUser.uid, inviteSecret, createdAt: now, updatedAt: now });
  } else {
    await firebaseApi.setDoc(projectDoc(shareId), {
      ownerUid: currentUser.uid,
      inviteSecret,
      createdAt: firebaseApi.serverTimestamp(),
      updatedAt: firebaseApi.serverTimestamp()
    });
  }
  await ensureParticipant(shareId, inviteSecret);
  saveSharing(shareId, inviteSecret);
  await uploadLocalBoxes(shareId);
  startSync(shareId);
  return { shareId, inviteSecret };
}

async function joinSharedProject(shareId, inviteSecret) {
  await initFirebase();
  await ensureParticipant(shareId, inviteSecret);
  saveSharing(shareId, inviteSecret);
  boxes = [];
  saveLocalBoxes();
  render();
  startSync(shareId);
}

async function loadSharedBoxes(shareId) {
  boxes = normalizeBoxes(await nativeListCollection(`sharedProjects/${shareId}/boxes`));
  saveLocalBoxes();
  setSyncStatus('synced');
  render();
}

function startSync(shareId) {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  syncActive = true;
  setSyncStatus('syncing');
  document.getElementById('codeDisplay').textContent = shareId;
  document.getElementById('syncLabel').textContent   = shareId;

  if (isCapacitorNative()) {
    loadSharedBoxes(shareId).catch(err => { console.error('Firestore REST error', err); setSyncStatus('offline'); });
    const timer = setInterval(() => {
      loadSharedBoxes(shareId).catch(err => { console.error('Firestore REST error', err); setSyncStatus('offline'); });
    }, 5000);
    unsubscribe = () => clearInterval(timer);
    return;
  }

  unsubscribe = firebaseApi.onSnapshot(
    boxesCol(shareId),
    snapshot => {
      boxes = normalizeBoxes(snapshot.docs.map(d => ({ ...d.data() })));
      saveLocalBoxes();
      setSyncStatus('synced');
      render();
    },
    err => {
      console.error('Firestore error', err);
      setSyncStatus('offline');
    }
  );
}

async function uploadLocalBoxes(shareId) {
  if (!db || !shareId || !boxes.length) return;
  if (isCapacitorNative()) {
    await Promise.all(boxes.map(box => nativeSetDoc(`sharedProjects/${shareId}/boxes/${box.id}`, box)));
    await nativeSetDoc(`sharedProjects/${shareId}`, { updatedAt: new Date().toISOString() }, ['updatedAt']);
    return;
  }
  await Promise.all(boxes.map(box =>
    firebaseApi.setDoc(firebaseApi.doc(db, 'sharedProjects', shareId, 'boxes', box.id), box)
  ));
  await firebaseApi.setDoc(projectDoc(shareId), { updatedAt: firebaseApi.serverTimestamp() }, { merge: true });
}

async function writeBox(box) {
  saveLocalBoxes();
  const shareId = loadMoveCode();
  if (!syncActive || !db || !shareId) return;
  if (isCapacitorNative()) {
    await nativeSetDoc(`sharedProjects/${shareId}/boxes/${box.id}`, box);
    await nativeSetDoc(`sharedProjects/${shareId}`, { updatedAt: new Date().toISOString() }, ['updatedAt']);
    return;
  }
  await firebaseApi.setDoc(firebaseApi.doc(db, 'sharedProjects', shareId, 'boxes', box.id), box);
  await firebaseApi.setDoc(projectDoc(shareId), { updatedAt: firebaseApi.serverTimestamp() }, { merge: true });
}

async function eraseBox(id) {
  saveLocalBoxes();
  const shareId = loadMoveCode();
  if (!syncActive || !db || !shareId) return;
  if (isCapacitorNative()) {
    await nativeDeleteDoc(`sharedProjects/${shareId}/boxes/${id}`);
    await nativeSetDoc(`sharedProjects/${shareId}`, { updatedAt: new Date().toISOString() }, ['updatedAt']);
    return;
  }
  await firebaseApi.deleteDoc(firebaseApi.doc(db, 'sharedProjects', shareId, 'boxes', id));
  await firebaseApi.setDoc(projectDoc(shareId), { updatedAt: firebaseApi.serverTimestamp() }, { merge: true });
}

// ── Sync Status ──────────────────────────────────────────────────────────────
function setSyncStatus(status) {
  const dot = document.getElementById('syncDot');
  const lbl = document.getElementById('syncLabel');
  dot.className = 'sync-dot ' + status;
  const labels = { synced:'Shared', syncing:'Sharing…', offline:'Sharing offline', setup:'Turn on sharing', local:'Saved on this device' };
  dot.title = labels[status] || '';
  if (status === 'local') { lbl.textContent = 'On this device'; }
  else if (status === 'setup') { lbl.textContent = 'Share'; }
  else if (status === 'offline') { lbl.textContent = 'Offline'; }
  else if (status === 'syncing') { lbl.textContent = 'Sharing…'; }
  else if (status === 'synced') { lbl.textContent = loadMoveCode() || 'Shared'; }
}

// ── State ────────────────────────────────────────────────────────────────────
let projects = [];
let activeProjectId = null;
let boxes = [];
let activeRoom   = '';
let searchQuery  = '';
let editingId    = null;
let deletingId   = null;
let detailId     = null;
let editingProjectId = null;

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function randomToken(length) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, value => chars[value % chars.length]).join('');
}
function nextBoxNumber() {
  if (!boxes.length) return 1;
  return Math.max(...boxes.map(b => Number(b.number) || 0)) + 1;
}

function projectCounts(project) {
  const projectBoxes = normalizeBoxes(project.boxes || []);
  return {
    boxes: projectBoxes.length,
    items: projectBoxes.reduce((sum, box) => sum + box.items.length, 0)
  };
}

function formatProjectDate(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function slugifyFileName(value) {
  return String(value || 'project').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';
}

function clearSearchState() {
  activeRoom = '';
  searchQuery = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('clearSearch').style.display = 'none';
}

function stopSync() {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  syncActive = false;
}

function updateActiveProjectHeader() {
  const project = getActiveProject();
  const isDashboard = document.body.classList.contains('dashboard-mode');
  document.getElementById('activeProjectName').textContent = isDashboard ? '' : (project ? project.name : '');
  const code = project && project.moveCode ? project.moveCode : 'Not shared';
  const codeDisplay = document.getElementById('codeDisplay');
  if (codeDisplay) codeDisplay.textContent = code;
}

function renderDashboard() {
  const grid = document.getElementById('projectGrid');
  grid.innerHTML = projects.map(project => {
    const counts = projectCounts(project);
    const note = project.subtitle ? `<p>${escH(project.subtitle)}</p>` : '<p>No note yet</p>';
    return `
      <article class="project-card" data-id="${escH(project.id)}">
        <button class="project-edit-btn" data-id="${escH(project.id)}" aria-label="Edit ${escH(project.name)}" title="Edit project">✎</button>
        <button class="project-delete-btn" data-id="${escH(project.id)}" aria-label="Delete ${escH(project.name)}" title="Delete project">🗑</button>
        <div class="project-card-icon" aria-hidden="true">📦</div>
        <div class="project-card-body">
          <h2>${escH(project.name)}</h2>
          ${note}
          <div class="project-stats">
            <span><b>${counts.boxes}</b> box${counts.boxes !== 1 ? 'es' : ''}</span>
            <span><b>${counts.items}</b> item${counts.items !== 1 ? 's' : ''}</span>
          </div>
          <div class="project-footer">
            <span>${project.moveCode ? 'Sharing ready' : 'Local only'}</span>
            <span>Updated ${formatProjectDate(project.updatedAt)}</span>
          </div>
        </div>
      </article>`;
  }).join('');

  grid.querySelectorAll('.project-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('.project-edit-btn') || e.target.closest('.project-delete-btn')) return;
      openProject(card.dataset.id);
    });
  });
  grid.querySelectorAll('.project-edit-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openProjectModal(btn.dataset.id);
    });
  });
  grid.querySelectorAll('.project-delete-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      deleteProject(btn.dataset.id);
    });
  });
}

function deleteProject(id) {
  const project = projects.find(p => p.id === id);
  if (!project) return;
  const counts = projectCounts(project);
  const boxText = `${counts.boxes} box${counts.boxes !== 1 ? 'es' : ''}`;
  if (!confirm(`Delete "${project.name}" and its ${boxText} from this device? This does not delete shared copies on other devices.`)) return;
  projects = projects.filter(p => p.id !== id);
  if (!projects.length) projects.push(createProject());
  if (activeProjectId === id || !projects.some(p => p.id === activeProjectId)) {
    saveActiveProjectId(projects[0].id);
    boxes = loadLocalBoxes();
  }
  saveProjects();
  renderDashboard();
  updateActiveProjectHeader();
  toast('Project deleted');
}

function showDashboard() {
  stopSync();
  document.body.classList.add('dashboard-mode');
  document.body.classList.remove('tracker-mode');
  updateActiveProjectHeader();
  setSyncStatus('local');
  renderDashboard();
}

async function showTracker() {
  document.body.classList.remove('dashboard-mode');
  document.body.classList.add('tracker-mode');
  updateActiveProjectHeader();
  render();
  const shareId = loadMoveCode();
  const inviteSecret = loadInviteSecret();
  if (shareId && inviteSecret) {
    try {
      await initFirebase();
      await ensureParticipant(shareId, inviteSecret);
      startSync(shareId);
    } catch (_) {
      setSyncStatus('local');
      toast('Sharing is offline — saved on this device');
    }
  } else {
    setSyncStatus('local');
  }
}

async function openProject(id) {
  const project = projects.find(p => p.id === id);
  if (!project) return;
  stopSync();
  saveActiveProjectId(project.id);
  boxes = loadLocalBoxes();
  clearSearchState();
  await showTracker();
}

function openProjectModal(id) {
  editingProjectId = id || null;
  const project = id ? projects.find(p => p.id === id) : null;
  document.getElementById('projectModalTitle').textContent = project ? 'Edit Project' : 'New Project';
  document.getElementById('fldProjectName').value = project ? project.name : '';
  document.getElementById('fldProjectSubtitle').value = project ? project.subtitle : '';
  showOverlay('projectOverlay');
  setTimeout(() => document.getElementById('fldProjectName').focus(), 300);
}

async function saveProject() {
  const name = document.getElementById('fldProjectName').value.trim();
  const subtitle = document.getElementById('fldProjectSubtitle').value.trim();
  if (!name) { shake('fldProjectName'); return; }
  let project;
  if (editingProjectId) {
    project = projects.find(p => p.id === editingProjectId);
    if (!project) return;
    project.name = name;
    project.subtitle = subtitle;
    touchProject(project);
    saveProjects();
    closeOverlay('projectOverlay');
    updateActiveProjectHeader();
    renderDashboard();
    toast('Project updated');
  } else {
    project = createProject({ name, subtitle });
    projects.unshift(project);
    saveActiveProjectId(project.id);
    saveProjects();
    boxes = [];
    clearSearchState();
    closeOverlay('projectOverlay');
    toast('Project created');
    await showTracker();
  }
  editingProjectId = null;
}

// ── Rendering ────────────────────────────────────────────────────────────────
function filteredBoxes() {
  let list = boxes;
  if (activeRoom) list = list.filter(b => b.room === activeRoom);
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(b =>
      String(b.number).includes(q) ||
      b.room.toLowerCase().includes(q) ||
      (b.label||'').toLowerCase().includes(q) ||
      (b.packedFrom||'').toLowerCase().includes(q) ||
      b.items.some(i => i.toLowerCase().includes(q))
    );
  }
  return list;
}

function renderChips() {
  const rooms = [...new Set(boxes.map(b => b.room).filter(Boolean))].sort();
  const wrap = document.getElementById('roomChips');
  wrap.innerHTML = `<button class="chip${!activeRoom?' active':''}" data-room="">All Boxes</button>`;
  rooms.forEach(r => {
    const c = getRoomColor(r);
    const btn = document.createElement('button');
    btn.className = 'chip' + (r === activeRoom ? ' active' : '');
    btn.dataset.room = r;
    btn.style.setProperty('--room-color', c);
    if (r === activeRoom) btn.style.background = c;
    btn.textContent = r;
    wrap.appendChild(btn);
  });
  const dl = document.getElementById('roomDatalist');
  dl.innerHTML = rooms.map(r => `<option value="${escH(r)}">`).join('');
}

function renderStats() {
  const total = boxes.length;
  const items = boxes.reduce((s, b) => s + b.items.length, 0);
  document.getElementById('statBoxes').innerHTML = `<b>📦 ${total}</b> box${total!==1?'es':''}`;
  document.getElementById('statItems').innerHTML = `<b>🧾 ${items}</b> item${items!==1?'s':''}`;
}

function renderGrid() {
  const list  = filteredBoxes();
  const grid  = document.getElementById('boxGrid');
  const empty = document.getElementById('emptyState');
  const noRes = document.getElementById('noResults');
  if (!boxes.length) {
    grid.innerHTML = ''; empty.style.display = 'flex'; noRes.style.display = 'none'; return;
  }
  empty.style.display = 'none';
  if (!list.length) { grid.innerHTML = ''; noRes.style.display = 'block'; return; }
  noRes.style.display = 'none';
  const sorted = [...list].sort((a, b) => (Number(a.number)||0) - (Number(b.number)||0));
  grid.innerHTML = sorted.map(box => cardHTML(box)).join('');
  grid.querySelectorAll('.box-card').forEach(card => {
    const id = card.dataset.id;
    card.addEventListener('click', e => { if (e.target.closest('.card-actions')) return; openDetail(id); });
    card.querySelector('.btn-edit').addEventListener('click', e => { e.stopPropagation(); openBoxModal(id); });
    card.querySelector('.btn-del').addEventListener('click',  e => { e.stopPropagation(); openDelete(id); });
  });
}

function cardHTML(box) {
  const color   = getRoomColor(box.room);
  const itemText = `${box.items.length} item${box.items.length !== 1 ? 's' : ''}`;
  const photoCount = Array.isArray(box.photos) ? box.photos.length : 0;
  const photoText = `${photoCount} photo${photoCount !== 1 ? 's' : ''}`;
  const shownItems = box.items.slice(0, 3).map(i => escH(i));
  const moreCount = box.items.length - shownItems.length;
  const previewHTML = box.items.length
    ? `<span class="preview-list">${shownItems.join(' <span class="preview-dot">•</span> ')}</span>${moreCount > 0 ? `<span class="item-more">+${moreCount} more</span>` : ''}`
    : '<span class="preview-list empty">No items yet</span>';
  return `
  <div class="box-card" data-id="${box.id}" style="--room-color:${color}">
    <div class="card-main">
      <div class="card-top">
        <div class="box-title-wrap">
          <div class="box-icon" aria-hidden="true">📦</div>
          <div class="box-title-text">
            <div class="box-num">Box ${escH(String(box.number))}</div>
            <div class="item-count">🧾 ${escH(itemText)}${photoCount ? ` · 📷 ${escH(photoText)}` : ''}</div>
          </div>
        </div>
        <div class="card-meta">
          <div class="room-badge"><div class="room-dot"></div><div class="room-name">${escH(box.room)}</div></div>
          <div class="box-packed-from${box.packedFrom?'':' empty'}">${box.packedFrom?`From: ${escH(box.packedFrom)}`:'From:'}</div>
          ${box.label?`<div class="box-label">🏷️ ${escH(box.label)}</div>`:''}
        </div>
      </div>
      <div class="item-preview"><span class="item-preview-icon" aria-hidden="true">📋</span><span class="preview-text">${previewHTML}</span></div>
    </div>
    <div class="card-actions" aria-label="Box actions">
      <button class="card-btn btn-edit" aria-label="Edit Box ${escH(String(box.number))}" title="Edit">✎</button>
      <button class="card-btn btn-del" aria-label="Delete Box ${escH(String(box.number))}" title="Delete">🗑</button>
    </div>
  </div>`;
}

function render() { renderChips(); renderStats(); renderGrid(); }

function escH(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function escAttr(s) {
  return escH(s).replace(/'/g,'&#39;');
}

// ── Box Modal (Add/Edit) ─────────────────────────────────────────────────────
function openBoxModal(id) {
  editingId = id || null;
  const box = id ? boxes.find(b => b.id === id) : null;
  document.getElementById('boxModalTitle').textContent = box ? '✎ Edit Box' : '📦 Add Box';
  document.getElementById('fldNumber').value = box ? box.number : nextBoxNumber();
  document.getElementById('fldRoom').value   = box ? box.room   : '';
  document.getElementById('fldPackedFrom').value = box ? (box.packedFrom||'') : '';
  document.getElementById('fldLabel').value  = box ? (box.label||'') : '';
  showOverlay('boxOverlay');
  setTimeout(() => document.getElementById(box ? 'fldRoom' : 'fldNumber').focus(), 300);
}

async function saveBox() {
  const num   = document.getElementById('fldNumber').value.trim();
  const room  = document.getElementById('fldRoom').value.trim();
  const packedFrom = document.getElementById('fldPackedFrom').value.trim();
  const label = document.getElementById('fldLabel').value.trim();
  if (!num)  { shake('fldNumber'); return; }
  if (!room) { shake('fldRoom');   return; }
  const isDuplicate = boxes.some(b => b.id !== editingId && String(b.number) === num);
  if (isDuplicate) { shake('fldNumber'); toast(`Box ${num} already exists`); return; }

  let box;
  if (editingId) {
    box = boxes.find(b => b.id === editingId);
    if (box) { box.number = num; box.room = room; box.packedFrom = packedFrom; box.label = label; }
  } else {
    box = { id: uid(), number: num, room, packedFrom, label, items: [], photos: [] };
    boxes.push(box);
  }
  closeOverlay('boxOverlay');
  render();
  toast(editingId ? 'Box updated' : 'Box added ✓');
  editingId = null;
  await writeBox(box);
}

// ── Detail Sheet ─────────────────────────────────────────────────────────────
function openDetail(id) {
  detailId = id;
  renderDetail();
  showOverlay('detailOverlay');
  setTimeout(() => document.getElementById('newItemInput').focus(), 350);
}

function renderDetail() {
  const box = boxes.find(b => b.id === detailId);
  if (!box) return;
  if (!Array.isArray(box.photos)) box.photos = [];
  const color = getRoomColor(box.room);
  document.getElementById('detailNum').textContent          = `Box ${box.number}`;
  document.getElementById('detailRoomName').textContent     = box.room;
  document.getElementById('detailRoomDot').style.background = color;
  const packedFromEl = document.getElementById('detailPackedFrom');
  packedFromEl.textContent = box.packedFrom ? `From: ${box.packedFrom}` : '';
  packedFromEl.style.display = box.packedFrom ? 'block' : 'none';

  document.getElementById('photoCountBadge').textContent = box.photos.length;
  const photoGrid = document.getElementById('photoGrid');
  const photoEmpty = document.getElementById('photosEmpty');
  if (!box.photos.length) {
    photoGrid.innerHTML = '';
    photoEmpty.style.display = 'block';
  } else {
    photoEmpty.style.display = 'none';
    photoGrid.innerHTML = box.photos.map((photo, i) => `
      <div class="photo-tile">
        <button class="photo-view" data-idx="${i}" aria-label="Enlarge photo ${i + 1}">
          <img src="${escAttr(photo)}" alt="Photo ${i + 1} for Box ${escH(String(box.number))}">
        </button>
        <button class="remove-photo" data-idx="${i}" aria-label="Remove photo" title="Remove photo">×</button>
      </div>
    `).join('');
    photoGrid.querySelectorAll('.photo-view').forEach(btn => {
      btn.addEventListener('click', () => openPhotoViewer(Number(btn.dataset.idx)));
    });
    photoGrid.querySelectorAll('.remove-photo').forEach(btn => {
      btn.addEventListener('click', () => removePhoto(Number(btn.dataset.idx)));
    });
  }

  document.getElementById('itemCountBadge').textContent     = box.items.length;
  const list = document.getElementById('itemList');
  const emp  = document.getElementById('itemsEmpty');
  if (!box.items.length) {
    list.innerHTML = ''; emp.style.display = 'block';
  } else {
    emp.style.display = 'none';
    list.innerHTML = box.items.map((item, i) =>
      `<li class="item-row" data-idx="${i}">
        <span>${escH(item)}</span>
        <button class="del-item" data-idx="${i}" aria-label="Remove item" title="Remove item">🗑</button>
      </li>`
    ).join('');
    list.querySelectorAll('.del-item').forEach(btn => {
      btn.addEventListener('click', () => removeItem(Number(btn.dataset.idx)));
    });
  }
}

async function addItem() {
  const input = document.getElementById('newItemInput');
  const val   = input.value.trim();
  if (!val) return;
  const box = boxes.find(b => b.id === detailId);
  if (!box) return;
  box.items.push(val);
  input.value = '';
  renderDetail(); renderStats(); renderGrid();
  await writeBox(box);
}

async function removeItem(idx) {
  const box = boxes.find(b => b.id === detailId);
  if (!box) return;
  box.items.splice(idx, 1);
  renderDetail(); renderStats(); renderGrid();
  await writeBox(box);
}

function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Not an image')); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 700;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.62));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function addPhotos(files) {
  const box = boxes.find(b => b.id === detailId);
  if (!box || !files.length) return;
  if (!Array.isArray(box.photos)) box.photos = [];
  const remainingSlots = Math.max(0, 4 - box.photos.length);
  if (!remainingSlots) { toast('This box already has 4 photos'); return; }
  const selected = Array.from(files).slice(0, remainingSlots);
  try {
    toast('Adding photo' + (selected.length !== 1 ? 's…' : '…'));
    const photos = await Promise.all(selected.map(compressPhoto));
    box.photos.push(...photos);
    renderDetail(); renderGrid();
    await writeBox(box);
    toast(`${photos.length} photo${photos.length !== 1 ? 's' : ''} added`);
  } catch (_) {
    toast('Could not add that photo');
  }
}

async function removePhoto(idx) {
  const box = boxes.find(b => b.id === detailId);
  if (!box || !Array.isArray(box.photos)) return;
  box.photos.splice(idx, 1);
  renderDetail(); renderGrid();
  await writeBox(box);
  toast('Photo removed');
}

function openPhotoViewer(idx) {
  const box = boxes.find(b => b.id === detailId);
  if (!box || !Array.isArray(box.photos) || !box.photos[idx]) return;
  document.getElementById('photoViewerImg').src = box.photos[idx];
  document.getElementById('photoViewerCaption').textContent = `Box ${box.number} · Photo ${idx + 1} of ${box.photos.length}`;
  document.getElementById('photoViewer').classList.add('open');
}

function closePhotoViewer() {
  const viewer = document.getElementById('photoViewer');
  viewer.classList.remove('open');
  document.getElementById('photoViewerImg').src = '';
}

// ── Delete ────────────────────────────────────────────────────────────────────
function openDelete(id) {
  deletingId = id;
  const box = boxes.find(b => b.id === id);
  document.getElementById('deleteBoxLabel').textContent =
    box ? `Box ${box.number} — ${box.room}` : 'this box';
  showOverlay('deleteOverlay');
}

async function confirmDelete() {
  const id = deletingId;
  boxes = boxes.filter(b => b.id !== id);
  closeOverlay('deleteOverlay');
  render();
  toast('Box deleted');
  deletingId = null;
  await eraseBox(id);
}

// ── Print ─────────────────────────────────────────────────────────────────────
function printBox(id) {
  const box     = id ? boxes.find(b => b.id === id) : null;
  const toPrint = box ? [box] : filteredBoxes();
  const area    = document.getElementById('printArea');
  area.innerHTML = toPrint.map(b => `
    <div class="print-page">
      <div class="print-num">Box ${escH(String(b.number))}</div>
      <div class="print-room">${escH(b.room)}</div>
      ${b.packedFrom?`<div class="print-packed-from">From: ${escH(b.packedFrom)}</div>`:''}
      ${b.label?`<div class="print-label">${escH(b.label)}</div>`:''}
      <hr class="print-divider">
      <div class="print-items-title">Contents (${b.items.length} item${b.items.length!==1?'s':''})</div>
      ${b.items.length
        ? b.items.map(i=>`<div class="print-item">• ${escH(i)}</div>`).join('')
        : '<div class="print-item" style="color:#aaa">Empty box</div>'}
      <div class="print-footer">BoxTracker</div>
    </div>`).join('');
  closeOverlay('detailOverlay');
  setTimeout(() => window.print(), 200);
}

// ── Overlay helpers ───────────────────────────────────────────────────────────
function showOverlay(id) {
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeOverlay(id) {
  document.getElementById(id).classList.remove('open');
  if (!document.querySelector('.overlay.open')) document.body.style.overflow = '';
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ── Shake ─────────────────────────────────────────────────────────────────────
function shake(id) {
  const el = document.getElementById(id);
  el.style.animation = 'none';
  el.offsetHeight;
  el.style.animation   = 'shake 0.35s ease';
  el.style.borderColor = 'var(--red)';
  el.focus();
  setTimeout(() => { el.style.borderColor = ''; el.style.animation = ''; }, 1200);
}

// ── Setup & Sharing ───────────────────────────────────────────────────────────
function showSetup() {
  document.getElementById('setupOverlay').classList.remove('hidden');
}
function hideSetup() {
  document.getElementById('setupOverlay').classList.add('hidden');
}

function encodeSharePayload(shareId, inviteSecret) {
  return btoa(JSON.stringify({ shareId, inviteSecret }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function decodeSharePayload(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  return JSON.parse(atob(padded));
}

function getShareCode() {
  const shareId = loadMoveCode();
  const inviteSecret = loadInviteSecret();
  return shareId && inviteSecret ? `${shareId}.${inviteSecret}` : null;
}

function parseInvite(raw) {
  let value = String(raw || '').trim();
  if (!value) throw new Error('Missing invite');

  try {
    const url = new URL(value);
    if (url.hash.startsWith('#join=')) value = url.hash.slice(6);
    else if (url.searchParams.get('join')) value = url.searchParams.get('join');
  } catch (_) {
    const match = value.match(/#join=([^\s&]+)/) || value.match(/[?&]join=([^\s&]+)/);
    if (match) value = match[1];
  }

  value = decodeURIComponent(value).trim();
  if (value.includes('.')) {
    const [shareId, inviteSecret] = value.split('.');
    if (shareId && inviteSecret) return { shareId, inviteSecret };
  }

  const payload = decodeSharePayload(value);
  if (payload.shareId && payload.inviteSecret) return payload;
  throw new Error('Invalid invite');
}

function getInviteUrl() {
  const shareId = loadMoveCode();
  const inviteSecret = loadInviteSecret();
  if (!shareId || !inviteSecret) return null;
  return window.location.origin + window.location.pathname + '#join=' + encodeSharePayload(shareId, inviteSecret);
}

function withTimeout(promise, message, ms = 20000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function sharingErrorMessage(error, fallback) {
  const message = String(error && error.message ? error.message : error || '');
  if (message.includes('timed out')) return message;
  if (message.includes('auth/configuration-not-found') || message.includes('auth/admin-restricted-operation') || message.includes('auth/operation-not-allowed')) {
    return 'Anonymous sign-in is not enabled in Firebase Authentication yet.';
  }
  if (message.includes('auth/unauthorized-domain')) {
    return 'This website domain is not authorized in Firebase Authentication. Add your Netlify/app domain under Firebase Authentication settings.';
  }
  if (message.includes('permission-denied') || message.includes('Missing or insufficient permissions')) {
    return 'Firebase rules blocked sharing. Check that the Firestore rules from FIREBASE_OWNER_SETUP.md are published.';
  }
  if (message.includes('unavailable') || message.includes('network') || message.includes('offline')) {
    return 'Could not reach Firebase. Check your internet connection and try again.';
  }
  return fallback;
}

async function joinFromInput(inputId, errorId, done) {
  const raw = document.getElementById(inputId).value.trim();
  const errEl = document.getElementById(errorId);
  errEl.style.display = 'none';
  if (!raw) { errEl.textContent = 'Paste an invite link or share code first.'; errEl.style.display = 'block'; return; }
  try {
    const payload = parseInvite(raw);
    await withTimeout(
      joinSharedProject(payload.shareId, payload.inviteSecret),
      'Joining timed out. Check Firebase Authentication, Firestore rules, and your internet connection.'
    );
    hideSetup();
    closeOverlay('codeOverlay');
    if (done) done(payload.shareId);
  } catch (e) {
    errEl.textContent = sharingErrorMessage(e, 'Could not join that shared project.');
    errEl.style.display = 'block';
  }
}

async function createSharingFromSetup() {
  const btn = document.getElementById('createMoveBtn');
  const errEl = document.getElementById('configError');
  errEl.style.display = 'none';
  btn.textContent = 'Creating…';
  btn.disabled = true;
  try {
    const { shareId } = await withTimeout(
      createSharedProject(),
      'Creating timed out. Check Firebase Authentication, Firestore rules, and your internet connection.'
    );
    hideSetup();
    updateInviteSheet();
    closeOverlay('codeOverlay');
    toast(`Sharing is on: ${shareId}`);
  } catch (e) {
    errEl.textContent = sharingErrorMessage(e, 'Could not turn on sharing.');
    errEl.style.display = 'block';
  } finally {
    btn.textContent = 'Create sharing link ✦';
    btn.disabled = false;
  }
}

function openSyncSetup() {
  closeOverlay('codeOverlay');
  closeOverlay('inviteOverlay');
  showSetup();
}

function updateInviteSheet() {
  const shareId = loadMoveCode();
  const url = getInviteUrl();
  document.getElementById('inviteCodeDisplay').textContent = url ? shareId : 'Not shared';
  document.getElementById('inviteHelpText').textContent = url
    ? 'Share this invite only with people you trust. Anyone with it can view and edit this project.'
    : 'Turn on sharing first, then invite someone to see and edit the same box list.';
  document.getElementById('inviteShareBtn').disabled = !url;
  document.getElementById('inviteCopyBtn').disabled = !url;
}

function copyInviteLink() {
  const url = getInviteUrl();
  if (!url) { toast('Turn on sharing first'); return; }
  navigator.clipboard.writeText(url)
    .then(() => toast('Invite link copied!'))
    .catch(() => { prompt('Invite link:', url); });
}

function shareInviteLink() {
  const url = getInviteUrl();
  if (!url) { toast('Turn on sharing first'); return; }
  if (navigator.share) {
    navigator.share({
      title: 'Join my moving boxes',
      text: 'Here is a link to my BoxTracker project!',
      url
    }).catch(() => {});
  } else {
    copyInviteLink();
  }
}

// ── Sharing Sheet ─────────────────────────────────────────────────────────────
document.getElementById('syncBtn').addEventListener('click', () => {
  showOverlay('codeOverlay');
});

document.getElementById('inviteBtn').addEventListener('click', () => {
  updateInviteSheet();
  showOverlay('inviteOverlay');
});

document.getElementById('closeSetup').addEventListener('click', hideSetup);
document.getElementById('closeCodeSheet').addEventListener('click', () => closeOverlay('codeOverlay'));
document.getElementById('closeInviteSheet').addEventListener('click', () => closeOverlay('inviteOverlay'));
document.getElementById('setupSyncBtn').addEventListener('click', openSyncSetup);
document.getElementById('inviteSetupSyncBtn').addEventListener('click', openSyncSetup);
document.getElementById('createMoveBtn').addEventListener('click', createSharingFromSetup);
document.getElementById('useLinkBtn').addEventListener('click', () => joinFromInput('joinLinkInput', 'linkError', shareId => toast(`Joined shared project: ${shareId}`)));
document.getElementById('inviteShareBtn').addEventListener('click', shareInviteLink);
document.getElementById('inviteCopyBtn').addEventListener('click', copyInviteLink);

document.getElementById('exportBtn').addEventListener('click', () => {
  const project = ensureActiveProject();
  const payload = {
    app: 'BoxTracker',
    version: 2,
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: project.name,
      subtitle: project.subtitle,
      moveCode: project.moveCode,
      boxes
    },
    boxes
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `boxtracker-${slugifyFileName(project.name)}-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Project backup exported');
});

document.getElementById('importBtn').addEventListener('click', () => {
  document.getElementById('importFile').click();
});

document.getElementById('importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const imported = normalizeBoxes(data.project && data.project.boxes ? data.project.boxes : (Array.isArray(data) ? data : data.boxes));
    if (!imported.length) throw new Error('No boxes found');
    if (boxes.length && !confirm('Replace this project’s current boxes with this backup?')) return;
    boxes = imported;
    saveLocalBoxes();
    render();
    if (syncActive) await uploadLocalBoxes(loadMoveCode());
    closeOverlay('codeOverlay');
    toast(`Imported ${boxes.length} box${boxes.length !== 1 ? 'es' : ''}`);
  } catch (_) {
    toast('Could not import that backup');
  } finally {
    e.target.value = '';
  }
});

document.getElementById('copyCodeBtn').addEventListener('click', () => {
  const code = getShareCode();
  if (!code) { toast('Turn on sharing first'); return; }
  navigator.clipboard.writeText(code)
    .then(() => toast('Share code copied!'))
    .catch(() => { prompt('Share code:', code); });
});

document.getElementById('shareLinkBtn').addEventListener('click', shareInviteLink);

document.getElementById('switchCodeBtn').addEventListener('click', () => {
  joinFromInput('switchCodeInput', 'switchError', shareId => toast(`Joined shared project: ${shareId}`));
});

// ── App-level event listeners ─────────────────────────────────────────────────
document.getElementById('homeBtn').addEventListener('click', showDashboard);
document.getElementById('newProjectBtn').addEventListener('click', () => openProjectModal());
document.getElementById('saveProjectBtn').addEventListener('click', saveProject);
document.getElementById('cancelProjectModal').addEventListener('click', () => closeOverlay('projectOverlay'));
document.getElementById('closeProjectModal').addEventListener('click', () => closeOverlay('projectOverlay'));
document.getElementById('fldProjectName').addEventListener('keydown', e => { if (e.key==='Enter') saveProject(); });

document.getElementById('fab').addEventListener('click', () => openBoxModal());
document.getElementById('saveBoxBtn').addEventListener('click', saveBox);
document.getElementById('cancelBoxModal').addEventListener('click', () => closeOverlay('boxOverlay'));
document.getElementById('closeBoxModal').addEventListener('click',  () => closeOverlay('boxOverlay'));
document.getElementById('closeDetail').addEventListener('click',    () => closeOverlay('detailOverlay'));
document.getElementById('doneDetailBtn').addEventListener('click',  () => closeOverlay('detailOverlay'));
document.getElementById('detailEditBtn').addEventListener('click',  () => { closeOverlay('detailOverlay'); openBoxModal(detailId); });
document.getElementById('addItemBtn').addEventListener('click', addItem);
document.getElementById('newItemInput').addEventListener('keydown', e => { if (e.key==='Enter') { e.preventDefault(); addItem(); }});
document.getElementById('addPhotoBtn').addEventListener('click', () => document.getElementById('photoInput').click());
document.getElementById('photoInput').addEventListener('change', async e => {
  await addPhotos(e.target.files);
  e.target.value = '';
});
document.getElementById('closePhotoViewer').addEventListener('click', closePhotoViewer);
document.getElementById('photoViewer').addEventListener('click', e => {
  if (e.target.id === 'photoViewer' || e.target.classList.contains('photo-viewer-inner')) closePhotoViewer();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('photoViewer').classList.contains('open')) closePhotoViewer();
});
document.getElementById('printBoxBtn').addEventListener('click', () => printBox(detailId));
document.getElementById('closeDeleteModal').addEventListener('click', () => closeOverlay('deleteOverlay'));
document.getElementById('cancelDeleteBtn').addEventListener('click', () => closeOverlay('deleteOverlay'));
document.getElementById('confirmDeleteBtn').addEventListener('click', confirmDelete);

document.querySelectorAll('.overlay').forEach(ov => {
  ov.addEventListener('click', e => { if (e.target === ov) closeOverlay(ov.id); });
});

document.getElementById('roomChips').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  activeRoom = chip.dataset.room;
  render();
});

document.getElementById('searchInput').addEventListener('input', e => {
  searchQuery = e.target.value;
  document.getElementById('clearSearch').style.display = searchQuery ? 'block' : 'none';
  renderGrid();
});
document.getElementById('clearSearch').addEventListener('click', () => {
  searchQuery = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('clearSearch').style.display = 'none';
  renderGrid();
});

document.getElementById('fldNumber').addEventListener('keydown', e => { if (e.key==='Enter') document.getElementById('fldRoom').focus(); });
document.getElementById('fldRoom').addEventListener('keydown',   e => { if (e.key==='Enter') document.getElementById('fldLabel').focus(); });
document.getElementById('fldLabel').addEventListener('keydown',  e => { if (e.key==='Enter') saveBox(); });

// ── PWA Install ───────────────────────────────────────────────────────────────
let deferredInstall;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  document.getElementById('installBtn').hidden = false;
});
document.getElementById('installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  const { outcome } = await deferredInstall.userChoice;
  if (outcome === 'accepted') {
    document.getElementById('installBtn').hidden = true;
    deferredInstall = null;
    toast('App installed!');
  }
});
window.addEventListener('appinstalled', () => {
  document.getElementById('installBtn').hidden = true;
  deferredInstall = null;
});

// ── Service Worker ────────────────────────────────────────────────────────────
if (!isCapacitorNative() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ── Boot ──────────────────────────────────────────────────────────────────────
(async function boot() {
  loadProjects();
  boxes = loadLocalBoxes();
  hideSetup();
  showDashboard();

  const hash = window.location.hash;
  if (hash.startsWith('#join=')) {
    try {
      const payload = parseInvite(hash);
      history.replaceState(null, '', window.location.pathname);
      await joinSharedProject(payload.shareId, payload.inviteSecret);
      await showTracker();
      toast('Joined shared project: ' + payload.shareId);
    } catch (_) {
      toast('Could not read that invite link');
    }
  }
})();
