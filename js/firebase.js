// ─── FIRESTORE HELPERS (per-user) ───
function getFirebaseApiKey() {
  const apiKey = window.FIREBASE_API_KEY || (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey);
  if (!apiKey) throw new Error("Missing Firebase API key. Update js/firebase-config.js.");
  return apiKey;
}

function getCenterId() {
  return (window.APP_CONFIG && window.APP_CONFIG.centerId) || "default";
}

function centerCol(col) {
  return window.db.collection("centers").doc(getCenterId()).collection(col);
}

function userCol(uid, col) { return centerCol(col); }

function legacyUserCol(uid, col) {
  return window.db.collection("users").doc(uid).collection(col);
}

function emailDocId(email) {
  return (email || "").toLowerCase().replace(/[^a-z0-9]/g, "_");
}

async function commitClassesSnapshot(uid, classes) {
  const col = userCol(uid, "classes");
  const existing = await col.get();
  const newIds = new Set((classes || []).map(c => c.id));
  const batch = window.db.batch();

  existing.docs.forEach(d => {
    if (!newIds.has(d.id)) batch.delete(col.doc(d.id));
  });
  (classes || []).forEach((cls, idx) => {
    batch.set(col.doc(cls.id), { ...cls, order: idx });
  });
  await batch.commit();
}

async function commitDocumentsSnapshot(uid, docs) {
  const col = userCol(uid, "documents");
  const existing = await col.get();
  const newIds = new Set((docs || []).map(d => d.id));
  const batch = window.db.batch();
  existing.docs.forEach(d => {
    if (!newIds.has(d.id)) batch.delete(col.doc(d.id));
  });
  (docs || []).forEach((doc, idx) => {
    batch.set(col.doc(doc.id), { ...doc, order: idx });
  });
  await batch.commit();
}

async function commitPaidSnapshot(uid, classId, year, month, map) {
  const docId = `${classId}_${year}_${month}`;
  const cleanMap = {};
  Object.entries(map || {}).forEach(([k, v]) => { if (v === true) cleanMap[k] = true; });
  await userCol(uid, "paid").doc(docId).set(cleanMap);
}

async function commitProfileSnapshot(uid, profile) {
  await userCol(uid, "settings").doc("profile").set(profile || DEFAULT_PROFILE);
}

async function commitTimetableSnapshot(uid, entries) {
  await userCol(uid, "settings").doc("timetable").set({ entries: entries || [] });
}

async function commitAttendanceStateSnapshot(state) {
  if (!state || !state.classId || !state.sessionId) throw new Error("Missing attendance state id");
  const sessionKey = attendanceStateId(state.classId, state.sessionId);
  await attendanceStatesCol().doc(sessionKey).set({
    ...(state || {}),
    sessionKey,
    updatedAt: state.updatedAt || new Date().toISOString()
  }, { merge: true });
}

async function commitAttendanceLogSnapshot(logId, log) {
  await attendanceLogsCol().doc(logId).set({
    ...(log || {}),
    at: (log && log.at) || new Date().toISOString()
  });
}

async function loadClassesFromDB(uid) {
  try {
    const snap = await withFirestoreTimeout(userCol(uid, "classes").orderBy("order").get(), "Load classes");
    if (snap.empty) {
      const cachedClasses = loadClasses();
      if ((snap.metadata && snap.metadata.fromCache) || !isBrowserOnline()) return cachedClasses;
      if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email)) {
        const legacySnap = await legacyUserCol(uid, "classes").orderBy("order").get();
        if (!legacySnap.empty) {
          const legacyClasses = legacySnap.docs.map(d => d.data());
          await saveClassesToDB(uid, legacyClasses);
          return legacyClasses;
        }
        const localClasses = loadClasses();
        if (localClasses.length > 0) {
          await saveClassesToDB(uid, localClasses);
          return localClasses;
        }
      }
      return [];
    }
    const classes = snap.docs.map(d => d.data());
    saveClasses(classes);
    return classes;
  } catch(e) {
    console.warn("Firestore read failed:", e);
    return loadClasses();
  }
}

async function saveClassesToDB(uid, classes) {
  const list = classes || [];
  saveClasses(list);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("classes", `${uid}:${getCenterId()}`, { uid, classes: list });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitClassesSnapshot(uid, list), "Save classes");
    removeOfflineMutation("classes", `${uid}:${getCenterId()}`);
    return { offline: false };
  } catch(e) {
    console.warn("Firestore write failed:", e);
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("classes", `${uid}:${getCenterId()}`, { uid, classes: list });
      return { offline: true };
    }
    throw e;
  }

  try {
    const col = userCol(uid, "classes");

    // Lấy tất cả doc hiện có trên Firestore
    const existing = await col.get();
    const existingIds = new Set(existing.docs.map(d => d.id));
    const newIds = new Set(classes.map(c => c.id));

    const batch = window.db.batch();

    // Xóa document không còn trong danh sách mới
    existing.docs.forEach(d => {
      if (!newIds.has(d.id)) {
        batch.delete(col.doc(d.id));
      }
    });

    // Ghi/cập nhật các document mới
    classes.forEach((cls, idx) => {
      batch.set(col.doc(cls.id), { ...cls, order: idx });
    });

    await batch.commit();
    saveClasses(classes);
  } catch(e) {
    console.warn("Firestore write failed:", e);
    throw e;
  }
}

async function loadPaidFromDB(uid, classId, year, month) {
  try {
    const docId = `${classId}_${year}_${month}`;
    const doc = await withFirestoreTimeout(userCol(uid, "paid").doc(docId).get(), "Load paid");
    if (doc.exists) return doc.data() || {};
    if ((doc.metadata && doc.metadata.fromCache) || !isBrowserOnline()) return loadPaid(classId, year, month);
    const localPaid = loadPaid(classId, year, month);
    if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email) && Object.keys(localPaid).length > 0) {
      await savePaidToDB(uid, classId, year, month, localPaid);
      return localPaid;
    }
    return {};
  } catch(e) {
    console.warn("Paid read failed:", e);
    return loadPaid(classId, year, month);
  }
}

