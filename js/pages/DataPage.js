// DATA EXPORT PAGE
// -----------------------------------------------------------------

function DataPage({ classes = [], documents = [], user }) {
  const [exportClassId, setExportClassId] = useState("all");
  const [paidMaps, setPaidMaps] = useState({});
  const [paidLoading, setPaidLoading] = useState(false);

  const documentMap = useMemo(() => {
    const map = {};
    (documents || []).forEach(doc => { map[doc.id] = doc; });
    return map;
  }, [documents]);

  const selectedClasses = useMemo(() => {
    if (exportClassId === "all") return classes || [];
    return (classes || []).filter(c => c.id === exportClassId);
  }, [classes, exportClassId]);

  const tuitionScopes = useMemo(() => {
    const scopes = [];
    selectedClasses.forEach(cls => {
      const monthMap = {};
      (cls.sessions || []).forEach(session => {
        const normalized = normalizeDateValue(session.date || "");
        const match = normalized.match(/^(\d{4})-(\d{2})-/);
        if (!match) return;
        const key = `${cls.id}_${match[1]}_${parseInt(match[2], 10)}`;
        monthMap[key] = { classId: cls.id, year: match[1], month: parseInt(match[2], 10) };
      });
      scopes.push(...Object.values(monthMap));
    });
    return scopes;
  }, [selectedClasses]);

  const tuitionScopeSignature = useMemo(
    () => tuitionScopes.map(scope => `${scope.classId}_${scope.year}_${scope.month}`).join("|"),
    [tuitionScopes]
  );

  const getPaidKey = (classId, year, month) => `${classId}_${year}_${month}`;

  useEffect(() => {
    let alive = true;
    if (!tuitionScopes.length) {
      setPaidMaps({});
      setPaidLoading(false);
      return () => { alive = false; };
    }

    setPaidLoading(true);
    Promise.all(tuitionScopes.map(async scope => {
      const key = getPaidKey(scope.classId, scope.year, scope.month);
      if (user?.uid) {
        const data = await loadPaidFromDB(user.uid, String(scope.classId), String(scope.year), String(scope.month));
        return [key, data || {}];
      }
      return [key, loadPaid(scope.classId, scope.year, scope.month) || {}];
    })).then(entries => {
      if (!alive) return;
      const next = {};
      entries.forEach(([key, value]) => { next[key] = value || {}; });
      setPaidMaps(next);
    }).finally(() => {
      if (alive) setPaidLoading(false);
    });

    return () => { alive = false; };
  }, [tuitionScopeSignature, user?.uid]);

  const STUDENT_HEADERS = [
    "Mã HS",
    "Họ và tên",
    "Lớp",
    "Ngày sinh",
    "Giới tính",
    "Trạng thái",
    "PH chính",
    "SĐT chính",
    "PH phụ",
    "SĐT phụ",
    "Email PH",
    "Địa chỉ",
    "Giờ học",
    "Giáo viên",
    "Người take care",
    "Ngày bắt đầu",
    "Ngày kết thúc",
    "HP chính/buổi",
    "Có học kèm",
    "HP kèm/buổi",
    "Số buổi chính",
    "Số buổi kèm",
    "Số buổi vắng",
    "Tổng HP chính",
    "Tổng HP kèm",
    "Tổng học phí",
    "Tên tài liệu",
    "Link/thông tin tài liệu",
    "Ghi chú"
  ];

  const ATTENDANCE_HEADERS = [
    "Lớp",
    "Ngày học",
    "Mã HS",
    "Họ và tên",
    "Trạng thái điểm danh",
    "Học phí buổi",
    "Sửa cuối bởi",
    "Email người sửa",
    "Sửa cuối lúc"
  ];

  const ATTENDANCE_AUDIT_HEADERS = [
    "Lớp",
    "Ngày học",
    "Mã HS",
    "Họ và tên",
    "Từ trạng thái",
    "Sang trạng thái",
    "Người sửa",
    "Email người sửa",
    "Thời gian sửa"
  ];

  const SESSION_HEADERS = [
    "Lớp",
    "Ngày học",
    "Có mặt học chính",
    "Có mặt học kèm",
    "Vắng",
    "Tổng học sinh",
    "Sửa cuối bởi",
    "Email người sửa",
    "Sửa cuối lúc"
  ];

  const TUITION_HEADERS = [
    "Năm",
    "Tháng",
    "Mã HS",
    "Họ và tên",
    "Lớp",
    "Số buổi chính",
    "HP chính/buổi",
    "Thành tiền chính",
    "Số buổi kèm",
    "HP kèm/buổi",
    "Thành tiền kèm",
    "Tổng học phí",
    "Trạng thái thu"
  ];

  const DOCUMENT_HEADERS = [
    "Tên tài liệu",
    "Loại",
    "Link",
    "File",
    "Dung lượng",
    "Ngày tạo"
  ];

  const formatDateTime = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("vi-VN");
  };

  const formatBytes = (bytes) => {
    const size = Number(bytes || 0);
    if (!size) return "";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
    return `${(size / 1024 / 1024).toFixed(1)} MB`;
  };

  const getDocumentInfo = (doc) => {
    if (!doc) return { title: "", link: "" };
    if (doc.kind === "file") {
      const fileText = [doc.fileName || "File upload", formatBytes(doc.fileSize)].filter(Boolean).join(" - ");
      return { title: doc.title || doc.fileName || "", link: fileText };
    }
    return { title: doc.title || "", link: doc.url || "" };
  };

  const getStudentDocuments = (student) => {
    const docs = Array.isArray(student.materialIds)
      ? student.materialIds.map(id => documentMap[id]).filter(Boolean)
      : [];
    if (docs.length) return docs.map(getDocumentInfo);
    if (student.materials) return [{ title: student.materials, link: "" }];
    return [];
  };

  const getStudentDocumentNames = (student) => {
    return getStudentDocuments(student).map(item => item.title).filter(Boolean).join(", ");
  };

  const getStudentDocumentLinks = (student) => {
    return getStudentDocuments(student).map(item => item.link).filter(Boolean).join(", ");
  };

  const getAttendanceType = (session, studentId) => {
    if ((session.attendance || []).includes(studentId)) return "main";
    if ((session.attendanceKem || []).includes(studentId)) return "kem";
    return "absent";
  };

  const getAttendanceLabel = (type) => {
    if (type === "main") return "Có mặt học chính";
    if (type === "kem") return "Có mặt học kèm";
    return "Vắng";
  };

  const getAttendanceFee = (student, type) => {
    if (type === "main") return Number(student.pricePerSession || 0);
    if (type === "kem") return Number(student.kemPrice || 0);
    return 0;
  };

  const getMonthParts = (dateValue) => {
    const normalized = normalizeDateValue(dateValue || "");
    const match = normalized.match(/^(\d{4})-(\d{2})-/);
    if (!match) return null;
    return { year: match[1], month: parseInt(match[2], 10), key: `${match[1]}-${match[2]}` };
  };

  const isStudentActiveForTuition = (student, year, month) => {
    if (!student.inactive) return true;
    const inactiveYear = Number(student.inactiveYear || 0);
    const inactiveMonth = Number(student.inactiveMonth || 0);
    if (!inactiveYear || !inactiveMonth) return false;
    const viewDate = Number(year) * 12 + Number(month);
    const inactiveDate = inactiveYear * 12 + inactiveMonth;
    return viewDate <= inactiveDate;
  };

  const getStudentTuitionSummary = (cls, student, sessionList) => {
    const sessions = sessionList || cls.sessions || [];
    const mainCount = sessions.filter(ses => (ses.attendance || []).includes(student.id)).length;
    const kemCount = sessions.filter(ses => (ses.attendanceKem || []).includes(student.id)).length;
    const absentCount = sessions.filter(ses => getAttendanceType(ses, student.id) === "absent").length;
    const mainPrice = Number(student.pricePerSession || 0);
    const kemPrice = Number(student.kemPrice || 0);
    const mainFee = mainCount * mainPrice;
    const kemFee = kemCount * kemPrice;
    return {
      mainCount,
      kemCount,
      absentCount,
      mainPrice,
      kemPrice,
      mainFee,
      kemFee,
      totalFee: mainFee + kemFee
    };
  };

  const buildStudentRows = () => {
    const rows = [];
    selectedClasses.forEach(cls => {
      (cls.students || []).forEach(student => {
        const tuition = getStudentTuitionSummary(cls, student);
        rows.push([
          student.studentCode || "",
          student.name || "",
          cls.name || "",
          displayDate(student.birthDate || ""),
          student.gender || "",
          studentStatusLabel(student.status || (student.inactive ? "ended" : "active")) || "",
          student.parentName || "",
          student.parentPhone || "",
          student.parentName2 || "",
          student.parentPhone2 || "",
          student.parentEmail || "",
          student.address || "",
          student.classTime || "",
          student.teacherName || "",
          student.caregiver || "",
          displayDate(student.startDate || ""),
          displayDate(student.endDate || ""),
          tuition.mainPrice,
          student.hasKem ? "Có" : "Không",
          student.hasKem ? tuition.kemPrice : 0,
          tuition.mainCount,
          tuition.kemCount,
          tuition.absentCount,
          tuition.mainFee,
          tuition.kemFee,
          tuition.totalFee,
          getStudentDocumentNames(student),
          getStudentDocumentLinks(student),
          student.note || ""
        ]);
      });
    });
    return rows;
  };

  const buildAttendanceAuditRows = () => {
    const rows = [];
    selectedClasses.forEach(cls => {
      const studentMap = {};
      (cls.students || []).forEach(student => { studentMap[student.id] = student; });
      (cls.sessions || [])
        .slice()
        .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))
        .forEach(session => {
          (session.attendanceAudit || []).forEach(item => {
            const student = studentMap[item.studentId] || {};
            rows.push([
              cls.name || "",
              displayDate(session.date || ""),
              student.studentCode || "",
              item.studentName || student.name || "",
              getAttendanceLabel(item.from),
              getAttendanceLabel(item.to),
              item.actorName || "",
              item.actorEmail || "",
              formatDateTime(item.at || "")
            ]);
          });
        });
    });
    return rows;
  };

  const buildAttendanceRows = () => {
    const rows = [];
    selectedClasses.forEach(cls => {
      const students = cls.students || [];
      (cls.sessions || [])
        .slice()
        .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))
        .forEach(session => {
          students.forEach(student => {
            const type = getAttendanceType(session, student.id);
            rows.push([
              cls.name || "",
              displayDate(session.date || ""),
              student.studentCode || "",
              student.name || "",
              getAttendanceLabel(type),
              getAttendanceFee(student, type),
              session.attendanceLastUpdatedBy || "",
              session.attendanceLastUpdatedByEmail || "",
              formatDateTime(session.attendanceLastUpdatedAt || "")
            ]);
          });
        });
    });
    return rows;
  };

  const buildSessionRows = () => {
    const rows = [];
    selectedClasses.forEach(cls => {
      const students = cls.students || [];
      const studentIds = new Set(students.map(student => student.id));
      (cls.sessions || [])
        .slice()
        .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))
        .forEach(session => {
          const mainCount = (session.attendance || []).filter(id => studentIds.has(id)).length;
          const kemCount = (session.attendanceKem || []).filter(id => studentIds.has(id)).length;
          const absentCount = Math.max(students.length - mainCount - kemCount, 0);
          rows.push([
            cls.name || "",
            displayDate(session.date || ""),
            mainCount,
            kemCount,
            absentCount,
            students.length,
            session.attendanceLastUpdatedBy || "",
            session.attendanceLastUpdatedByEmail || "",
            formatDateTime(session.attendanceLastUpdatedAt || "")
          ]);
        });
    });
    return rows;
  };

  const buildTuitionRows = () => {
    const rows = [];
    selectedClasses.forEach(cls => {
      const monthGroups = {};
      (cls.sessions || []).forEach(session => {
        const parts = getMonthParts(session.date);
        if (!parts) return;
        if (!monthGroups[parts.key]) {
          monthGroups[parts.key] = { year: parts.year, month: parts.month, sessions: [] };
        }
        monthGroups[parts.key].sessions.push(session);
      });

      Object.values(monthGroups)
        .sort((a, b) => a.year === b.year ? a.month - b.month : String(a.year).localeCompare(String(b.year)))
        .forEach(group => {
          (cls.students || [])
            .filter(student => isStudentActiveForTuition(student, group.year, group.month))
            .forEach(student => {
              const tuition = getStudentTuitionSummary(cls, student, group.sessions);
              const paidKey = getPaidKey(cls.id, group.year, group.month);
              const paidStatus = paidMaps[paidKey]?.[student.id] ? "Đã thu" : "Chưa thu";
              rows.push([
                group.year,
                group.month,
                student.studentCode || "",
                student.name || "",
                cls.name || "",
                tuition.mainCount,
                tuition.mainPrice,
                tuition.mainFee,
                tuition.kemCount,
                student.hasKem ? tuition.kemPrice : 0,
                tuition.kemFee,
                tuition.totalFee,
                paidStatus
              ]);
            });
        });
    });
    return rows;
  };

  const buildDocumentRows = () => {
    const usedDocIds = new Set();
    selectedClasses.forEach(cls => {
      (cls.students || []).forEach(student => {
        (student.materialIds || []).forEach(id => usedDocIds.add(id));
      });
    });

    return (documents || [])
      .filter(doc => exportClassId === "all" || usedDocIds.has(doc.id))
      .map(doc => [
        doc.title || "",
        doc.kind === "file" ? "File" : "Link",
        doc.kind === "file" ? "" : (doc.url || ""),
        doc.kind === "file" ? (doc.fileName || "") : "",
        doc.kind === "file" ? formatBytes(doc.fileSize) : "",
        formatDateTime(doc.createdAt || "")
      ]);
  };

  const buildOverviewRows = ({ studentRows, attendanceRows, auditRows, sessionRows, tuitionRows, documentRows }) => {
    const totalTuition = tuitionRows.reduce((sum, row) => sum + Number(row[11] || 0), 0);
    const totalMain = tuitionRows.reduce((sum, row) => sum + Number(row[7] || 0), 0);
    const totalKem = tuitionRows.reduce((sum, row) => sum + Number(row[10] || 0), 0);
    const paidRows = tuitionRows.filter(row => row[12] === "Đã thu").length;
    const unpaidRows = tuitionRows.filter(row => row[12] === "Chưa thu").length;
    return [
      ["Phạm vi", exportClassId === "all" ? "Tất cả lớp" : (selectedClasses[0]?.name || "")],
      ["Số lớp", selectedClasses.length],
      ["Số học sinh", studentRows.length],
      ["Số buổi học", sessionRows.length],
      ["Dòng điểm danh", attendanceRows.length],
      ["Dòng lịch sử điểm danh", auditRows.length],
      ["Số tài liệu", documentRows.length],
      ["Dòng học phí đã thu", paidRows],
      ["Dòng học phí chưa thu", unpaidRows],
      ["Tổng học phí chính", totalMain],
      ["Tổng học phí kèm", totalKem],
      ["Tổng học phí", totalTuition],
      ["Thời điểm xuất", new Date().toLocaleString("vi-VN")]
    ];
  };

  const buildExportData = () => {
    const studentRows = buildStudentRows();
    const attendanceRows = buildAttendanceRows();
    const auditRows = buildAttendanceAuditRows();
    const sessionRows = buildSessionRows();
    const tuitionRows = buildTuitionRows();
    const documentRows = buildDocumentRows();
    return {
      studentRows,
      attendanceRows,
      auditRows,
      sessionRows,
      tuitionRows,
      documentRows,
      overviewRows: buildOverviewRows({ studentRows, attendanceRows, auditRows, sessionRows, tuitionRows, documentRows })
    };
  };

  const sanitizeFileName = (value) => {
    return String(value || "DuLieuTrungTam")
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, "_")
      .slice(0, 80);
  };

  const getScopeName = () => {
    if (exportClassId === "all") return "DuLieuTrungTam";
    return selectedClasses[0]?.name || "DuLieuTrungTam";
  };

  const setSheetColumns = (ws, rows, headers) => {
    const allRows = [headers, ...rows];
    ws["!cols"] = headers.map((_, colIndex) => {
      const maxLen = allRows.reduce((max, row) => {
        const cell = row[colIndex];
        return Math.max(max, String(cell ?? "").length);
      }, 10);
      return { wch: Math.min(Math.max(maxLen + 2, 12), 42) };
    });
  };

  const appendSheet = (wb, sheetName, headers, rows) => {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    setSheetColumns(ws, rows, headers);
    ws["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: Math.max(rows.length, 1), c: headers.length - 1 }
      })
    };
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  };

  const handleExportExcel = () => {
    const data = buildExportData();
    if (data.studentRows.length === 0 && data.documentRows.length === 0) {
      alert("Không có dữ liệu để xuất.");
      return;
    }

    const wb = XLSX.utils.book_new();
    appendSheet(wb, "Tổng quan", ["Mục", "Giá trị"], data.overviewRows);
    appendSheet(wb, "Học sinh", STUDENT_HEADERS, data.studentRows);
    appendSheet(wb, "Điểm danh", ATTENDANCE_HEADERS, data.attendanceRows);
    appendSheet(wb, "Lịch sử điểm danh", ATTENDANCE_AUDIT_HEADERS, data.auditRows);
    appendSheet(wb, "Buổi học", SESSION_HEADERS, data.sessionRows);
    appendSheet(wb, "Học phí", TUITION_HEADERS, data.tuitionRows);
    appendSheet(wb, "Tài liệu", DOCUMENT_HEADERS, data.documentRows);

    XLSX.writeFile(wb, `DuLieuTrungTam_${sanitizeFileName(getScopeName())}.xlsx`);
  };

  const exportStats = useMemo(() => {
    const data = buildExportData();
    return {
      students: data.studentRows.length,
      attendance: data.attendanceRows.length,
      audit: data.auditRows.length,
      sessions: data.sessionRows.length,
      documents: data.documentRows.length
    };
  }, [selectedClasses, documents, documentMap]);

  const hasExportData = exportStats.students > 0 || exportStats.documents > 0;
  const canExportExcel = hasExportData && !paidLoading;

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div className="page-topbar-title">Quản Lý Dữ Liệu</div>
      </div>

      <div className="data-container">
        <div className="form-card">
          <h3>Xuất dữ liệu trung tâm</h3>
          <p style={{ color: "#6b7280", fontSize: 14, marginBottom: 16 }}>
            File Excel gồm nhiều sheet: hồ sơ học sinh, điểm danh chi tiết, lịch sử sửa điểm danh, học phí theo tháng kèm trạng thái thu, tên và link/thông tin tài liệu.
          </p>

          <label className="form-label">Phạm vi xuất</label>
          <select className="form-input" value={exportClassId} onChange={e => setExportClassId(e.target.value)}>
            <option value="all">Tất cả lớp</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <div style={{ marginTop: 12, padding: "10px 14px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 13, color: "#475569", lineHeight: 1.6 }}>
            {exportStats.students} học sinh · {exportStats.sessions} buổi học · {exportStats.attendance} dòng điểm danh · {exportStats.audit} dòng lịch sử · {exportStats.documents} tài liệu
            {paidLoading ? " · đang tải trạng thái học phí" : ""}
          </div>

          <button
            style={{ marginTop: 20, width: "100%", height: 44, fontSize: 15, background: "linear-gradient(135deg,#217346,#1a5c38)", color: "#fff", border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer", opacity: canExportExcel ? 1 : 0.5 }}
            onClick={handleExportExcel}
            disabled={!canExportExcel}>
            {paidLoading ? "Đang tải trạng thái học phí..." : "Tải xuống dữ liệu đầy đủ (.xlsx)"}
          </button>
        </div>
      </div>
    </div>
  );
}
