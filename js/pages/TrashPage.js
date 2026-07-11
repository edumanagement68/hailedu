// TRASH PAGE
// -----------------------------------------------------------------

function TrashPage({ user, classes = [], setClasses, saveClasses, documents = [], setDocuments, saveDocuments }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState("");

  const typeInfo = {
    class: { label: "Lớp học", color: "#1d4ed8", bg: "#eff6ff" },
    student: { label: "Học sinh", color: "#047857", bg: "#ecfdf5" },
    session: { label: "Buổi học", color: "#7c3aed", bg: "#f5f3ff" },
    document: { label: "Tài liệu", color: "#b45309", bg: "#fffbeb" },
    registration: { label: "Đăng ký", color: "#be123c", bg: "#fff1f2" },
    timetable: { label: "Lịch học", color: "#0369a1", bg: "#f0f9ff" }
  };

  const filters = [
    ["all", "Tất cả"],
    ["class", "Lớp"],
    ["student", "Học sinh"],
    ["session", "Buổi học"],
    ["document", "Tài liệu"],
    ["registration", "Đăng ký"],
    ["timetable", "Lịch học"]
  ];

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    const unsubscribe = subscribeTrashItems(
      list => {
        setItems(list || []);
        setError("");
        setLoading(false);
      },
      err => {
        setError(err?.message || "Không đọc được thùng rác.");
        setLoading(false);
      }
    );
    return () => unsubscribe && unsubscribe();
  }, [user]);

  const visibleItems = useMemo(
    () => filter === "all" ? items : items.filter(item => item.type === filter),
    [items, filter]
  );

  const restoreAttendanceToSessions = (sessions = [], attendanceBySession = [], studentId) => {
    const bySession = {};
    attendanceBySession.forEach(item => { bySession[item.sessionId] = item; });
    return (sessions || []).map(session => {
      const saved = bySession[session.id];
      if (!saved) return session;
      let attendance = (session.attendance || []).filter(id => id !== studentId);
      let attendanceKem = (session.attendanceKem || []).filter(id => id !== studentId);
      if (saved.main) attendance = [...attendance, studentId];
      if (saved.kem) attendanceKem = [...attendanceKem, studentId];
      return { ...session, attendance, attendanceKem };
    });
  };

  const persistClasses = async next => {
    if (saveClasses) await saveClasses(next);
    else setClasses(next);
  };

  const persistDocuments = async next => {
    if (saveDocuments) await saveDocuments(next);
    else setDocuments(next);
  };

  const buildClassesWithRestoredClass = item => {
    const cls = item.data || {};
    if (!cls.id) throw new Error("Thiếu dữ liệu lớp.");
    if ((classes || []).some(c => c.id === cls.id)) throw new Error("Lớp này đang tồn tại trong danh sách.");
    return [...(classes || []), cls];
  };

  const buildClassesWithRestoredStudent = item => {
    const data = item.data || {};
    const student = data.student || {};
    if (!student.id) throw new Error("Thiếu dữ liệu học sinh.");
    if ((classes || []).some(c => (c.students || []).some(s => s.id === student.id))) {
      throw new Error("Học sinh này đang tồn tại trong danh sách.");
    }

    let restored = false;
    const next = (classes || []).map(cls => {
      if (cls.id !== data.classId) return cls;
      restored = true;
      return {
        ...cls,
        students: [...(cls.students || []), student],
        sessions: restoreAttendanceToSessions(cls.sessions || [], data.attendanceBySession || [], student.id)
      };
    });

    if (restored) return next;
    const snapshot = data.classSnapshot || {};
    return [
      ...next,
      {
        id: data.classId || snapshot.id || `restored_${Date.now()}`,
        name: data.className || snapshot.name || "Lớp khôi phục",
        students: [student],
        sessions: restoreAttendanceToSessions(snapshot.sessions || [], data.attendanceBySession || [], student.id)
      }
    ];
  };

  const buildClassesWithRestoredSession = item => {
    const data = item.data || {};
    const session = data.session || {};
    if (!session.id) throw new Error("Thiếu dữ liệu buổi học.");
    const classId = data.classId;
    const existingClass = (classes || []).find(c => c.id === classId);
    if (existingClass && (existingClass.sessions || []).some(s => s.id === session.id)) {
      throw new Error("Buổi học này đang tồn tại trong lớp.");
    }

    let restored = false;
    const next = (classes || []).map(cls => {
      if (cls.id !== classId) return cls;
      restored = true;
      return { ...cls, sessions: [...(cls.sessions || []), session] };
    });
    if (restored) return next;
    return [...next, {
      id: classId || `restored_class_${Date.now()}`,
      name: data.className || "Lớp khôi phục",
      students: [],
      sessions: [session]
    }];
  };

  const buildDocumentsWithRestoredDocument = item => {
    const doc = item.data || {};
    if (!doc.id) throw new Error("Thiếu dữ liệu tài liệu.");
    if ((documents || []).some(d => d.id === doc.id)) throw new Error("Tài liệu này đang tồn tại trong kho.");
    return [doc, ...(documents || [])];
  };

  const restoreTimetable = async item => {
    const entry = item.data || {};
    if (!entry.id) throw new Error("Thiếu dữ liệu lịch học.");
    const entries = await loadTimetableFromDB(user.uid);
    if ((entries || []).some(e => e.id === entry.id)) throw new Error("Lịch học này đang tồn tại.");
    await saveTimetableToDB(user.uid, [entry, ...(entries || [])]);
  };

  const restoreItem = async item => {
    setBusyId(item.id);
    try {
      if (item.type === "class") await persistClasses(buildClassesWithRestoredClass(item));
      else if (item.type === "student") await persistClasses(buildClassesWithRestoredStudent(item));
      else if (item.type === "session") await persistClasses(buildClassesWithRestoredSession(item));
      else if (item.type === "document") await persistDocuments(buildDocumentsWithRestoredDocument(item));
      else if (item.type === "registration") await restoreRegistrationFromTrash(item.data);
      else if (item.type === "timetable") await restoreTimetable(item);
      else throw new Error("Loại dữ liệu không hỗ trợ khôi phục.");
      await deleteTrashItem(item.id);
    } catch (err) {
      alert(err?.message || "Không khôi phục được dữ liệu.");
    } finally {
      setBusyId("");
    }
  };

  const removeForever = async item => {
    const ok = confirm(`Xóa vĩnh viễn "${item.title || "dữ liệu"}" khỏi thùng rác?`);
    if (!ok) return;
    setBusyId(item.id);
    try {
      await deleteTrashItem(item.id);
    } catch (err) {
      alert("Không xóa vĩnh viễn được dữ liệu.");
    } finally {
      setBusyId("");
    }
  };

  const formatDeletedAt = value => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("vi-VN");
  };

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div>
          <div className="page-topbar-title"><Icon name="trash" size={22}/> Thùng rác</div>
          <div style={{fontSize:13, color:'#64748b', marginTop:5, fontWeight:600}}>
            {items.length} mục đã xóa
          </div>
        </div>
      </div>

      <div className="trash-filter-row">
        {filters.map(([key, label]) => (
          <button key={key} className={"trash-filter-btn" + (filter === key ? " active" : "")}
            onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">Đang tải thùng rác...</div>
      ) : error ? (
        <div className="empty-state" style={{color:'#dc2626'}}>{error}</div>
      ) : visibleItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🗑️</div>
          <div>Thùng rác đang trống</div>
        </div>
      ) : (
        <div className="trash-list">
          {visibleItems.map(item => {
            const info = typeInfo[item.type] || { label: item.type || "Khác", color: "#475569", bg: "#f8fafc" };
            return (
              <div key={item.id} className="trash-card">
                <div className="trash-card-main">
                  <span className="trash-type" style={{color:info.color, background:info.bg}}>{info.label}</span>
                  <div className="trash-title">{item.title || "Dữ liệu đã xóa"}</div>
                  <div className="trash-meta">
                    Xóa lúc {formatDeletedAt(item.deletedAt)}{item.deletedByEmail ? ` · ${item.deletedByEmail}` : ""}
                  </div>
                </div>
                <div className="trash-actions">
                  <button className="btn-save" disabled={busyId === item.id} onClick={() => restoreItem(item)}>
                    Khôi phục
                  </button>
                  <button className="btn-cancel trash-danger" disabled={busyId === item.id} onClick={() => removeForever(item)}>
                    Xóa vĩnh viễn
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