async function savePaidToDB(uid, classId, year, month, map) {
  const next = map || {};
  savePaid(classId, year, month, next);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("paid", `${uid}:${classId}:${year}:${month}`, { uid, classId, year, month, map: next });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitPaidSnapshot(uid, classId, year, month, next), "Save paid");
    removeOfflineMutation("paid", `${uid}:${classId}:${year}:${month}`);
    return { offline: false };
  } catch(e) {
    console.warn("savePaidToDB error:", e);
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("paid", `${uid}:${classId}:${year}:${month}`, { uid, classId, year, month, map: next });
      return { offline: true };
    }
    throw e;
  }

  try {
    const docId = `${classId}_${year}_${month}`;
    // Chỉ lưu các id có giá trị true — Firestore không xử lý tốt boolean false
    const cleanMap = {};
    Object.entries(map).forEach(([k, v]) => { if (v === true) cleanMap[k] = true; });
    await userCol(uid, "paid").doc(docId).set(cleanMap);
    savePaid(classId, year, month, map);
  } catch(e) {
    console.warn("savePaidToDB error:", e);
    throw e;
  }
}

async function loadProfileFromDB(uid) {
  try {
    const doc = await withFirestoreTimeout(userCol(uid, "settings").doc("profile").get(), "Load profile");
    if (doc.exists) return { ...DEFAULT_PROFILE, ...doc.data() };
    if ((doc.metadata && doc.metadata.fromCache) || !isBrowserOnline()) return loadProfile();
    if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email)) {
      const legacyDoc = await legacyUserCol(uid, "settings").doc("profile").get();
      if (legacyDoc.exists) {
        const profile = { ...DEFAULT_PROFILE, ...legacyDoc.data() };
        await saveProfileToDB(uid, profile);
        return profile;
      }
      const localProfile = loadProfile();
      if (hasProfileData(localProfile)) {
        await saveProfileToDB(uid, localProfile);
        return localProfile;
      }
    }
    return DEFAULT_PROFILE;
  } catch(e) {
    console.warn("Profile read failed:", e);
    return loadProfile();
  }
}

async function saveProfileToDB(uid, profile) {
  const next = { ...DEFAULT_PROFILE, ...(profile || {}) };
  saveProfile(next);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("profile", `${uid}:${getCenterId()}`, { uid, profile: next });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitProfileSnapshot(uid, next), "Save profile");
    removeOfflineMutation("profile", `${uid}:${getCenterId()}`);
    return { offline: false };
  } catch(e) {
    console.warn("Profile save failed:", e);
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("profile", `${uid}:${getCenterId()}`, { uid, profile: next });
      return { offline: true };
    }
    throw e;
  }

  await userCol(uid, "settings").doc("profile").set(profile);
  saveProfile(profile);
}

function loadClasses() {
  try { return JSON.parse(localStorage.getItem(LS_CLASS)) || []; } catch { return []; }
}
function saveClasses(cls) {
  try { localStorage.setItem(LS_CLASS, JSON.stringify(cls)); } catch {}
}
function loadPaid(classId, year, month) {
  const key = `${LS_PAID_PREFIX}${classId}_${year}_${month}`;
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}
function savePaid(classId, year, month, map) {
  const key = `${LS_PAID_PREFIX}${classId}_${year}_${month}`;
  try { localStorage.setItem(key, JSON.stringify(map)); } catch {}
}

const LS_PROFILE = "diemdanh_profile_v1";
const LS_DOCUMENTS = "diemdanh_documents_v1";
const LS_DEVICE_ID = "diemdanh_device_id_v1";
const LS_LOGIN_SESSION = "diemdanh_login_session_v1";
const LS_ALLOWED_EMAILS = "diemdanh_allowed_emails_v1";
const LS_OFFLINE_QUEUE = "diemdanh_offline_queue_v1";
const LS_ATTENDANCE_STATES = "diemdanh_attendance_states_v1";
const LS_TIMETABLE_PREFIX = "diemdanh_timetable_v1_";
const LS_TRASH = "diemdanh_trash_v1";
const LS_REGISTRATIONS = "diemdanh_registrations_v1";
const LS_ATTENDANCE_LOGS_PREFIX = "diemdanh_attendance_logs_v1_";
const SS_LOGIN_ATTEMPT = "diemdanh_login_attempt_v1";
const ACTIVE_SESSION_STALE_MS = 5 * 60 * 1000;
const OFFLINE_QUEUE_LIMIT = 300;
const DEFAULT_PROFILE = { teacherName: "", phone: "", bank: "", account: "", owner: "", qrDataUrl: "", logoDataUrl: "", passcode: "" };

