// ─────────────────────────────────────────────────────────────────
// APP
// ─────────────────────────────────────────────────────────────────

// ─── HEADER USER DROPDOWN MENU ───
function HeaderUserMenu({ user, page, navigate, handleLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const isOwner = isOwnerUser(user);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const displayName = user.displayName || user.email || "?";
  const avatar = displayName[0].toUpperCase();

  return (
    <div className="header-right">
      <div className="header-user-wrap" ref={ref}>
        <button className="header-avatar-btn" onClick={() => setOpen(o => !o)} title="Tài khoản">
          <span className="header-user-avatar">{avatar}</span>
        </button>
        {open && (
          <div className="header-dropdown">
            <div className="header-dropdown-user">
              <div className="header-dropdown-avatar">{avatar}</div>
              <div className="header-dropdown-info">
                <div className="header-dropdown-name">{user.displayName || "Người dùng"}</div>
                <div className="header-dropdown-email">{user.email}</div>
              </div>
            </div>
            <div className="header-dropdown-divider"/>
            {isOwner && (
              <>
                <button className="header-dropdown-item" onClick={() => { setOpen(false); navigate("#/admin"); }}>
                  <Icon name="users" size={15}/> Quản lý tài khoản
                </button>
                <button className="header-dropdown-item" onClick={() => { setOpen(false); navigate("#/profile"); }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              Hồ Sơ của tôi
            </button>
                <button className="header-dropdown-item" onClick={() => { setOpen(false); navigate("#/data"); }}>
              <Icon name="database" size={15}/> Quản lý dữ liệu
            </button>
                <button className="header-dropdown-item" onClick={() => { setOpen(false); navigate("#/trash"); }}>
              <Icon name="trash" size={15}/> Thùng rác
            </button>
                <div className="header-dropdown-divider"/>
              </>
            )}
            <button className="header-dropdown-item danger" onClick={() => { setOpen(false); handleLogout(); }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
              Đăng xuất
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [classes, setClasses] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [dataLoading, setDataLoading] = useState(false);
  const [passcodeUnlocked, setPasscodeUnlocked] = useState(false);
  const { hash, navigate } = useHashRouter();
  const { parts } = parseHash(hash);

  const page = parts[0] || "home";

  // Auth state listener + whitelist check
  const prevUidRef = useRef(null);

  useEffect(() => {
    const unsub = window.auth.onAuthStateChanged(async u => {
      if (u) {
        const allowed = await isEmailAllowed(u.email);
        if (!allowed) {
          await window.auth.signOut();
          setAccessDenied(true);
          setUser(null);
          setProfile(DEFAULT_PROFILE);
          localStorage.clear();
        } else {
          setAccessDenied(false);
          // Nếu đổi sang tài khoản khác → xóa localStorage cache cũ
          if (prevUidRef.current && prevUidRef.current !== u.uid) {
            localStorage.clear();
          }
          prevUidRef.current = u.uid;
          setUser(u);
        }
      } else {
        setUser(null);
        setProfile(DEFAULT_PROFILE);
        // Xóa localStorage khi đăng xuất
        localStorage.clear();
      }
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Load classes when user logs in — chỉ từ Firestore, không dùng cache cũ
  useEffect(() => {
    if (!user) { setClasses([]); return; }
    setDataLoading(true);
    loadClassesFromDB(user.uid).then(async data => {
      const list = (data && data.length > 0) ? data : [];
      const normalized = normalizeStudentCodesForClasses(list);
      const attendanceStates = await loadAttendanceStatesFromDB();
      const mergedClasses = applyAttendanceStatesToClasses(normalized.classes, attendanceStates);
      setClasses(mergedClasses);
      saveClasses(mergedClasses);
      if (normalized.changed && isOwnerUser(user)) {
        saveClassesToDB(user.uid, normalized.classes).catch(e => console.warn("Student code migration failed:", e));
      }
      setDataLoading(false);
    }).catch(() => {
      setClasses([]);
      setDataLoading(false);
    });
  }, [user]);

  useEffect(() => {
    if (!user) { setDocuments([]); return; }
    loadDocumentsFromDB(user.uid).then(data => {
      setDocuments(data || []);
    }).catch(() => setDocuments([]));
  }, [user]);

  useEffect(() => {
    if (!user || !isOwnerUser(user)) { setProfile(DEFAULT_PROFILE); return; }
    loadProfileFromDB(user.uid).then(data => {
      setProfile(data || DEFAULT_PROFILE);
    }).catch(() => setProfile(DEFAULT_PROFILE));
  }, [user]);

  const setClassesAndSave = useCallback((updater) => {
    setClasses(prev => {
      const rawNext = typeof updater === "function" ? updater(prev) : updater;
      const next = normalizeStudentCodesForClasses(rawNext).classes;
      if (user && isOwnerUser(user)) {
        saveClassesToDB(user.uid, next).catch(e => {
          console.error("Classes save failed:", e);
          alert("Lưu dữ liệu lớp/học sinh/điểm danh lên Firebase thất bại. Vui lòng kiểm tra mạng hoặc Firestore rules.");
        });
      }
      else saveClasses(next);
      return next;
    });
  }, [user]);

  const replaceClassesAndSave = useCallback(async (next) => {
    const normalized = normalizeStudentCodesForClasses(next).classes;
    if (user) await saveClassesToDB(user.uid, normalized);
    else saveClasses(normalized);
    setClasses(normalized);
  }, [user]);

  const saveAttendanceState = useCallback(async (state) => {
    await saveAttendanceStateToDB(state);
  }, []);

  const setDocumentsAndSave = useCallback((updater) => {
    setDocuments(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (user) {
        saveDocumentsToDB(user.uid, next).catch(e => {
          console.error("Documents save failed:", e);
          alert("Lưu tài liệu lên Firebase thất bại. Vui lòng kiểm tra mạng hoặc Firestore rules.");
        });
      }
      else saveDocuments(next);
      return next;
    });
  }, [user]);

  const replaceDocumentsAndSave = useCallback(async (next) => {
    if (user) await saveDocumentsToDB(user.uid, next);
    else saveDocuments(next);
    setDocuments(next);
  }, [user]);

  const handleLogout = () => {
    localStorage.clear();
    setPasscodeUnlocked(false);
    window.auth.signOut();
    navigate("#/");
  };

  const isOwner = isOwnerUser(user);
  const teacherAllowedPages = ["home", "attendance", "documents", "birthdays", "timetable"];

  useEffect(() => {
    if (user && !isOwnerUser(user) && !teacherAllowedPages.includes(page)) {
      navigate("#/attendance");
    }
  }, [user, page, navigate]);

  if (authLoading) return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",flexDirection:"column",gap:16,background:"#eff6ff"}}>
      <div className="spin"><Icon name="database" size={36}/></div>
      <div style={{fontWeight:600,color:"#4f7fff",fontSize:16}}>Đang khởi động...</div>
    </div>
  );

  if (!user) return <LoginPage accessDenied={accessDenied} />;

  const titles = {
    admin:"Quản Lý Tài Khoản",
    home:"", overview:"Tổng Quan", attendance:"Điểm Danh", tuition:"Học Phí",
    students:"Học Sinh", documents:"Tài Liệu", birthdays:"Sinh Nhật", data:"Dữ Liệu", trash:"Thùng Rác", timetable:"Thời Khóa Biểu",
    profile:"Hồ Sơ"
  };
  titles.registrations = "Đăng Ký Mới";

  return (
    <div className="app-shell">
      <main className="main-content">
        <div className="header-bar">
          <div className="header-left">
            <button className="header-home-btn header-logo-btn" onClick={() => navigate("#/")} title="Trang chủ">
              <img src="images/favicon-96x96.png" alt="Trang chủ" className="header-logo-img" />
            </button>
            <span className="header-title">{titles[page] || "EduManagement"}</span>
          </div>
          <HeaderUserMenu user={user} page={page} navigate={navigate} handleLogout={handleLogout} />
        </div>

        {page === "home"       && <HomePage onNavigate={p => navigate(`#/${p}`)} isOwner={isOwner} profile={profile} />}
        {isOwner && page === "overview"   && <OverviewPage classes={classes} documents={documents} user={user} />}
        {page === "attendance" && <AttendancePage classes={classes} setClasses={setClassesAndSave} saveAttendanceState={saveAttendanceState} navigate={navigate} hashParts={parts} user={user} passcodeUnlocked={passcodeUnlocked} setPasscodeUnlocked={setPasscodeUnlocked} />}
        {isOwner && page === "tuition"    && <TuitionPage classes={classes} user={user} navigate={navigate} hashParts={parts} />}
        {isOwner && page === "students"   && <StudentPage classes={classes} setClasses={setClassesAndSave} user={user} documents={documents} passcodeUnlocked={passcodeUnlocked} setPasscodeUnlocked={setPasscodeUnlocked} />}
        {isOwner && page === "registrations" && <RegistrationsPage classes={classes} saveClasses={replaceClassesAndSave} user={user} passcodeUnlocked={passcodeUnlocked} setPasscodeUnlocked={setPasscodeUnlocked} />}
        {page === "documents"  && <DocumentsPage documents={documents} setDocuments={setDocumentsAndSave} user={user} passcodeUnlocked={passcodeUnlocked} setPasscodeUnlocked={setPasscodeUnlocked} />}
        {page === "birthdays"  && <BirthdayPage classes={classes} />}
        {isOwner && page === "data"       && <DataPage classes={classes} documents={documents} user={user} />}
        {isOwner && page === "trash"      && <TrashPage user={user} classes={classes} setClasses={setClassesAndSave} saveClasses={replaceClassesAndSave} documents={documents} setDocuments={setDocumentsAndSave} saveDocuments={replaceDocumentsAndSave} />}
        {page === "timetable"  && <TimetablePage classes={classes} user={user} readOnly={!isOwner} />}
        {isOwner && page === "profile"    && <ProfilePage user={user} passcodeUnlocked={passcodeUnlocked} setPasscodeUnlocked={setPasscodeUnlocked} onProfileSaved={setProfile} />}
        {isOwner && page === "admin"      && <AdminPage user={user} />}
      </main>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
