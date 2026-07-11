// DOCUMENTS PAGE
// ─────────────────────────────────────────────────────────────────

function DocumentsPage({ documents, setDocuments, user, passcodeUnlocked, setPasscodeUnlocked }) {
  const [mode, setMode] = useState("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [fileData, setFileData] = useState(null);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const fileRef = useRef(null);
  const isOwner = isOwnerUser(user);

  const MAX_FILE_BYTES = 700 * 1024;

  const formatBytes = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };

  const resetForm = () => {
    setTitle("");
    setUrl("");
    setFileData(null);
    setError("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    setError("");
    setFileData(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("File quá lớn. Với file trên 700KB, hãy tải lên Google Drive rồi nhập link tài liệu.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      setFileData({
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        dataUrl: ev.target.result
      });
      if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
    };
    reader.onerror = () => setError("Không đọc được file này.");
    reader.readAsDataURL(file);
  };

  const normalizeUrl = (value) => {
    const raw = value.trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    return `https://${raw}`;
  };

  const handleSave = () => {
    const name = title.trim();
    if (!name) { setError("Nhập tên tài liệu trước khi lưu."); return; }
    if (mode === "link" && !url.trim()) { setError("Nhập link tài liệu trước khi lưu."); return; }
    if (mode === "file" && !fileData) { setError("Chọn file tài liệu trước khi lưu."); return; }

    const doc = {
      id: Date.now().toString(),
      title: name,
      kind: mode,
      url: mode === "link" ? normalizeUrl(url) : "",
      fileName: mode === "file" ? fileData.name : "",
      fileType: mode === "file" ? fileData.type : "",
      fileSize: mode === "file" ? fileData.size : 0,
      dataUrl: mode === "file" ? fileData.dataUrl : "",
      createdAt: new Date().toISOString()
    };
    setDocuments(prev => [doc, ...(prev || [])]);
    resetForm();
  };

  const requestDelete = (doc) => {
    setPendingDelete(doc);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const trashItem = makeTrashItem("document", `Tài liệu: ${pendingDelete.title}`, pendingDelete, user, { sourceId: pendingDelete.id });
    try {
      await addTrashItem(trashItem);
    } catch (err) {
      console.error("Trash save failed:", err);
      alert("Không lưu được tài liệu vào thùng rác. Vui lòng kiểm tra mạng/Firebase rules.");
      return;
    }
    setDocuments(prev => (prev || []).filter(doc => doc.id !== pendingDelete.id));
    setPendingDelete(null);
  };

  const openDocument = (doc) => {
    if (doc.kind === "file") {
      if (!doc.dataUrl) return;
      const a = document.createElement("a");
      a.href = doc.dataUrl;
      a.download = doc.fileName || `${doc.title || "tai-lieu"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    if (doc.url) window.open(doc.url, "_blank", "noopener,noreferrer");
  };

  const sortedDocs = useMemo(
    () => [...(documents || [])].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))),
    [documents]
  );
  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedDocs;
    return sortedDocs.filter(doc => String(doc.title || "").toLowerCase().includes(q));
  }, [sortedDocs, searchQuery]);

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div>
          <div className="page-topbar-title">
            <Icon name="file-text" size={22}/> Tài Liệu
          </div>
          <div style={{fontSize:13, color:'#64748b', marginTop:5, fontWeight:600}}>
            {isOwner ? "Lưu tài liệu một lần, sau đó chọn lại trong hồ sơ học sinh." : "Chọn tài liệu để mở link hoặc tải file được chia sẻ."}
          </div>
        </div>
      </div>

      <div className="search-bar-wrap">
        <span className="search-icon"><Icon name="search" size={16}/></span>
        <input
          className="search-input"
          value={searchQuery}
          placeholder="Tìm tên tài liệu..."
          onChange={e => setSearchQuery(e.target.value)}
        />
      </div>

      {!isOwner ? (
        <div className="table-section">
          <div className="table-header-row">
            <div className="table-title">Danh sách tài liệu ({filteredDocs.length})</div>
          </div>
          <div className="table-wrap">
            <table className="students-table">
              <thead>
                <tr>
                  <th>TÊN TÀI LIỆU</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td className="center" style={{padding:26, color:'#94a3b8'}}>
                      {sortedDocs.length === 0 ? "Chưa có tài liệu nào" : "Không tìm thấy tài liệu"}
                    </td>
                  </tr>
                ) : filteredDocs.map(doc => (
                  <tr key={doc.id} className="student-row" onClick={() => openDocument(doc)} style={{cursor:'pointer'}}>
                    <td className="name-cell">
                      <span>{doc.title}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <div className="documents-layout">
        <div className="form-card" style={{margin:0}}>
          <h3>Thêm tài liệu</h3>
          <div style={{display:'flex', gap:8, marginBottom:14}}>
            <button type="button" onClick={() => { setMode("link"); setError(""); }}
              style={{flex:1, padding:'9px 10px', borderRadius:8, border:'1.5px solid', borderColor:mode==="link"?'#4f7fff':'#dbe4f0', background:mode==="link"?'#eff6ff':'#fff', color:mode==="link"?'#1d4ed8':'#475569', fontWeight:800, cursor:'pointer'}}>
              Link
            </button>
            <button type="button" onClick={() => { setMode("file"); setError(""); }}
              style={{flex:1, padding:'9px 10px', borderRadius:8, border:'1.5px solid', borderColor:mode==="file"?'#4f7fff':'#dbe4f0', background:mode==="file"?'#eff6ff':'#fff', color:mode==="file"?'#1d4ed8':'#475569', fontWeight:800, cursor:'pointer'}}>
              Upload file
            </button>
          </div>

          <label className="form-label">Tên tài liệu</label>
          <input className="form-input" value={title} placeholder="VD: Starter Unit 1, Phiếu bài tập..."
            onChange={e => setTitle(e.target.value)} />

          {mode === "link" ? (
            <>
              <label className="form-label" style={{marginTop:12}}>Link tài liệu</label>
              <input className="form-input" value={url} placeholder="https://drive.google.com/..."
                onChange={e => setUrl(e.target.value)} />
            </>
          ) : (
            <>
              <label className="form-label" style={{marginTop:12}}>File tài liệu</label>
              <input ref={fileRef} className="form-input" type="file" onChange={handleFileChange} style={{padding:10}} />
              <div style={{fontSize:12, color:'#64748b', marginTop:6}}>
                File tối đa 700KB. File lớn nên dùng link Google Drive/OneDrive.
              </div>
              {fileData && (
                <div style={{marginTop:8, padding:'8px 10px', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:8, fontSize:13, color:'#334155'}}>
                  {fileData.name} · {formatBytes(fileData.size)}
                </div>
              )}
            </>
          )}

          {error && <div style={{marginTop:12, color:'#ef4444', background:'#fef2f2', border:'1px solid #fecaca', borderRadius:8, padding:'8px 10px', fontSize:13, fontWeight:700}}>{error}</div>}

          <button className="btn-save" style={{width:'100%', marginTop:16}} onClick={handleSave}>
            + Lưu tài liệu
          </button>
        </div>

        <div className="table-section" style={{margin:0}}>
          <div className="table-header-row">
            <div className="table-title">Kho tài liệu ({filteredDocs.length}/{sortedDocs.length})</div>
          </div>
          <div className="table-wrap">
            <table className="students-table">
              <thead>
                <tr>
                  <th>TÊN TÀI LIỆU</th>
                  <th className="center">LOẠI</th>
                  <th>THÔNG TIN</th>
                  <th className="center">THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.length === 0 ? (
                  <tr><td colSpan="4" className="center" style={{padding:26, color:'#94a3b8'}}>{sortedDocs.length === 0 ? "Chưa có tài liệu nào" : "Không tìm thấy tài liệu"}</td></tr>
                ) : filteredDocs.map(doc => (
                  <tr key={doc.id} className="student-row" style={{cursor:'default'}}>
                    <td className="name-cell">
                      <span>{doc.title}</span>
                      <div style={{fontSize:11, color:'#94a3b8', marginTop:4}}>
                        {doc.createdAt ? new Date(doc.createdAt).toLocaleDateString("vi-VN") : ""}
                      </div>
                    </td>
                    <td className="center">
                      <span style={{fontSize:12, fontWeight:800, color:doc.kind==="file"?'#7c3aed':'#1d4ed8', background:doc.kind==="file"?'#f5f3ff':'#eff6ff', border:'1px solid', borderColor:doc.kind==="file"?'#ddd6fe':'#bfdbfe', borderRadius:999, padding:'3px 9px'}}>
                        {doc.kind === "file" ? "File" : "Link"}
                      </span>
                    </td>
                    <td style={{fontSize:13, color:'#475569'}}>
                      {doc.kind === "file" ? `${doc.fileName || "File"} · ${formatBytes(doc.fileSize)}` : doc.url}
                    </td>
                    <td className="center">
                      <div className="action-btn-group">
                        <button className="action-btn edit" title="Mở tài liệu" onClick={() => openDocument(doc)}>
                          <Icon name="file-text" size={16}/>
                        </button>
                        <button className="action-btn delete" title="Xóa tài liệu" onClick={() => requestDelete(doc)}>
                          <Icon name="trash" size={16}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}
      {pendingDelete && (
        <PasscodeGate
          title="Xóa tài liệu"
          message={`Chuyển tài liệu "${pendingDelete.title}" vào thùng rác? Học sinh đã chọn tài liệu này sẽ tạm thời không mở được cho đến khi khôi phục.`}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
          userUid={user && user.uid}
          passcodeUnlocked={passcodeUnlocked}
          setPasscodeUnlocked={setPasscodeUnlocked}
        />
      )}
    </div>
  );
}