function makeClientId() {
  if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function getLoginDeviceId() {
  try {
    let id = localStorage.getItem(LS_DEVICE_ID);
    if (!id) {
      id = makeClientId();
      localStorage.setItem(LS_DEVICE_ID, id);
    }
    return id;
  } catch {
    return makeClientId();
  }
}

function clearAppLocalStorage(options = {}) {
  const keepDeviceId = options.keepDeviceId !== false;
  const keepOfflineQueue = options.keepOfflineQueue !== false;
  const keepAllowedEmails = options.keepAllowedEmails !== false;
  let deviceId = "";
  let offlineQueue = "";
  let allowedEmails = "";
  try {
    if (keepDeviceId) deviceId = localStorage.getItem(LS_DEVICE_ID) || "";
    if (keepOfflineQueue) offlineQueue = localStorage.getItem(LS_OFFLINE_QUEUE) || "";
    if (keepAllowedEmails) allowedEmails = localStorage.getItem(LS_ALLOWED_EMAILS) || "";
    localStorage.clear();
    if (keepDeviceId && deviceId) localStorage.setItem(LS_DEVICE_ID, deviceId);
    if (keepOfflineQueue && offlineQueue) localStorage.setItem(LS_OFFLINE_QUEUE, offlineQueue);
    if (keepAllowedEmails && allowedEmails) localStorage.setItem(LS_ALLOWED_EMAILS, allowedEmails);
  } catch {}
}

function markExclusiveLoginAttempt() {
  try { sessionStorage.setItem(SS_LOGIN_ATTEMPT, "1"); } catch {}
}

function consumeExclusiveLoginAttempt() {
  try {
    const value = sessionStorage.getItem(SS_LOGIN_ATTEMPT) === "1";
    sessionStorage.removeItem(SS_LOGIN_ATTEMPT);
    return value;
  } catch {
    return false;
  }
}

function clearExclusiveLoginAttempt() {
  try { sessionStorage.removeItem(SS_LOGIN_ATTEMPT); } catch {}
}

function isBrowserOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function withFirestoreTimeout(promise, label = "Firestore request", ms = 8000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timed out`);
      error.code = "unavailable";
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function cacheAllowedEmail(email) {
  const lower = (email || "").toLowerCase();
  if (!lower) return;
  const allowed = readJsonStorage(LS_ALLOWED_EMAILS, {});
  allowed[lower] = { email: lower, cachedAt: new Date().toISOString() };
  writeJsonStorage(LS_ALLOWED_EMAILS, allowed);
}

function isCachedEmailAllowed(email) {
  const lower = (email || "").toLowerCase();
  if (!lower) return false;
  return !!readJsonStorage(LS_ALLOWED_EMAILS, {})[lower];
}

function shouldQueueOfflineMutation(error) {
  if (!isBrowserOnline()) return true;
  const code = String(error && error.code || "").toLowerCase();
  const message = String(error && error.message || "").toLowerCase();
  if (["unavailable", "deadline-exceeded", "aborted", "cancelled", "unknown", "internal"].includes(code)) return true;
  return /network|offline|could not reach|backend|transport|timeout|failed to fetch|firebase.*unavailable/.test(message);
}

function offlineMutationId(kind, scope) {
  return `${kind}:${scope}`;
}

function readOfflineQueue() {
  return readJsonStorage(LS_OFFLINE_QUEUE, []);
}

function writeOfflineQueue(queue) {
  writeJsonStorage(LS_OFFLINE_QUEUE, (queue || []).slice(-OFFLINE_QUEUE_LIMIT));
  try { window.dispatchEvent(new CustomEvent("offlineQueueChanged")); } catch {}
}

function enqueueOfflineMutation(kind, scope, payload) {
  const id = offlineMutationId(kind, scope);
  const queue = readOfflineQueue();
  const existing = queue.find(item => item.id === id);
  const item = {
    id,
    kind,
    scope,
    payload: payload || {},
    uid: payload?.uid || (window.auth.currentUser && window.auth.currentUser.uid) || "",
    centerId: getCenterId(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    tries: existing?.tries || 0
  };
  writeOfflineQueue([...queue.filter(entry => entry.id !== id), item]);
  return item;
}

function removeOfflineMutation(kind, scope) {
  const id = offlineMutationId(kind, scope);
  writeOfflineQueue(readOfflineQueue().filter(item => item.id !== id));
}

function replaceOfflineQueueItem(item) {
  const queue = readOfflineQueue().filter(entry => entry.id !== item.id);
  writeOfflineQueue([...queue, item]);
}

function pendingOfflineMutationCount(uid) {
  return readOfflineQueue().filter(item => !uid || !item.uid || item.uid === uid).length;
}

async function syncOfflineQueueForUser(user) {
  if (!user || !user.uid || !isBrowserOnline()) return { synced: 0, pending: pendingOfflineMutationCount(user?.uid) };
  if (window.__offlineQueueSyncing) return { synced: 0, pending: pendingOfflineMutationCount(user.uid) };
  window.__offlineQueueSyncing = true;
  let synced = 0;
  try {
    const queue = readOfflineQueue();
    for (const item of queue) {
      if (item.uid && item.uid !== user.uid) continue;
      try {
        await commitOfflineMutation(item);
        writeOfflineQueue(readOfflineQueue().filter(entry => entry.id !== item.id));
        synced += 1;
      } catch(e) {
        if (shouldQueueOfflineMutation(e)) {
          replaceOfflineQueueItem({ ...item, tries: (item.tries || 0) + 1, lastError: String(e.message || e), lastTriedAt: new Date().toISOString() });
          break;
        }
        console.warn("Offline mutation sync failed:", item.kind, e);
        replaceOfflineQueueItem({ ...item, tries: (item.tries || 0) + 1, lastError: String(e.message || e), lastTriedAt: new Date().toISOString() });
      }
    }
    return { synced, pending: pendingOfflineMutationCount(user.uid) };
  } finally {
    window.__offlineQueueSyncing = false;
  }
}

async function commitOfflineMutation(item) {
  const p = item.payload || {};
  if (item.kind === "classes") return withFirestoreTimeout(commitClassesSnapshot(p.uid, p.classes || []), "Sync classes");
  if (item.kind === "documents") return withFirestoreTimeout(commitDocumentsSnapshot(p.uid, p.documents || []), "Sync documents");
  if (item.kind === "paid") return withFirestoreTimeout(commitPaidSnapshot(p.uid, p.classId, p.year, p.month, p.map || {}), "Sync paid");
  if (item.kind === "profile") return withFirestoreTimeout(commitProfileSnapshot(p.uid, p.profile || DEFAULT_PROFILE), "Sync profile");
  if (item.kind === "timetable") return withFirestoreTimeout(commitTimetableSnapshot(p.uid, p.entries || []), "Sync timetable");
  if (item.kind === "attendanceState") return withFirestoreTimeout(commitAttendanceStateSnapshot(p.state), "Sync attendance state");
  if (item.kind === "attendanceLog") return withFirestoreTimeout(commitAttendanceLogSnapshot(p.logId, p.log), "Sync attendance log");
  if (item.kind === "trashSet") return withFirestoreTimeout(trashCol().doc(p.item.id).set(p.item), "Sync trash item");
  if (item.kind === "trashDelete") return withFirestoreTimeout(trashCol().doc(p.id).delete(), "Sync trash delete");
  if (item.kind === "registrationSet") return withFirestoreTimeout(registrationsCol().doc(p.id).set(p.data || {}, { merge: true }), "Sync registration");
  if (item.kind === "registrationDelete") return withFirestoreTimeout(registrationsCol().doc(p.id).delete(), "Sync registration delete");
  throw new Error(`Unknown offline mutation: ${item.kind}`);
}

function loadAttendanceStatesLocal() {
  return readJsonStorage(LS_ATTENDANCE_STATES, []);
}

function saveAttendanceStatesLocal(states) {
  writeJsonStorage(LS_ATTENDANCE_STATES, states || []);
}

function upsertAttendanceStateLocal(state) {
  const sessionKey = state.sessionKey || attendanceStateId(state.classId, state.sessionId);
  const nextState = { ...(state || {}), sessionKey, updatedAt: state.updatedAt || new Date().toISOString() };
  saveAttendanceStatesLocal([nextState, ...loadAttendanceStatesLocal().filter(item => (item.sessionKey || item.id) !== sessionKey)]);
}

function timetableStorageKey(uid) {
  return `${LS_TIMETABLE_PREFIX}${uid || "default"}_${getCenterId()}`;
}

function loadTimetableLocal(uid) {
  return readJsonStorage(timetableStorageKey(uid), []);
}

function saveTimetableLocal(uid, entries) {
  writeJsonStorage(timetableStorageKey(uid), entries || []);
}

function loadTrashLocal() {
  return readJsonStorage(LS_TRASH, []);
}

function saveTrashLocal(items) {
  writeJsonStorage(LS_TRASH, sortTrashItemsDesc(items || []));
}

function upsertTrashLocal(item) {
  if (!item || !item.id) return;
  saveTrashLocal([item, ...loadTrashLocal().filter(existing => existing.id !== item.id)]);
}

function deleteTrashLocal(id) {
  saveTrashLocal(loadTrashLocal().filter(item => item.id !== id));
}

function loadRegistrationsLocal() {
  return readJsonStorage(LS_REGISTRATIONS, []);
}

function saveRegistrationsLocal(items) {
  writeJsonStorage(LS_REGISTRATIONS, sortRegistrationsDesc(items || []));
}

function attendanceLogCacheKey(sessionKey) {
  return `${LS_ATTENDANCE_LOGS_PREFIX}${sessionKey || "all"}`;
}

function loadAttendanceLogsLocal(sessionKey) {
  return readJsonStorage(attendanceLogCacheKey(sessionKey), []);
}

function saveAttendanceLogsLocal(sessionKey, logs) {
  writeJsonStorage(attendanceLogCacheKey(sessionKey), sortAttendanceLogsDesc(logs || []).slice(0, 200));
}

function upsertAttendanceLogLocal(log) {
  const sessionKey = log?.sessionKey;
  if (!sessionKey) return;
  const logId = log.id || `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nextLog = { ...log, id: logId, at: log.at || new Date().toISOString() };
  saveAttendanceLogsLocal(sessionKey, [nextLog, ...loadAttendanceLogsLocal(sessionKey).filter(item => item.id !== logId)]);
}

function activeSessionRef(uid) {
  return window.db.collection("activeSessions").doc(uid);
}

function readStoredLoginSession() {
  try { return JSON.parse(localStorage.getItem(LS_LOGIN_SESSION)) || null; } catch { return null; }
}

function canUseStoredLoginSession(user) {
  const stored = readStoredLoginSession();
  return !!(user && stored && stored.uid === user.uid && stored.deviceId === getLoginDeviceId());
}

function storeLoginSession(session) {
  try { localStorage.setItem(LS_LOGIN_SESSION, JSON.stringify(session)); } catch {}
}

function clearStoredLoginSession() {
  try { localStorage.removeItem(LS_LOGIN_SESSION); } catch {}
}

function isActiveSessionStale(session) {
  const lastSeen = Date.parse(session?.lastSeenAt || session?.startedAt || "");
  return !Number.isFinite(lastSeen) || (Date.now() - lastSeen > ACTIVE_SESSION_STALE_MS);
}

async function claimExclusiveLoginSession(user, options = {}) {
  if (!user || !user.uid) throw new Error("MISSING_USER");
  const deviceId = getLoginDeviceId();
  const ref = activeSessionRef(user.uid);
  const current = await withFirestoreTimeout(ref.get(), "Check active session", 5000);
  if (!options.force && current.exists) {
    const active = current.data() || {};
    if (active.deviceId && active.deviceId !== deviceId && !isActiveSessionStale(active)) {
      const error = new Error("SESSION_ACTIVE_ON_OTHER_DEVICE");
      error.code = "SESSION_ACTIVE_ON_OTHER_DEVICE";
      throw error;
    }
  }

  const now = new Date().toISOString();
  const session = {
    uid: user.uid,
    email: user.email || "",
    deviceId,
    sessionId: makeClientId(),
    userAgent: (navigator.userAgent || "").slice(0, 180),
    startedAt: now,
    lastSeenAt: now
  };
  await withFirestoreTimeout(ref.set(session), "Save active session", 5000);
  storeLoginSession(session);
  return session;
}

function subscribeExclusiveLoginSession(user, onKicked, onError) {
  if (!user || !user.uid) return () => {};
  const deviceId = getLoginDeviceId();
  return activeSessionRef(user.uid).onSnapshot(doc => {
    if (!doc.exists) return;
    const active = doc.data() || {};
    if (active.deviceId && active.deviceId !== deviceId) onKicked(active);
  }, error => {
    if (onError) onError(error);
  });
}

async function touchExclusiveLoginSession(user) {
  if (!user || !user.uid) return;
  const stored = readStoredLoginSession();
  const deviceId = getLoginDeviceId();
  if (!stored || stored.uid !== user.uid || stored.deviceId !== deviceId) return;
  const doc = await withFirestoreTimeout(activeSessionRef(user.uid).get(), "Touch active session", 5000);
  if (!doc.exists) return;
  const active = doc.data() || {};
  if (active.deviceId !== deviceId) return;
  await withFirestoreTimeout(activeSessionRef(user.uid).update({ lastSeenAt: new Date().toISOString() }), "Touch active session", 5000);
}

async function releaseExclusiveLoginSession(user) {
  const stored = readStoredLoginSession();
  const uid = (user && user.uid) || (stored && stored.uid);
  if (!uid) return;
  const deviceId = getLoginDeviceId();
  try {
    const ref = activeSessionRef(uid);
    const doc = await withFirestoreTimeout(ref.get(), "Release active session", 5000);
    if (doc.exists && (doc.data() || {}).deviceId === deviceId) await withFirestoreTimeout(ref.delete(), "Release active session", 5000);
  } finally {
    clearStoredLoginSession();
  }
}

function loadProfile() { try { return { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(LS_PROFILE)) }; } catch { return DEFAULT_PROFILE; } }
function saveProfile(p) { try { localStorage.setItem(LS_PROFILE, JSON.stringify(p)); } catch {} }
function hasProfileData(profile) {
  return Object.keys(DEFAULT_PROFILE).some(key => !!(profile && profile[key]));
}

