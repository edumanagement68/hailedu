// REGISTRATIONS PAGE
// Google Form leads are written to Firestore, then approved into an existing class.

function RegistrationsPage({ classes, saveClasses, user, passcodeUnlocked, setPasscodeUnlocked }) {
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("pending");
  const [approveTarget, setApproveTarget] = useState(null);
  const [approveClassId, setApproveClassId] = useState("");
  const [tuition, setTuition] = useState("");
  const [saving, setSaving] = useState(false);
  const [passcodeGate, setPasscodeGate] = useState(null);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeRegistrations(
      data => {
        setRegistrations(data || []);
        setError("");
        setLoading(false);
      },
      err => {
        setError(err && err.message ? err.message : "Không đọc được danh sách đăng ký.");
        setLoading(false);
      }
    );
    return () => unsubscribe && unsubscribe();
  }, []);

  const normalizeSearch = value => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const digitsOnly = value => String(value || "").replace(/\D/g, "");

  const displayDateTime = value => {
    if (!value) return "";
    const raw = String(value);
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleString("vi-VN");
    return raw;
  };

  const normalizeHeaderKey = value => normalizeSearch(value).replace(/[^a-z0-9]/g, "");

  const getRawFieldValue = (raw, aliases) => {
    if (!raw) return "";
    let data = raw;
    if (typeof raw === "string") {
      try { data = JSON.parse(raw); } catch { return ""; }
    }
    const aliasKeys = (aliases || []).map(normalizeHeaderKey);
    const entry = Object.entries(data || {}).find(([key]) => {
      const normalized = normalizeHeaderKey(key);
      return aliasKeys.some(alias => normalized === alias || normalized.includes(alias));
    });
    if (!entry) return "";
    const value = entry[1];
    return Array.isArray(value) ? value.filter(Boolean).join(" - ").trim() : String(value || "").trim();
  };

  const getRegistrationSource = reg => {
    const source = String(reg.source || "").trim();
    const sourceDigits = digitsOnly(source);
    const phoneDigits = digitsOnly(reg.parentPhone);
    const sameAsPhone = !!(source && sourceDigits && phoneDigits && sourceDigits === phoneDigits);
    const rawSource = getRawFieldValue(reg.raw, ["HỌC QUA ĐÂU", "Học qua đâu", "HOC QUA DAU", "Nguồn học viên"]);
    if (rawSource && (!sameAsPhone || digitsOnly(rawSource) !== phoneDigits)) return rawSource;
    return sameAsPhone ? "" : source;
  };

  const filteredRegistrations = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return (registrations || []).filter(reg => {
      const status = reg.status || "pending";
      if (statusFilter !== "all" && status !== statusFilter) return false;
      if (!q) return true;
      const haystack = normalizeSearch([
        reg.studentName,
        reg.parentName,
        reg.parentPhone,
        getRegistrationSource(reg),
        reg.location,
        reg.expectation
      ].join(" "));
      return haystack.includes(q);
    });
  }, [registrations, searchQuery, statusFilter]);

  const counts = useMemo(() => {
    return (registrations || []).reduce((acc, reg) => {
      const status = reg.status || "pending";
      acc[status] = (acc[status] || 0) + 1;
      acc.all += 1;
      return acc;
    }, { all: 0, pending: 0, approved: 0, rejected: 0 });
  }, [registrations]);

  const statusBadge = status => {
    const key = status || "pending";
    const styles = {
      pending: { label: "Chờ duyệt", color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
      approved: { label: "Đã thêm", color: "#047857", bg: "#ecfdf5", border: "#a7f3d0" },
      rejected: { label: "Bỏ qua", color: "#dc2626", bg: "#fef2f2", border: "#fecaca" }
    };
    const cfg = styles[key] || styles.pending;
    return (
      <span style={{fontSize:12, fontWeight:800, color:cfg.color, background:cfg.bg, border:`1px solid ${cfg.border}`, borderRadius:999, padding:"3px 9px", whiteSpace:"nowrap"}}>
        {cfg.label}
      </span>
    );
  };

  const openApprove = reg => {
    if (!classes || classes.length === 0) {
      alert("Cần tạo lớp học trước khi thêm học sinh từ form.");
      return;
    }
    setApproveTarget(reg);
    setApproveClassId(classes[0].id);
    setTuition("");
  };

  const buildStudentFromRegistration = (reg, cls, price) => {
    const birthDate = normalizeDateValue(reg.birthDate || "");
    const source = getRegistrationSource(reg);
    const noteParts = [
      reg.source ? `Nguồn: ${reg.source}` : "",
      reg.expectation ? `Mong muốn: ${reg.expectation}` : "",
      reg.note ? `Ghi chú form: ${reg.note}` : ""
    ].filter(Boolean);
    const storedSource = String(reg.source || "").trim();
    const cleanNoteParts = noteParts.filter(part => !storedSource || storedSource === source || !part.includes(storedSource));
    if (source && source !== storedSource) cleanNoteParts.unshift(`Nguồn: ${source}`);

    return {
      id: Date.now().toString(),
      studentCode: generateNextStudentCode(classes),
      name: String(reg.studentName || "").trim(),
      pricePerSession: price,
      hasKem: false,
      kemPrice: 0,
      parentName: String(reg.parentName || "").trim(),
      parentPhone: String(reg.parentPhone || "").trim(),
      parentName2: "",
      parentPhone2: "",
      parentEmail: "",
      address: String(reg.location || "").trim(),
      note: cleanNoteParts.join("\n"),
      birthDate,
      birthYear: birthDate ? getBirthYearFromDate(birthDate) : "",
      birthMonth: birthDate ? getBirthMonthFromDate(birthDate) : "",
      gender: normalizeGender(reg.gender || ""),
      status: "active",
      classTime: "",
      teacherName: "",
      caregiver: "",
      materials: "",
      materialIds: [],
      startDate: "",
      endDate: "",
      photoDataUrl: "",
      registrationId: reg.id,
      inactive: false,
      inactiveMonth: null,
      inactiveYear: null,
      days: []
    };
  };

  const approveRegistration = async () => {
    if (!approveTarget || saving) return;
    const cls = (classes || []).find(c => c.id === approveClassId);
    if (!cls) { alert("Chọn lớp học trước khi thêm học sinh."); return; }
    const studentName = String(approveTarget.studentName || "").trim();
    if (!studentName) { alert("Đơn đăng ký chưa có tên học sinh."); return; }

    const price = parseInt(String(tuition || "").replace(/\D/g, ""), 10) || 0;
    const nameKey = normalizeSearch(studentName);
    const phoneKey = digitsOnly(approveTarget.parentPhone);
    const duplicated = (cls.students || []).some(s => {
      const sameName = normalizeSearch(s.name) === nameKey;
      const samePhone = phoneKey && digitsOnly(s.parentPhone) === phoneKey;
      return sameName || samePhone;
    });

    if (duplicated) {
      const ok = confirm("Lớp này có học sinh trùng tên hoặc trùng số điện thoại phụ huynh. Vẫn thêm học sinh này?");
      if (!ok) return;
    }

    setSaving(true);
    try {
      const newStudent = buildStudentFromRegistration(approveTarget, cls, price);
      const nextClasses = (classes || []).map(c => {
        if (c.id !== cls.id) return c;
        return { ...c, students: [...(c.students || []), newStudent] };
      });
      await saveClasses(nextClasses);
      await updateRegistrationStatus(approveTarget.id, {
        status: "approved",
        approvedAt: new Date().toISOString(),
        classId: cls.id,
        className: cls.name,
        studentId: newStudent.id
      });
      setApproveTarget(null);
    } catch (err) {
      console.error("Approve registration failed:", err);
      alert("Chưa thêm được học sinh. Vui lòng kiểm tra mạng hoặc Firestore rules.");
    } finally {
      setSaving(false);
    }
  };

  const markRejected = async reg => {
    const ok = confirm(`Bỏ qua đơn đăng ký của "${reg.studentName || "học sinh"}"?`);
    if (!ok) return;
    try {
      await updateRegistrationStatus(reg.id, {
        status: "rejected",
        rejectedAt: new Date().toISOString()
      });
    } catch (err) {
      alert("Không cập nhật được trạng thái đăng ký.");
    }
  };

  const reopenRegistration = async reg => {
    try {
      await updateRegistrationStatus(reg.id, {
        status: "pending",
        rejectedAt: "",
        approvedAt: ""
      });
    } catch (err) {
      alert("Không mở lại được đơn đăng ký.");
    }
  };

  const deleteRegistration = async reg => {
    const ok = confirm(`Chuyển đơn đăng ký của "${reg.studentName || "học sinh"}" vào thùng rác?`);
    if (!ok) return;
    try {
      await moveRegistrationToTrash(reg, user);
    } catch (err) {
      console.error("Move registration to trash failed:", err);
      alert("Không chuyển được đơn đăng ký vào thùng rác. Dữ liệu chưa bị xóa.");
    }
  };

  const requestRejectRegistration = reg => {
    setPasscodeGate({
      title: "Bỏ qua đăng ký",
      message: `Nhập passcode để bỏ qua đơn đăng ký của "${reg.studentName || "học sinh"}".`,
      onConfirm: async () => {
        try {
          await updateRegistrationStatus(reg.id, {
            status: "rejected",
            rejectedAt: new Date().toISOString()
          });
        } catch (err) {
          alert("Không cập nhật được trạng thái đăng ký.");
        } finally {
          setPasscodeGate(null);
        }
      }
    });
  };

  const requestDeleteRegistration = reg => {
    setPasscodeGate({
      title: "Xóa đơn đăng ký",
      message: `Chuyển đơn đăng ký của "${reg.studentName || "học sinh"}" vào thùng rác? Bạn có thể khôi phục lại sau.`,
      onConfirm: async () => {
        try {
          await moveRegistrationToTrash(reg, user);
        } catch (err) {
          console.error("Move registration to trash failed:", err);
          alert("Không chuyển được đơn đăng ký vào thùng rác. Dữ liệu chưa bị xóa.");
        } finally {
          setPasscodeGate(null);
        }
      }
    });
  };

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div>
          <div className="page-topbar-title">
            <Icon name="user-plus" size={22}/> Đăng Ký Mới
          </div>
          <div style={{fontSize:13, color:"#64748b", marginTop:5, fontWeight:600}}>
            Dữ liệu từ Google Form sẽ hiện realtime tại đây để duyệt vào lớp.
          </div>
        </div>
        <div style={{display:"flex", gap:8, flexWrap:"wrap"}}>
          <span style={{fontSize:12, fontWeight:800, color:"#d97706", background:"#fffbeb", border:"1px solid #fde68a", borderRadius:999, padding:"6px 10px"}}>{counts.pending} chờ duyệt</span>
          <span style={{fontSize:12, fontWeight:800, color:"#047857", background:"#ecfdf5", border:"1px solid #a7f3d0", borderRadius:999, padding:"6px 10px"}}>{counts.approved} đã thêm</span>
        </div>
      </div>

      <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:10, padding:"0 24px 16px"}}>
        <div className="search-bar-wrap" style={{margin:0}}>
          <span className="search-icon"><Icon name="search" size={16}/></span>
          <input
            className="search-input"
            value={searchQuery}
            placeholder="Tìm tên học sinh, phụ huynh, số điện thoại..."
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
        <select className="form-input" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="pending">Chờ duyệt ({counts.pending})</option>
          <option value="approved">Đã thêm ({counts.approved})</option>
          <option value="rejected">Bỏ qua ({counts.rejected})</option>
          <option value="all">Tất cả ({counts.all})</option>
        </select>
      </div>

      {error && (
        <div style={{margin:"0 24px 16px", color:"#dc2626", background:"#fef2f2", border:"1px solid #fecaca", borderRadius:10, padding:"10px 12px", fontSize:13, fontWeight:700}}>
          Lỗi realtime: {error}
        </div>
      )}

      <div className="table-section">
        <div className="table-header-row">
          <div className="table-title">Danh sách đăng ký ({filteredRegistrations.length})</div>
        </div>
        <div className="table-wrap">
          <table className="students-table">
            <thead>
              <tr>
                <th>HỌC SINH</th>
                <th>PHỤ HUYNH</th>
                <th>THÔNG TIN FORM</th>
                <th className="center">TRẠNG THÁI</th>
                <th className="center">THAO TÁC</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="5" className="center" style={{padding:28, color:"#64748b"}}>Đang tải danh sách đăng ký...</td></tr>
              ) : filteredRegistrations.length === 0 ? (
                <tr><td colSpan="5" className="center" style={{padding:28, color:"#94a3b8"}}>Chưa có đơn đăng ký phù hợp</td></tr>
              ) : filteredRegistrations.map(reg => (
                <tr key={reg.id} className="student-row" style={{cursor:"default"}}>
                  <td className="name-cell">
                    <span>{reg.studentName || "Chưa có tên"}</span>
                    <div style={{fontSize:12, color:"#64748b", marginTop:5}}>
                      {reg.birthDate ? `Sinh: ${displayDate(reg.birthDate)}` : "Chưa có ngày sinh"}
                      {reg.gender ? ` - ${reg.gender}` : ""}
                    </div>
                    {Number(reg.submitCount || 0) > 1 && (
                      <div style={{fontSize:12, color:"#d97706", marginTop:5, fontWeight:800}}>
                        Phụ huynh đã gửi lại {reg.submitCount} lần
                      </div>
                    )}
                  </td>
                  <td style={{fontSize:13, color:"#334155"}}>
                    <div style={{fontWeight:800, color:"#0f172a"}}>{reg.parentName || "Chưa có tên PH"}</div>
                    <div style={{marginTop:4}}>{reg.parentPhone || "Chưa có SĐT"}</div>
                    {reg.location && <div style={{marginTop:4, color:"#64748b"}}>{reg.location}</div>}
                  </td>
                  <td style={{fontSize:13, color:"#475569", maxWidth:360}}>
                    <div style={{fontWeight:700, color:"#334155"}}>{getRegistrationSource(reg) || "Chưa rõ nguồn"}</div>
                    {reg.expectation && <div style={{marginTop:5, lineHeight:1.45}}>{reg.expectation}</div>}
                    <div style={{marginTop:5, color:"#94a3b8", fontSize:12}}>{displayDateTime(reg.submittedAt || reg.createdAt)}</div>
                  </td>
                  <td className="center">{statusBadge(reg.status)}</td>
                  <td className="center">
                    <div className="action-btn-group" style={{justifyContent:"center", flexWrap:"wrap"}}>
                      {(reg.status || "pending") === "pending" ? (
                        <>
                          <button className="btn-save" style={{padding:"7px 10px", fontSize:12}} onClick={() => openApprove(reg)}>
                            Thêm vào lớp
                          </button>
                          <button className="btn-cancel" style={{padding:"7px 10px", fontSize:12}} onClick={() => requestRejectRegistration(reg)}>
                            Bỏ qua
                          </button>
                        </>
                      ) : (
                        <button className="btn-cancel" style={{padding:"7px 10px", fontSize:12}} onClick={() => reopenRegistration(reg)}>
                          Mở lại
                        </button>
                      )}
                      <button className="action-btn delete" title="Xóa đơn đăng ký" onClick={() => requestDeleteRegistration(reg)}>
                        <Icon name="trash" size={15}/>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {approveTarget && (
        <div className="modal-overlay" onClick={() => !saving && setApproveTarget(null)}>
          <div className="modal-dialog" onClick={e => e.stopPropagation()}>
            <div className="modal-dialog-header">Thêm học sinh từ đăng ký</div>
            <div className="modal-dialog-body">
              <div style={{background:"#f8fafc", border:"1px solid #e2e8f0", borderRadius:10, padding:"10px 12px", marginBottom:14}}>
                <div style={{fontWeight:800, color:"#0f172a"}}>{approveTarget.studentName}</div>
                <div style={{fontSize:13, color:"#64748b", marginTop:4}}>
                  {approveTarget.parentName || "Phụ huynh"} - {approveTarget.parentPhone || "Chưa có SĐT"}
                </div>
              </div>

              <label className="form-label">Chọn lớp</label>
              <select className="form-input" value={approveClassId} onChange={e => setApproveClassId(e.target.value)}>
                {(classes || []).map(cls => (
                  <option key={cls.id} value={cls.id}>{cls.name}</option>
                ))}
              </select>

              <label className="form-label" style={{marginTop:12}}>Học phí / buổi chính</label>
              <input
                className="form-input"
                inputMode="numeric"
                value={tuition}
                placeholder="VD: 150000"
                onChange={e => setTuition(e.target.value)}
              />

              <div style={{fontSize:12, color:"#64748b", marginTop:10, lineHeight:1.5}}>
                Sau khi xác nhận, học sinh sẽ được thêm vào lớp đã chọn và đơn đăng ký sẽ chuyển sang trạng thái "Đã thêm".
              </div>
            </div>
            <div className="modal-dialog-footer">
              <button className="btn-cancel" onClick={() => setApproveTarget(null)} disabled={saving}>Hủy</button>
              <button className="btn-save" onClick={approveRegistration} disabled={saving}>
                {saving ? "Đang lưu..." : "Thêm vào lớp"}
              </button>
            </div>
          </div>
        </div>
      )}
      {passcodeGate && (
        <PasscodeGate
          title={passcodeGate.title}
          message={passcodeGate.message}
          onConfirm={passcodeGate.onConfirm}
          onCancel={() => setPasscodeGate(null)}
          userUid={user && user.uid}
          passcodeUnlocked={passcodeUnlocked}
          setPasscodeUnlocked={setPasscodeUnlocked}
        />
      )}
    </div>
  );
}
