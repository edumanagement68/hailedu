// ─────────────────────────────────────────────────────────────────
// ADMIN PAGE — Quản lý tài khoản
// ─────────────────────────────────────────────────────────────────

function AdminPage({ user }) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form thêm tài khoản
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const [passwordTarget, setPasswordTarget] = useState(null);
  const [resetForgotPassword, setResetForgotPassword] = useState(false);
  const [resetCurrentPassword, setResetCurrentPassword] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const ADMIN_VERIFY_TTL_MS = 5 * 60 * 1000;
  const [adminVerifiedAt, setAdminVerifiedAt] = useState(0);

  // Auth gate modal — dùng cho thao tác nhạy cảm
  const [authGate, setAuthGate] = useState(null); // { title, onVerified }
  const [authPwd, setAuthPwd] = useState("");
  const [authErr, setAuthErr] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const ACCOUNTS_PER_PAGE = 20;
  const [accPage, setAccPage] = useState(1);

  const isAdmin = user && user.email && user.email.toLowerCase() === SUPER_ADMIN;

  useEffect(() => {
    if (!isAdmin) return;
    loadAllowedEmails().then(list => { setAccounts(list); setLoading(false); });
  }, [isAdmin]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(accounts.length / ACCOUNTS_PER_PAGE));
    setAccPage(p => Math.min(p, maxPage));
  }, [accounts.length]);

  // ── Xác thực admin password ──
  const requireAuth = (title, onVerified, options = {}) => {
    const authFresh = adminVerifiedAt && Date.now() - adminVerifiedAt < ADMIN_VERIFY_TTL_MS;
    if (authFresh && !options.force) { onVerified(); return; }
    setAuthGate({ title, onVerified });
    setAuthPwd(""); setAuthErr("");
  };

  const handleAuthSubmit = async () => {
    if (!authPwd) { setAuthErr("Vui lòng nhập mật khẩu"); return; }
    setAuthLoading(true); setAuthErr("");
    try {
      const credential = firebase.auth.EmailAuthProvider.credential(user.email, authPwd);
      await window.auth.currentUser.reauthenticateWithCredential(credential);
      setAdminVerifiedAt(Date.now());
      const cb = authGate.onVerified;
      setAuthGate(null); setAuthPwd("");
      cb();
    } catch {
      setAuthErr("Mật khẩu không đúng");
    }
    setAuthLoading(false);
  };

  // ── Thêm tài khoản ──
  const handleAdd = async () => {
    const em = newEmail.trim().toLowerCase();
    const pw = newPassword.trim();
    if (!em || !pw) { setFormError("Vui lòng nhập đầy đủ email và mật khẩu"); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setFormError("Email không hợp lệ"); return; }
    if (pw.length < 6) { setFormError("Mật khẩu phải có ít nhất 6 ký tự"); return; }
    if (accounts.find(a => a.email === em)) { setFormError("Email này đã tồn tại"); return; }
    requireAuth(`Xác nhận thêm tài khoản "${em}"`, async () => {
      setAdding(true); setFormError(""); setFormSuccess("");
      try {
        let imported = false;
        let createdAuth = false;
        let result;
        try {
          result = await adminCreateUser(em, pw);
          createdAuth = true;
        } catch(e) {
          if (e.message !== "EMAIL_EXISTS") throw e;
          result = await adminSignInUser(em, pw);
          imported = true;
        }
        try {
          await addUserAccount(em, user.email, result.localId, pw);
        } catch(e) {
          if (createdAuth && result && result.idToken) {
            try { await adminDeleteUser(result.localId, result.idToken); }
            catch(rollbackErr) { console.warn("Could not rollback Firebase Auth user:", rollbackErr); }
          }
          throw e;
        }
        setAccounts(prev => [...prev, { email: em, uid: result.localId, addedBy: user.email, addedAt: new Date().toISOString() }]);
        setNewEmail(""); setNewPassword("");
        setFormSuccess(imported
          ? `✅ Đã cấp quyền cho tài khoản ${em}. Mật khẩu quản lý đã được lưu để admin có thể đổi lại khi cần.`
          : `✅ Đã tạo tài khoản ${em}. Mật khẩu quản lý đã được lưu để admin có thể đổi lại khi cần.`
        );
        setTimeout(() => setFormSuccess(""), 4000);
      } catch(e) {
        const msgs = { "EMAIL_EXISTS": "Email đã có tài khoản Firebase", "INVALID_EMAIL": "Email không hợp lệ" };
        const permissionDenied = e.code === "permission-denied" || /Missing or insufficient permissions/i.test(e.message || "");
        if (permissionDenied) {
          setFormError("Lỗi quyền Firestore: hãy Publish rules mới trong firestore.rules, rồi thêm lại email này để cấp quyền.");
        } else {
          setFormError(msgs[e.message] || "Lỗi: " + e.message);
        }
      }
      setAdding(false);
    });
  };

  // ── Gỡ quyền truy cập (yêu cầu xác thực) ──
  const handleRemove = (acc) => {
    if (acc.email === SUPER_ADMIN) { alert("Không thể xóa tài khoản admin chính!"); return; }
    requireAuth(`Xác nhận gỡ quyền truy cập "${acc.email}"`, async () => {
      try {
        await removeAllowedEmail(acc.email, acc.uid);
        setAccounts(prev => prev.filter(a => a.email !== acc.email));
        setFormSuccess(`✅ Đã gỡ quyền truy cập của ${acc.email}`);
        setTimeout(() => setFormSuccess(""), 3000);
      } catch(e) { setFormError("Lỗi khi gỡ quyền: " + e.message); }
    });
  };

  const openPasswordReset = (acc) => {
    setPasswordTarget(acc);
    setResetForgotPassword(false);
    setResetCurrentPassword("");
    setResetPassword("");
    setResetPasswordConfirm("");
    setShowResetPwd(false);
    setResetError("");
    setFormError("");
  };

  const closePasswordReset = () => {
    if (resetLoading) return;
    setPasswordTarget(null);
    setResetForgotPassword(false);
    setResetCurrentPassword("");
    setResetPassword("");
    setResetPasswordConfirm("");
    setResetError("");
  };

  const handleSetPassword = () => {
    if (!passwordTarget) return;
    const pw = resetPassword.trim();
    const confirm = resetPasswordConfirm.trim();
    if (!pw || !confirm) { setResetError("Vui lòng nhập đầy đủ mật khẩu mới"); return; }
    if (pw.length < 6) { setResetError("Mật khẩu phải có ít nhất 6 ký tự"); return; }
    if (pw !== confirm) { setResetError("Mật khẩu nhập lại chưa khớp"); return; }
    const oldPassword = resetForgotPassword ? "" : resetCurrentPassword;
    requireAuth(`Xác nhận đặt mật khẩu mới cho "${passwordTarget.email}"`, async () => {
      setResetLoading(true); setResetError(""); setFormError(""); setFormSuccess("");
      try {
        const result = await adminSetUserPassword(passwordTarget.email, passwordTarget.uid, pw, oldPassword);
        setAccounts(prev => prev.map(acc => (
          acc.email === passwordTarget.email
            ? { ...acc, uid: result.uid || acc.uid, passwordUpdatedAt: new Date().toISOString() }
            : acc
        )));
        setPasswordTarget(null);
        setResetForgotPassword(false);
        setResetCurrentPassword("");
        setResetPassword("");
        setResetPasswordConfirm("");
        setFormSuccess(`✅ Đã đặt mật khẩu mới cho ${passwordTarget.email}. Hãy báo trực tiếp mật khẩu này cho giáo viên.`);
        setTimeout(() => setFormSuccess(""), 5000);
      } catch(e) {
        const msg = e && e.message ? e.message : String(e);
        setResetError("Không đặt được mật khẩu mới: " + msg);
      }
      setResetLoading(false);
    }, { force: resetForgotPassword });
  };

  if (!isAdmin) return (
    <div className="page-content">
      <div style={{textAlign:"center",padding:80}}>
        <div style={{fontSize:48,marginBottom:16}}>🚫</div>
        <div style={{fontSize:18,fontWeight:700,color:"#ef4444"}}>Không có quyền truy cập</div>
      </div>
    </div>
  );

  const teacherAccountCount = accounts.length;
  const totalAccountCount = teacherAccountCount + 1;
  const totalTeacherPages = Math.max(1, Math.ceil(teacherAccountCount / ACCOUNTS_PER_PAGE));
  const pageAccounts = accounts.slice((accPage-1)*ACCOUNTS_PER_PAGE, accPage*ACCOUNTS_PER_PAGE);

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div className="page-topbar-title">🔐 Quản Lý Tài Khoản</div>
        <div style={{fontSize:13,color:"#64748b"}}>{loading ? "Đang tải..." : `1 admin + ${teacherAccountCount} giáo viên`}</div>
      </div>

      <div style={{maxWidth:680,margin:"0 auto",padding:"0 28px"}}>

        {/* Form thêm */}
        <div className="form-card">
          <h3>➕ Thêm tài khoản mới</h3>
          <div style={{marginBottom:12}}>
            <label className="form-label">Email đăng nhập</label>
            <input className="form-input" type="email" placeholder="giaovien@example.com"
              value={newEmail} onChange={e=>{setNewEmail(e.target.value);setFormError("");}} />
          </div>
          <div style={{marginBottom:16}}>
            <label className="form-label">Mật khẩu ban đầu</label>
            <div style={{position:"relative"}}>
              <input className="form-input" type={showNewPwd?"text":"password"} placeholder="Tối thiểu 6 ký tự"
                value={newPassword} onChange={e=>{setNewPassword(e.target.value);setFormError("");}}
                onKeyDown={e=>e.key==="Enter"&&handleAdd()} style={{paddingRight:44}} />
              <button type="button" onClick={()=>setShowNewPwd(v=>!v)} style={{
                position:"absolute",right:12,top:"50%",transform:"translateY(-50%)",
                background:"none",border:"none",cursor:"pointer",color:"#9ca3af",fontSize:18,padding:0
              }}>{showNewPwd?"🙈":"👁️"}</button>
            </div>
          </div>
          {formError && <div style={{color:"#ef4444",fontSize:13,marginBottom:10,padding:"7px 12px",background:"#fef2f2",borderRadius:8,border:"1px solid #fecaca"}}>⚠️ {formError}</div>}
          {formSuccess && <div style={{fontSize:13,marginBottom:10,padding:"7px 12px",background:"#f0fdf4",borderRadius:8,border:"1px solid #bbf7d0"}}>{formSuccess}</div>}
          <button className="btn-save" style={{width:"100%",height:44,fontSize:14}} onClick={handleAdd} disabled={adding}>
            {adding ? "⏳ Đang tạo..." : "+ Thêm tài khoản"}
          </button>
        </div>

        {/* Danh sách */}
        <div className="form-card">
          <h3>📋 Danh sách tài khoản ({loading ? "..." : totalAccountCount})</h3>

          {/* Super admin row */}
          <div className="admin-acc-row">
            <div className="admin-acc-info">
              <div className="admin-acc-avatar">A</div>
              <div>
                <div className="admin-acc-email">{SUPER_ADMIN}</div>
                <div className="admin-acc-meta">Super Admin</div>
              </div>
            </div>
            <div className="admin-acc-actions">
              <span style={{fontSize:12,background:"#eff6ff",color:"#3b6ff0",padding:"4px 12px",borderRadius:999,fontWeight:700,border:"1px solid #c7d9ff"}}>Admin</span>
            </div>
          </div>

          {loading ? (
            <div style={{textAlign:"center",padding:30,color:"#94a3b8"}}>Đang tải...</div>
          ) : teacherAccountCount === 0 ? (
            <div style={{textAlign:"center",padding:30,color:"#94a3b8"}}>Chưa có tài khoản giáo viên nào</div>
          ) : (
            <>
              {pageAccounts.map(acc => {
                const avatar = (acc.email || "?")[0].toUpperCase();
                return (
                  <div key={acc.email} className="admin-acc-row">
                    <div className="admin-acc-info">
                      <div className="admin-acc-avatar">{avatar}</div>
                      <div style={{minWidth:0}}>
                        <div className="admin-acc-email">{acc.email}</div>
                        <div className="admin-acc-meta">
                          Thêm bởi {acc.addedBy || "không rõ"} · {acc.addedAt ? new Date(acc.addedAt).toLocaleDateString("vi-VN") : ""}
                          {!acc.uid ? " · Thiếu UID, hãy cấp quyền lại nếu tài khoản không đăng nhập được" : ""}
                        </div>
                      </div>
                    </div>
                    <div className="admin-acc-actions">
                      <button className="admin-btn admin-btn-edit" onClick={() => openPasswordReset(acc)} title="Đặt mật khẩu mới">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 7a4 4 0 1 1-3.2-3.92"/><path d="M14 3h5v5"/><path d="m19 3-8 8"/><path d="M9 14v7"/><path d="M6 18h6"/></svg>
                      </button>
                      <button className="admin-btn admin-btn-del" onClick={() => handleRemove(acc)} title="Gỡ quyền truy cập">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Pagination */}
              {totalTeacherPages > 1 && (
                <div className="stu-pagination" style={{marginTop:12}}>
                  <button className="stu-page-btn" onClick={()=>setAccPage(p=>Math.max(1,p-1))} disabled={accPage===1}>‹ Trước</button>
                  {Array.from({length:totalTeacherPages},(_,i)=>i+1).map(p=>(
                    <button key={p} className={"stu-page-btn"+(p===accPage?" active":"")} onClick={()=>setAccPage(p)}>{p}</button>
                  ))}
                  <button className="stu-page-btn" onClick={()=>setAccPage(p=>Math.min(totalTeacherPages,p+1))} disabled={accPage===totalTeacherPages}>Sau ›</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {passwordTarget && (
        <div className="modal-overlay" onClick={closePasswordReset}>
          <div className="modal-dialog" onClick={e=>e.stopPropagation()}>
            <div className="modal-dialog-header">🔑 Đặt mật khẩu mới</div>
            <div className="modal-dialog-body">
              <div style={{textAlign:"center",marginBottom:18}}>
                <div style={{fontSize:36,marginBottom:8}}>🔐</div>
                <div style={{fontSize:14,color:"#374151",fontWeight:700}}>{passwordTarget.email}</div>
              </div>
              <label style={{
                display:"flex",alignItems:"center",gap:10,marginBottom:12,
                padding:"10px 12px",border:"1px solid #dbe6ff",borderRadius:10,
                background:resetForgotPassword?"#eef4ff":"#f8faff",cursor:"pointer",
                color:"#374151",fontSize:13,fontWeight:700
              }}>
                <input type="checkbox"
                  checked={resetForgotPassword}
                  onChange={e=>{
                    setResetForgotPassword(e.target.checked);
                    setResetCurrentPassword("");
                    setResetError("");
                  }}
                  style={{width:16,height:16,accentColor:"#4338ca"}} />
                <span>Quên mật khẩu hiện tại</span>
              </label>
              {!resetForgotPassword ? (
                <>
                  <label className="form-label">Mật khẩu hiện tại</label>
                  <input className="form-input" type={showResetPwd?"text":"password"} autoFocus
                    placeholder="Bỏ trống nếu tài khoản được tạo trong hệ thống"
                    value={resetCurrentPassword}
                    onChange={e=>{setResetCurrentPassword(e.target.value);setResetError("");}}
                    onKeyDown={e=>e.key==="Enter"&&handleSetPassword()}
                    style={{marginBottom:12,borderColor:resetError?"#ef4444":undefined}} />
                </>
              ) : (
                null
              )}
              <label className="form-label">Mật khẩu mới</label>
              <div style={{position:"relative",marginBottom:12}}>
                <input className="form-input" type={showResetPwd?"text":"password"} autoFocus={resetForgotPassword}
                  placeholder="Tối thiểu 6 ký tự"
                  value={resetPassword}
                  onChange={e=>{setResetPassword(e.target.value);setResetError("");}}
                  onKeyDown={e=>e.key==="Enter"&&handleSetPassword()}
                  style={{paddingRight:44,borderColor:resetError?"#ef4444":undefined}} />
                <button type="button" onClick={()=>setShowResetPwd(v=>!v)} style={{
                  position:"absolute",right:12,top:"50%",transform:"translateY(-50%)",
                  background:"none",border:"none",cursor:"pointer",color:"#9ca3af",fontSize:18,padding:0
                }}>{showResetPwd?"🙈":"👁️"}</button>
              </div>
              <label className="form-label">Nhập lại mật khẩu mới</label>
              <input className="form-input" type={showResetPwd?"text":"password"}
                placeholder="Nhập lại để xác nhận"
                value={resetPasswordConfirm}
                onChange={e=>{setResetPasswordConfirm(e.target.value);setResetError("");}}
                onKeyDown={e=>e.key==="Enter"&&handleSetPassword()}
                style={{borderColor:resetError?"#ef4444":undefined}} />
              {resetError && <div style={{color:"#ef4444",fontSize:13,marginTop:8,fontWeight:600}}>❌ {resetError}</div>}
            </div>
            <div className="modal-dialog-footer">
              <button className="btn-cancel" onClick={closePasswordReset} disabled={resetLoading}>Huỷ</button>
              <button className="btn-save" onClick={handleSetPassword} disabled={resetLoading}>
                {resetLoading ? "Đang cập nhật..." : "Đặt mật khẩu"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── AUTH GATE MODAL ── */}
      {authGate && (
        <div className="modal-overlay" onClick={()=>{setAuthGate(null);setAuthPwd("");setAuthErr("");}}>
          <div className="modal-dialog" onClick={e=>e.stopPropagation()}>
            <div className="modal-dialog-header">🔑 Xác minh danh tính</div>
            <div className="modal-dialog-body">
              <div style={{textAlign:"center",marginBottom:18}}>
                <div style={{fontSize:36,marginBottom:8}}>🔐</div>
                <div style={{fontSize:14,color:"#374151",fontWeight:600}}>{authGate.title}</div>
                <div style={{fontSize:12,color:"#94a3b8",marginTop:4}}>Nhập mật khẩu tài khoản admin để tiếp tục</div>
              </div>
              <label className="form-label">Mật khẩu Admin</label>
              <input className="form-input" type="password" autoFocus
                placeholder="Nhập mật khẩu đăng nhập của bạn"
                value={authPwd}
                onChange={e=>{setAuthPwd(e.target.value);setAuthErr("");}}
                onKeyDown={e=>e.key==="Enter"&&handleAuthSubmit()}
                style={{borderColor:authErr?"#ef4444":undefined}} />
              {authErr && <div style={{color:"#ef4444",fontSize:13,marginTop:6,fontWeight:600}}>❌ {authErr}</div>}
            </div>
            <div className="modal-dialog-footer">
              <button className="btn-cancel" onClick={()=>{setAuthGate(null);setAuthPwd("");setAuthErr("");}}>Huỷ</button>
              <button className="btn-save" onClick={handleAuthSubmit} disabled={authLoading}>
                {authLoading ? "Đang kiểm tra..." : "Xác nhận"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