function loadDocuments() {
  try { return JSON.parse(localStorage.getItem(LS_DOCUMENTS)) || []; } catch { return []; }
}

function saveDocuments(docs) {
  try { localStorage.setItem(LS_DOCUMENTS, JSON.stringify(docs || [])); } catch {}
}

async function loadDocumentsFromDB(uid) {
  try {
    const snap = await withFirestoreTimeout(userCol(uid, "documents").orderBy("order").get(), "Load documents");
    if (snap.empty) {
      if ((snap.metadata && snap.metadata.fromCache) || !isBrowserOnline()) return loadDocuments();
      const localDocs = loadDocuments();
      if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email) && localDocs.length > 0) {
        await saveDocumentsToDB(uid, localDocs);
        return localDocs;
      }
      return [];
    }
    const docs = snap.docs.map(d => d.data());
    saveDocuments(docs);
    return docs;
  } catch(e) {
    console.warn("Documents read failed:", e);
    return loadDocuments();
  }
}

async function saveDocumentsToDB(uid, docs) {
  const list = docs || [];
  saveDocuments(list);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("documents", `${uid}:${getCenterId()}`, { uid, documents: list });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitDocumentsSnapshot(uid, list), "Save documents");
    removeOfflineMutation("documents", `${uid}:${getCenterId()}`);
    return { offline: false };
  } catch(e) {
    console.warn("Documents save failed:", e);
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("documents", `${uid}:${getCenterId()}`, { uid, documents: list });
      return { offline: true };
    }
    throw e;
  }

  try {
    const col = userCol(uid, "documents");
    const existing = await col.get();
    const newIds = new Set((docs || []).map(d => d.id));
    const batch = window.db.batch();
    existing.docs.forEach(d => {
      if (!newIds.has(d.id)) batch.delete(col.doc(d.id));
    });
    (docs || []).forEach((doc, idx) => {
      batch.set(col.doc(doc.id), { ...doc, order: idx });
    });
    await batch.commit();
    saveDocuments(docs);
  } catch(e) {
    console.warn("Documents save failed:", e);
    throw e;
  }
}

