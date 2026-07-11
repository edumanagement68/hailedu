// =================================================================
// BUNDLE.JS — Toàn bộ ứng dụng gộp lại theo thứ tự đúng
// =================================================================

const { useState, useCallback, useEffect, useMemo, useRef } = React;

// ─────────────────────────────────────────────────────────────────
// UTILS — Hàm hỗ trợ & localStorage
// ─────────────────────────────────────────────────────────────────

function fmt(n) {
  if (!n && n !== 0) return "0";
  return Number(n).toLocaleString("vi-VN");
}

function fmtDate(d) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

function normalizeDateValue(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const date = new Date(excelEpoch.getTime() + value * 86400000);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }
  const raw = String(value).trim();
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const vi = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (vi) {
    const year = vi[3].length === 2 ? `20${vi[3]}` : vi[3];
    return `${year}-${vi[2].padStart(2, "0")}-${vi[1].padStart(2, "0")}`;
  }
  return raw;
}

function displayDate(value) {
  if (!value) return "";
  const normalized = normalizeDateValue(value);
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : normalized;
}

function getBirthYearFromDate(value) {
  const normalized = normalizeDateValue(value);
  const m = normalized.match(/^(\d{4})-/);
  return m ? m[1] : "";
}

function getBirthMonthFromDate(value) {
  const normalized = normalizeDateValue(value);
  const m = normalized.match(/^\d{4}-(\d{2})-/);
  return m ? String(parseInt(m[1], 10)) : "";
}

function calcAgeFromBirthDate(value, refDate = new Date()) {
  const normalized = normalizeDateValue(value);
  const m = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  let age = refDate.getFullYear() - Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (refDate.getMonth() < month || (refDate.getMonth() === month && refDate.getDate() < day)) age--;
  return age >= 0 ? age : "";
}

function normalizeGender(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (raw.includes("nam") || raw === "m" || raw === "male") return "Nam";
  if (raw.includes("nu") || raw.includes("nữ") || raw === "f" || raw === "female") return "Nữ";
  return String(value).trim();
}

function normalizeStudentStatus(value) {
  const raw = String(value || "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return "";
  if (lower.includes("kết") || lower.includes("ket") || lower.includes("nghỉ") || lower.includes("nghi")) return "ended";
  if (lower.includes("chờ") || lower.includes("cho")) return "waiting";
  if (lower.includes("thử") || lower.includes("thu")) return "trial";
  if (lower.includes("chăm") || lower.includes("cham")) return "care";
  if (lower.includes("đang") || lower.includes("dang")) return "active";
  return "other";
}

function studentStatusLabel(status) {
  const labels = {
    active: "Đang học",
    ended: "Kết thúc",
    trial: "Học thử",
    waiting: "Chờ xếp lớp",
    care: "Đang chăm sóc",
    other: "Khác"
  };
  return labels[status] || "";
}

const STUDENT_CODE_PREFIX = "HLE";

function getStudentCodeYearPart(value) {
  const normalized = normalizeDateValue(value || "");
  const match = normalized.match(/^(\d{4})/);
  const year = match ? match[1] : String(new Date().getFullYear());
  return year.slice(-2);
}

function makeStudentCode(yearPart, number) {
  return `${STUDENT_CODE_PREFIX}-${String(yearPart).padStart(2, "0").slice(-2)}-${String(number).padStart(4, "0")}`;
}

function parseStudentCode(value) {
  const match = String(value || "").trim().toUpperCase().match(/^HLE-(\d{2})-(\d+)$/);
  if (!match) return null;
  const number = parseInt(match[2], 10);
  if (!Number.isFinite(number) || number <= 0) return null;
  return {
    yearPart: match[1],
    number,
    normalized: makeStudentCode(match[1], number)
  };
}

function generateNextStudentCode(classes = [], options = {}) {
  const yearPart = options.yearPart || getStudentCodeYearPart(options.startDate || options.date || "");
  let maxNumber = 0;
  (classes || []).forEach(cls => {
    (cls.students || []).forEach(student => {
      const parsed = parseStudentCode(student.studentCode);
      if (parsed && parsed.yearPart === yearPart) maxNumber = Math.max(maxNumber, parsed.number);
    });
  });
  return makeStudentCode(yearPart, maxNumber + 1);
}

function normalizeStudentCodesForClasses(classes = []) {
  const maxByYear = {};
  (classes || []).forEach(cls => {
    (cls.students || []).forEach(student => {
      const parsed = parseStudentCode(student.studentCode);
      if (!parsed) return;
      maxByYear[parsed.yearPart] = Math.max(maxByYear[parsed.yearPart] || 0, parsed.number);
    });
  });

  const seenCodes = new Set();
  let changed = false;
  const normalizedClasses = (classes || []).map(cls => {
    let classChanged = false;
    const students = (cls.students || []).map(student => {
      const parsed = parseStudentCode(student.studentCode);
      if (parsed && !seenCodes.has(parsed.normalized)) {
        seenCodes.add(parsed.normalized);
        if (parsed.normalized === student.studentCode) return student;
        classChanged = true;
        changed = true;
        return { ...student, studentCode: parsed.normalized };
      }

      const yearPart = parsed?.yearPart || getStudentCodeYearPart(student.startDate || student.createdAt || "");
      const nextNumber = (maxByYear[yearPart] || 0) + 1;
      maxByYear[yearPart] = nextNumber;
      const studentCode = makeStudentCode(yearPart, nextNumber);
      seenCodes.add(studentCode);
      classChanged = true;
      changed = true;
      return { ...student, studentCode };
    });

    return classChanged ? { ...cls, students } : cls;
  });

  return { classes: changed ? normalizedClasses : classes, changed };
}

function makeTrashItem(type, title, data, user, meta = {}) {
  const deletedAt = new Date().toISOString();
  const sourceId = meta.sourceId || data?.id || data?.student?.id || data?.session?.id || `${type}_${Date.now()}`;
  const cleanSourceId = String(sourceId).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return {
    id: `trash_${type}_${cleanSourceId}_${Date.now()}`,
    type,
    title: title || "Dữ liệu đã xóa",
    sourceId: String(sourceId),
    deletedAt,
    deletedByUid: user?.uid || "",
    deletedByEmail: user?.email || "",
    deletedByName: user?.displayName || user?.email || "",
    data: data || {},
    meta: meta || {}
  };
}

const LS_CLASS = "diemdanh_classes_v2";
const LS_PAID_PREFIX  = "hocphi_paid_v3_";
