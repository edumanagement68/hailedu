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

async function loadClassesFromDB(uid) {
  try {
    const snap = await userCol(uid, "classes").orderBy("order").get();
    if (snap.empty) {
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
    return [];
  }
}

async function saveClassesToDB(uid, classes) {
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
    const doc = await userCol(uid, "paid").doc(docId).get();
    if (doc.exists) return doc.data() || {};
    const localPaid = loadPaid(classId, year, month);
    if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email) && Object.keys(localPaid).length > 0) {
      await savePaidToDB(uid, classId, year, month, localPaid);
      return localPaid;
    }
    return {};
  } catch(e) {
    console.warn("Paid read failed:", e);
    return {};
  }
}

async function savePaidToDB(uid, classId, year, month, map) {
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
    const doc = await userCol(uid, "settings").doc("profile").get();
    if (doc.exists) return { ...DEFAULT_PROFILE, ...doc.data() };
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
    return DEFAULT_PROFILE;
  }
}

async function saveProfileToDB(uid, profile) {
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
const DEFAULT_PROFILE = { teacherName: "", phone: "", bank: "", account: "", owner: "", qrDataUrl: "", logoDataUrl: "", passcode: "" };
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
    const snap = await userCol(uid, "documents").orderBy("order").get();
    if (snap.empty) {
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
    return [];
  }
}

async function saveDocumentsToDB(uid, docs) {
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
      onData(sortRegistrationsDesc(list));
    },
    err => {
      console.warn("Registrations listen failed:", err);
      if (onError) onError(err);
    }
  );
}

async function updateRegistrationStatus(id, patch) {
  if (!id) throw new Error("Missing registration id");
  await registrationsCol().doc(id).set({
    ...(patch || {}),
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

async function deleteRegistrationFromDB(id) {
  if (!id) throw new Error("Missing registration id");
  await registrationsCol().doc(id).delete();
}

function trashCol() {
  return centerCol("trash");
}

function sortTrashItemsDesc(list) {
  return [...(list || [])].sort((a, b) => String(b.deletedAt || "").localeCompare(String(a.deletedAt || "")));
}

async function addTrashItem(item) {
  if (!item || !item.id) throw new Error("Missing trash item");
  await trashCol().doc(item.id).set(item);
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
  const batch = window.db.batch();
  batch.set(trashCol().doc(trashItem.id), trashItem);
  batch.delete(registrationsCol().doc(registration.id));
  await batch.commit();
  return trashItem;
}

function subscribeTrashItems(onData, onError) {
  return trashCol().orderBy("deletedAt", "desc").onSnapshot(
    snap => onData(sortTrashItemsDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
    err => {
      console.warn("Trash listen failed:", err);
      if (onError) onError(err);
    }
  );
}

async function deleteTrashItem(id) {
  if (!id) throw new Error("Missing trash id");
  await trashCol().doc(id).delete();
}

async function restoreRegistrationFromTrash(registration) {
  if (!registration || !registration.id) throw new Error("Missing registration data");
  await registrationsCol().doc(registration.id).set({
    ...registration,
    restoredAt: new Date().toISOString()
  }, { merge: true });
}

function attendanceLogsCol() {
  return centerCol("attendanceLogs");
}

function sortAttendanceLogsDesc(list) {
  return [...(list || [])].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}

async function addAttendanceLog(log) {
  await attendanceLogsCol().add({
    ...(log || {}),
    at: (log && log.at) || new Date().toISOString()
  });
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
        onData(sortAttendanceLogsDesc(logs));
      },
      err => {
        console.warn("Attendance logs listen failed:", err);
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
    const snap = await attendanceStatesCol().get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch(e) {
    console.warn("Attendance states read failed:", e);
    return [];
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
  await attendanceStatesCol().doc(sessionKey).set({
    ...(state || {}),
    sessionKey,
    updatedAt: new Date().toISOString()
  }, { merge: true });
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
  if (isOwnerEmail(lower)) return true;
  try {
    const id = emailDocId(lower);
    const doc = await window.db.collection("allowedEmails").doc(id).get();
    return doc.exists;
  } catch(e) { return false; }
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
    const doc = await userCol(uid, "settings").doc("timetable").get();
    if (doc.exists) return doc.data().entries || [];
    if (uid && isOwnerEmail(window.auth.currentUser && window.auth.currentUser.email)) {
      const legacyDoc = await legacyUserCol(uid, "settings").doc("timetable").get();
      if (legacyDoc.exists) {
        const entries = legacyDoc.data().entries || [];
        await saveTimetableToDB(uid, entries);
        return entries;
      }
    }
    return [];
  } catch(e) { return []; }
}

async function saveTimetableToDB(uid, entries) {
  try {
    await userCol(uid, "settings").doc("timetable").set({ entries });
  } catch(e) {
    console.warn("Timetable save failed:", e);
    throw e;
  }
}