function registrationsCol() {
  return centerCol("registrations");
}

function cleanRegistrationDoc(id, data) {
  const doc = data || {};
  return {
    id,
    status: doc.status || "pending",
    ...doc
  };
}

function sortRegistrationsDesc(list) {
  return [...(list || [])].sort((a, b) => {
    const av = String(a.createdAt || a.submittedAt || a.id || "");
    const bv = String(b.createdAt || b.submittedAt || b.id || "");
    return bv.localeCompare(av);
  });
}

function subscribeRegistrations(onData, onError) {
  return registrationsCol().onSnapshot(
    snap => {
      const list = snap.docs.map(d => cleanRegistrationDoc(d.id, d.data()));
      saveRegistrationsLocal(list);
      onData(sortRegistrationsDesc(list));
    },
    err => {
      console.warn("Registrations listen failed:", err);
      onData(loadRegistrationsLocal());
      if (onError) onError(err);
    }
  );
}

async function updateRegistrationStatus(id, patch) {
  if (!id) throw new Error("Missing registration id");
  const data = {
    ...(patch || {}),
    updatedAt: new Date().toISOString()
  };
  saveRegistrationsLocal(loadRegistrationsLocal().map(item => item.id === id ? { ...item, ...data } : item));
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("registrationSet", `${getCenterId()}:${id}`, { id, data });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(registrationsCol().doc(id).set(data, { merge: true }), "Save registration");
    removeOfflineMutation("registrationSet", `${getCenterId()}:${id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("registrationSet", `${getCenterId()}:${id}`, { id, data });
      return { offline: true };
    }
    throw e;
  }
}

async function deleteRegistrationFromDB(id) {
  if (!id) throw new Error("Missing registration id");
  saveRegistrationsLocal(loadRegistrationsLocal().filter(item => item.id !== id));
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("registrationDelete", `${getCenterId()}:${id}`, { id });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(registrationsCol().doc(id).delete(), "Delete registration");
    removeOfflineMutation("registrationDelete", `${getCenterId()}:${id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("registrationDelete", `${getCenterId()}:${id}`, { id });
      return { offline: true };
    }
    throw e;
  }
}

function trashCol() {
  return centerCol("trash");
}

function sortTrashItemsDesc(list) {
  return [...(list || [])].sort((a, b) => String(b.deletedAt || "").localeCompare(String(a.deletedAt || "")));
}

async function addTrashItem(item) {
  if (!item || !item.id) throw new Error("Missing trash item");
  upsertTrashLocal(item);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("trashSet", `${getCenterId()}:${item.id}`, { uid: item.deletedByUid || "", item });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(trashCol().doc(item.id).set(item), "Save trash item");
    removeOfflineMutation("trashSet", `${getCenterId()}:${item.id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("trashSet", `${getCenterId()}:${item.id}`, { uid: item.deletedByUid || "", item });
      return { offline: true };
    }
    throw e;
  }
}

async function moveRegistrationToTrash(registration, user) {
  if (!registration || !registration.id) throw new Error("Missing registration id");
  const trashItem = makeTrashItem(
    "registration",
    `Đơn đăng ký: ${registration.studentName || "học sinh"}`,
    registration,
    user,
    { sourceId: registration.id }
  );
  upsertTrashLocal(trashItem);
  saveRegistrationsLocal(loadRegistrationsLocal().filter(item => item.id !== registration.id));
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("trashSet", `${getCenterId()}:${trashItem.id}`, { uid: user?.uid || "", item: trashItem });
    enqueueOfflineMutation("registrationDelete", `${getCenterId()}:${registration.id}`, { id: registration.id });
    return trashItem;
  }
  const batch = window.db.batch();
  batch.set(trashCol().doc(trashItem.id), trashItem);
  batch.delete(registrationsCol().doc(registration.id));
  try {
    await withFirestoreTimeout(batch.commit(), "Move registration to trash");
    removeOfflineMutation("trashSet", `${getCenterId()}:${trashItem.id}`);
    removeOfflineMutation("registrationDelete", `${getCenterId()}:${registration.id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("trashSet", `${getCenterId()}:${trashItem.id}`, { uid: user?.uid || "", item: trashItem });
      enqueueOfflineMutation("registrationDelete", `${getCenterId()}:${registration.id}`, { id: registration.id });
      return trashItem;
    }
    throw e;
  }
  return trashItem;
}

function subscribeTrashItems(onData, onError) {
  return trashCol().orderBy("deletedAt", "desc").onSnapshot(
    snap => {
      const items = sortTrashItemsDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      saveTrashLocal(items);
      onData(items);
    },
    err => {
      console.warn("Trash listen failed:", err);
      onData(loadTrashLocal());
      if (onError) onError(err);
    }
  );
}

async function deleteTrashItem(id) {
  if (!id) throw new Error("Missing trash id");
  deleteTrashLocal(id);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("trashDelete", `${getCenterId()}:${id}`, { id });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(trashCol().doc(id).delete(), "Delete trash item");
    removeOfflineMutation("trashDelete", `${getCenterId()}:${id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("trashDelete", `${getCenterId()}:${id}`, { id });
      return { offline: true };
    }
    throw e;
  }
}

async function restoreRegistrationFromTrash(registration) {
  if (!registration || !registration.id) throw new Error("Missing registration data");
  const data = {
    ...registration,
    restoredAt: new Date().toISOString()
  };
  saveRegistrationsLocal([data, ...loadRegistrationsLocal().filter(item => item.id !== registration.id)]);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("registrationSet", `${getCenterId()}:${registration.id}`, { id: registration.id, data });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(registrationsCol().doc(registration.id).set(data, { merge: true }), "Restore registration");
    removeOfflineMutation("registrationSet", `${getCenterId()}:${registration.id}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("registrationSet", `${getCenterId()}:${registration.id}`, { id: registration.id, data });
      return { offline: true };
    }
    throw e;
  }
}

function attendanceLogsCol() {
  return centerCol("attendanceLogs");
}

function sortAttendanceLogsDesc(list) {
  return [...(list || [])].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}

async function addAttendanceLog(log) {
  const logId = (log && log.id) || `log_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const nextLog = {
    id: logId,
    ...(log || {}),
    at: (log && log.at) || new Date().toISOString()
  };
  upsertAttendanceLogLocal(nextLog);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("attendanceLog", `${getCenterId()}:${logId}`, { uid: log?.actorUid || "", logId, log: nextLog });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitAttendanceLogSnapshot(logId, nextLog), "Save attendance log");
    removeOfflineMutation("attendanceLog", `${getCenterId()}:${logId}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("attendanceLog", `${getCenterId()}:${logId}`, { uid: log?.actorUid || "", logId, log: nextLog });
      return { offline: true };
    }
    throw e;
  }
}

function subscribeAttendanceLogs(classId, sessionId, onData, onError) {
  if (!classId || !sessionId) return () => {};
  const sessionKey = `${classId}_${sessionId}`;
  return attendanceLogsCol()
    .where("sessionKey", "==", sessionKey)
    .limit(200)
    .onSnapshot(
      snap => {
        const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        saveAttendanceLogsLocal(sessionKey, logs);
        onData(sortAttendanceLogsDesc(logs));
      },
      err => {
        console.warn("Attendance logs listen failed:", err);
        onData(loadAttendanceLogsLocal(sessionKey));
        if (onError) onError(err);
      }
    );
}

function attendanceStatesCol() {
  return centerCol("attendanceStates");
}

function attendanceStateId(classId, sessionId) {
  return `${classId || ""}_${sessionId || ""}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}

async function loadAttendanceStatesFromDB() {
  try {
    const snap = await withFirestoreTimeout(attendanceStatesCol().get(), "Load attendance states");
    if (snap.empty && ((snap.metadata && snap.metadata.fromCache) || !isBrowserOnline())) return loadAttendanceStatesLocal();
    const states = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    saveAttendanceStatesLocal(states);
    return states;
  } catch(e) {
    console.warn("Attendance states read failed:", e);
    return loadAttendanceStatesLocal();
  }
}

function applyAttendanceStatesToClasses(classes = [], states = []) {
  const byKey = {};
  (states || []).forEach(state => {
    const key = state.sessionKey || attendanceStateId(state.classId, state.sessionId);
    byKey[key] = state;
  });

  return (classes || []).map(cls => ({
    ...cls,
    sessions: (cls.sessions || []).map(session => {
      const state = byKey[attendanceStateId(cls.id, session.id)];
      if (!state) return session;
      return {
        ...session,
        attendance: Array.isArray(state.attendance) ? state.attendance : [],
        attendanceKem: Array.isArray(state.attendanceKem) ? state.attendanceKem : [],
        attendanceLastUpdatedAt: state.attendanceLastUpdatedAt || state.updatedAt || session.attendanceLastUpdatedAt,
        attendanceLastUpdatedBy: state.attendanceLastUpdatedBy || session.attendanceLastUpdatedBy,
        attendanceLastUpdatedByEmail: state.attendanceLastUpdatedByEmail || session.attendanceLastUpdatedByEmail,
        attendanceLastUpdatedStudentId: state.attendanceLastUpdatedStudentId || session.attendanceLastUpdatedStudentId,
        attendanceLastUpdatedStudentName: state.attendanceLastUpdatedStudentName || session.attendanceLastUpdatedStudentName,
        attendanceLastChangeFrom: state.attendanceLastChangeFrom || session.attendanceLastChangeFrom,
        attendanceLastChangeTo: state.attendanceLastChangeTo || session.attendanceLastChangeTo,
        attendanceAudit: Array.isArray(state.attendanceAudit) ? state.attendanceAudit : (session.attendanceAudit || [])
      };
    })
  }));
}

async function saveAttendanceStateToDB(state) {
  if (!state || !state.classId || !state.sessionId) throw new Error("Missing attendance state id");
  const sessionKey = attendanceStateId(state.classId, state.sessionId);
  const nextState = {
    ...(state || {}),
    sessionKey,
    updatedAt: new Date().toISOString()
  };
  upsertAttendanceStateLocal(nextState);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("attendanceState", `${getCenterId()}:${sessionKey}`, { uid: state.actorUid || "", state: nextState });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitAttendanceStateSnapshot(nextState), "Save attendance state");
    removeOfflineMutation("attendanceState", `${getCenterId()}:${sessionKey}`);
  } catch(e) {
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("attendanceState", `${getCenterId()}:${sessionKey}`, { uid: state.actorUid || "", state: nextState });
      return { offline: true };
    }
    throw e;
  }
}

// ─────────────────────────────────────────────────────────────────

// ─── ALLOWED EMAILS (whitelist) ───
const SUPER_ADMIN = ((window.APP_CONFIG && window.APP_CONFIG.superAdminEmail) || "edumanagement68@gmail.com").toLowerCase();

function isOwnerEmail(email) {
  return !!email && email.toLowerCase() === SUPER_ADMIN;
}

function isOwnerUser(user) {
  return !!(user && isOwnerEmail(user.email));
}

async function loadAllowedEmails() {
  try {
    const snap = await window.db.collection("allowedEmails").get();
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const batch = window.db.batch();
    let hasMigration = false;
    list.forEach(acc => {
      if (acc.pwd || acc.idToken) {
        hasMigration = true;
        if (acc.pwd && acc.email) {
          batch.set(window.db.collection("accountSecrets").doc(emailDocId(acc.email)), {
            email: acc.email.toLowerCase(),
            uid: acc.uid || "",
            password: acc.pwd,
            updatedBy: acc.addedBy || "",
            updatedAt: new Date().toISOString()
          }, { merge: true });
        }
        batch.update(window.db.collection("allowedEmails").doc(acc.id), {
          pwd: firebase.firestore.FieldValue.delete(),
          idToken: firebase.firestore.FieldValue.delete()
        });
        delete acc.pwd;
        delete acc.idToken;
      }
      if (acc.uid && acc.email) {
        hasMigration = true;
        batch.set(window.db.collection("allowedUids").doc(acc.uid), {
          email: acc.email,
          addedBy: acc.addedBy || "",
          addedAt: acc.addedAt || new Date().toISOString()
        }, { merge: true });
      }
    });
    if (hasMigration) {
      try { await batch.commit(); }
      catch(e) { console.warn("Allowed email cleanup failed:", e); }
    }
    return list;
  } catch(e) { return []; }
}

async function addAllowedEmail(email, addedBy) {
  try {
    const id = emailDocId(email);
    await window.db.collection("allowedEmails").doc(id).set({
      email: email.toLowerCase(),
      addedBy,
      addedAt: new Date().toISOString()
    });
    return true;
  } catch(e) { return false; }
}

async function removeAllowedEmail(email, uid) {
  try {
    const batch = window.db.batch();
    batch.delete(window.db.collection("allowedEmails").doc(emailDocId(email)));
    batch.delete(window.db.collection("accountSecrets").doc(emailDocId(email)));
    if (uid) batch.delete(window.db.collection("allowedUids").doc(uid));
    await batch.commit();
    return true;
  } catch(e) { return false; }
}

async function isEmailAllowed(email) {
  if (!email) return false;
  const lower = email.toLowerCase();
  if (isOwnerEmail(lower)) {
    cacheAllowedEmail(lower);
    return true;
  }
  try {
    const id = emailDocId(lower);
    const doc = await withFirestoreTimeout(window.db.collection("allowedEmails").doc(id).get(), "Check allowed email", 5000);
    if (doc.exists) cacheAllowedEmail(lower);
    return doc.exists;
  } catch(e) {
    return isCachedEmailAllowed(lower);
  }
}

// ─── CREATE / DELETE USER (Admin) ───
async function adminCreateUser(email, password) {
  const apiKey = getFirebaseApiKey();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data; // contains localId (uid) and idToken
}

async function adminSignInUser(email, password) {
  const apiKey = getFirebaseApiKey();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data; // contains localId (uid) and idToken
}

async function adminDeleteUser(uid, adminIdToken) {
  // Dùng idToken của admin để xóa user bằng uid
  const apiKey = getFirebaseApiKey();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${apiKey}`;
  // Firebase REST API chỉ cho user tự xóa mình — cần dùng cách khác:
  // Lưu idToken của user mới tạo ngay lúc tạo, dùng nó để xóa
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: adminIdToken })
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return true;
}

async function adminUpdateUserPassword(idToken, password) {
  const apiKey = getFirebaseApiKey();
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, password, returnSecureToken: false })
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data;
}

async function loadAccountSecret(email) {
  const doc = await window.db.collection("accountSecrets").doc(emailDocId(email)).get();
  return doc.exists ? (doc.data() || {}) : null;
}

async function saveAccountSecret(email, uid, password, updatedBy) {
  await window.db.collection("accountSecrets").doc(emailDocId(email)).set({
    email: email.toLowerCase(),
    uid: uid || "",
    password,
    updatedBy: updatedBy || "",
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

function mapPasswordChangeError(message, usedManualPassword) {
  const msg = String(message || "");
  if (/INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND/i.test(msg)) {
    return usedManualPassword
      ? "Mật khẩu hiện tại không đúng. Hãy kiểm tra lại mật khẩu giáo viên đang dùng."
      : "Mật khẩu quản lý đang lưu không còn đúng. Hãy nhập mật khẩu hiện tại của giáo viên một lần để cập nhật.";
  }
  return msg;
}

async function adminSetUserPassword(email, uid, password, currentPassword) {
  const lower = (email || "").trim().toLowerCase();
  if (!lower) throw new Error("Thiếu email tài khoản");
  if (!password || password.length < 6) throw new Error("Mật khẩu phải có ít nhất 6 ký tự");

  const manualPassword = (currentPassword || "").trim();
  const secret = manualPassword ? null : await loadAccountSecret(lower);
  const oldPassword = manualPassword || (secret && secret.password);
  if (!oldPassword) {
    throw new Error("Tài khoản cũ chưa có mật khẩu quản lý. Nhập mật khẩu hiện tại của giáo viên một lần để đổi sang mật khẩu mới.");
  }

  let session;
  try {
    session = await adminSignInUser(lower, oldPassword);
  } catch(e) {
    throw new Error(mapPasswordChangeError(e.message, !!manualPassword));
  }
  if (uid && session.localId && uid !== session.localId) {
    throw new Error("UID tài khoản không khớp với email đăng nhập.");
  }

  await adminUpdateUserPassword(session.idToken, password);
  await saveAccountSecret(lower, session.localId || uid || "", password, window.auth.currentUser && window.auth.currentUser.email);

  const batch = window.db.batch();
  batch.set(window.db.collection("allowedEmails").doc(emailDocId(lower)), {
    email: lower,
    uid: session.localId || uid || "",
    passwordUpdatedAt: new Date().toISOString(),
    passwordUpdatedBy: window.auth.currentUser && window.auth.currentUser.email || ""
  }, { merge: true });
  if (session.localId || uid) {
    batch.set(window.db.collection("allowedUids").doc(session.localId || uid), {
      email: lower,
      passwordUpdatedAt: new Date().toISOString(),
      passwordUpdatedBy: window.auth.currentUser && window.auth.currentUser.email || ""
    }, { merge: true });
  }
  await batch.commit();
  return { ok: true, uid: session.localId || uid || "", email: lower };
}

// Luu whitelist dang nhap va mat khau quan ly cho admin.
async function addUserAccount(email, addedBy, uid, managedPassword) {
  const id = emailDocId(email);
  const now = new Date().toISOString();
  const batch = window.db.batch();
  batch.set(window.db.collection("allowedEmails").doc(id), {
    email: email.toLowerCase(),
    uid: uid || "",
    addedBy,
    addedAt: now
  });
  if (uid) {
    batch.set(window.db.collection("allowedUids").doc(uid), {
      email: email.toLowerCase(),
      addedBy,
      addedAt: now
    });
  }
  if (managedPassword) {
    batch.set(window.db.collection("accountSecrets").doc(id), {
      email: email.toLowerCase(),
      uid: uid || "",
      password: managedPassword,
      updatedBy: addedBy || "",
      updatedAt: now
    }, { merge: true });
  }
  await batch.commit();
}

// ─── TIMETABLE ───
async function loadTimetableFromDB(uid) {
  try {
    const doc = await withFirestoreTimeout(userCol(uid, "settings").doc("timetable").get(), "Load timetable");
    if (doc.exists) {
      const entries = doc.data().entries || [];
      saveTimetableLocal(uid, entries);
      return entries;
    }
    if ((doc.metadata && doc.metadata.fromCache) || !isBrowserOnline()) return loadTimetableLocal(uid);
    if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email)) {
      const legacyDoc = await legacyUserCol(uid, "settings").doc("timetable").get();
      if (legacyDoc.exists) {
        const entries = legacyDoc.data().entries || [];
        await saveTimetableToDB(uid, entries);
        return entries;
      }
    }
    return [];
  } catch(e) { return loadTimetableLocal(uid); }
}

async function saveTimetableToDB(uid, entries) {
  const list = entries || [];
  saveTimetableLocal(uid, list);
  if (!isBrowserOnline()) {
    enqueueOfflineMutation("timetable", `${uid}:${getCenterId()}`, { uid, entries: list });
    return { offline: true };
  }
  try {
    await withFirestoreTimeout(commitTimetableSnapshot(uid, list), "Save timetable");
    removeOfflineMutation("timetable", `${uid}:${getCenterId()}`);
    return { offline: false };
  } catch(e) {
    console.warn("Timetable save failed:", e);
    if (shouldQueueOfflineMutation(e)) {
      enqueueOfflineMutation("timetable", `${uid}:${getCenterId()}`, { uid, entries: list });
      return { offline: true };
    }
    throw e;
  }

  try {
    await userCol(uid, "settings").doc("timetable").set({ entries });
  } catch(e) {
    console.warn("Timetable save failed:", e);
    throw e;
  }
}
