// BIRTHDAY PAGE
// ─────────────────────────────────────────────────────────────────

function BirthdayPage({ classes }) {
  const [rangeDays, setRangeDays] = useState(30);
  const [query, setQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const parseBirthDate = (value) => {
    const normalized = normalizeDateValue(value);
    const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
    return { year, month, day, normalized };
  };

  const getBirthdayInfo = (student) => {
    const birth = parseBirthDate(student.birthDate);
    if (!birth) return null;
    let next = new Date(today.getFullYear(), birth.month, birth.day);
    if (next < today) next = new Date(today.getFullYear() + 1, birth.month, birth.day);
    const daysUntil = Math.round((next - today) / 86400000);
    return {
      birthDate: birth.normalized,
      nextDate: next,
      daysUntil,
      turningAge: next.getFullYear() - birth.year,
      month: birth.month + 1,
      day: birth.day
    };
  };

  const allStudents = useMemo(() => {
    const result = [];
    classes.forEach(cls => {
      (cls.students || []).forEach(student => {
        const info = getBirthdayInfo(student);
        const isActive = !student.inactive;
        result.push({
          ...student,
          classId: cls.id,
          className: cls.name,
          birthdayInfo: info,
          isActive
        });
      });
    });
    return result;
  }, [classes, today]);

  const studentsWithBirthday = useMemo(
    () => allStudents.filter(s => s.birthdayInfo && (!activeOnly || s.isActive)),
    [allStudents, activeOnly]
  );

  const upcomingStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return studentsWithBirthday
      .filter(s => s.birthdayInfo.daysUntil <= rangeDays)
      .filter(s => !q || s.name.toLowerCase().includes(q) || (s.className || "").toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.birthdayInfo.daysUntil !== b.birthdayInfo.daysUntil) return a.birthdayInfo.daysUntil - b.birthdayInfo.daysUntil;
        return a.name.localeCompare(b.name, "vi");
      });
  }, [studentsWithBirthday, rangeDays, query]);

  const birthdaysThisMonth = useMemo(() => {
    const currentMonth = today.getMonth() + 1;
    return studentsWithBirthday
      .filter(s => s.birthdayInfo.month === currentMonth)
      .sort((a, b) => a.birthdayInfo.day - b.birthdayInfo.day || a.name.localeCompare(b.name, "vi"));
  }, [studentsWithBirthday, today]);

  const missingCount = allStudents.filter(s => !s.birthdayInfo && (!activeOnly || s.isActive)).length;
  const nextSevenCount = studentsWithBirthday.filter(s => s.birthdayInfo.daysUntil <= 7).length;
  const todayCount = studentsWithBirthday.filter(s => s.birthdayInfo.daysUntil === 0).length;

  const birthdayLabel = (days) => {
    if (days === 0) return "Hôm nay";
    if (days === 1) return "Ngày mai";
    return `${days} ngày nữa`;
  };

  const dateLabel = (date) => date.toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" });

  return (
    <div className="page-content">
      <div className="page-topbar">
        <div>
          <div className="page-topbar-title">
            <Icon name="gift" size={22}/> Sinh Nhật
          </div>
          <div style={{fontSize:13, color:'#64748b', marginTop:5, fontWeight:600}}>
            Theo dõi học sinh sắp tới sinh nhật.
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard icon={<Icon name="gift" />} iconBg="#ffe4e6" label="Hôm nay" value={todayCount} sub="học sinh sinh nhật" />
        <StatCard icon={<Icon name="calendar" />} iconBg="#dbeafe" label="7 ngày tới" value={nextSevenCount} sub="cần chuẩn bị" />
        <StatCard icon={<Icon name="users" />} iconBg="#dcfce7" label="Có ngày sinh" value={studentsWithBirthday.length} sub={activeOnly ? "học sinh đang học" : "tất cả học sinh"} />
        <StatCard icon={<Icon name="database" />} iconBg="#fef3c7" label="Thiếu ngày sinh" value={missingCount} sub="nên bổ sung hồ sơ" />
      </div>

      <div style={{padding:'0 28px 16px', display:'flex', gap:12, alignItems:'center', flexWrap:'wrap'}}>
        <div className="search-bar-wrap" style={{margin:0, flex:'1 1 280px', maxWidth:420}}>
          <div className="search-icon"><Icon name="search" size={18}/></div>
          <input
            className="search-input"
            placeholder="Tìm học sinh hoặc lớp..."
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <select className="form-input" style={{width:150}} value={rangeDays} onChange={e => setRangeDays(Number(e.target.value))}>
          <option value={7}>7 ngày tới</option>
          <option value={30}>30 ngày tới</option>
          <option value={60}>60 ngày tới</option>
          <option value={90}>90 ngày tới</option>
          <option value={366}>Cả năm</option>
        </select>
        <label style={{display:'flex', alignItems:'center', gap:8, fontSize:13, color:'#475569', fontWeight:700, cursor:'pointer'}}>
          <input
            type="checkbox"
            checked={activeOnly}
            onChange={e => setActiveOnly(e.target.checked)}
            style={{width:16, height:16, accentColor:'#f43f5e'}}
          />
          Chỉ học sinh đang học
        </label>
      </div>

      <div className="table-section">
        <div className="table-header-row">
          <div className="table-title">Sắp sinh nhật trong {rangeDays === 366 ? "năm nay" : `${rangeDays} ngày tới`}</div>
        </div>
        <div className="table-wrap">
          <table className="students-table">
            <thead>
              <tr>
                <th className="center">STT</th>
                <th>HỌC SINH</th>
                <th>LỚP</th>
                <th className="center">NGÀY SINH</th>
                <th className="center">SẮP TỚI</th>
                <th className="center">TUỔI</th>
                <th>LIÊN HỆ</th>
              </tr>
            </thead>
            <tbody>
              {upcomingStudents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="center" style={{padding:28, color:'#94a3b8'}}>
                    Không có sinh nhật phù hợp với bộ lọc hiện tại
                  </td>
                </tr>
              ) : upcomingStudents.map((student, idx) => {
                const info = student.birthdayInfo;
                const isToday = info.daysUntil === 0;
                const isSoon = info.daysUntil > 0 && info.daysUntil <= 7;
                return (
                  <tr key={`${student.classId}-${student.id}`} className="student-row" style={{cursor:'default'}}>
                    <td className="center stt-cell">{idx + 1}</td>
                    <td className="name-cell">
                      <span>{student.name}</span>
                      <div style={{marginTop:4, display:'flex', gap:6, flexWrap:'wrap'}}>
                        {student.gender && <span style={{fontSize:11, color:'#475569', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:4, padding:'1px 6px'}}>{student.gender}</span>}
                        {!student.isActive && <span style={{fontSize:11, color:'#ef4444', background:'#fef2f2', border:'1px solid #fecaca', borderRadius:4, padding:'1px 6px'}}>Đã nghỉ</span>}
                      </div>
                    </td>
                    <td>{student.className}</td>
                    <td className="center">{displayDate(info.birthDate)}</td>
                    <td className="center">
                      <span style={{
                        display:'inline-flex', alignItems:'center', justifyContent:'center',
                        minWidth:86, padding:'3px 9px', borderRadius:999,
                        background: isToday ? '#ffe4e6' : isSoon ? '#fff7ed' : '#eff6ff',
                        color: isToday ? '#be123c' : isSoon ? '#c2410c' : '#1d4ed8',
                        border: `1px solid ${isToday ? '#fecdd3' : isSoon ? '#fed7aa' : '#bfdbfe'}`,
                        fontSize:12, fontWeight:800
                      }}>
                        {birthdayLabel(info.daysUntil)}
                      </span>
                      <div style={{fontSize:11, color:'#94a3b8', marginTop:3}}>{dateLabel(info.nextDate)}</div>
                    </td>
                    <td className="center" style={{fontWeight:700}}>{info.turningAge}</td>
                    <td>
                      {student.parentPhone
                        ? <a href={`tel:${student.parentPhone}`} style={{color:'#2563eb', textDecoration:'none', fontWeight:700}}>{student.parentPhone}</a>
                        : <span style={{color:'#cbd5e1', fontStyle:'italic'}}>Chưa có</span>}
                      {student.parentName && <div style={{fontSize:11, color:'#64748b', marginTop:3}}>{student.parentName}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{margin:'18px 28px 0', background:'#fff', border:'1.5px solid #e2e8f0', borderRadius:14, padding:'18px 20px', boxShadow:'0 4px 14px rgba(15,23,42,0.04)'}}>
        <div style={{display:'flex', alignItems:'center', gap:8, fontWeight:800, color:'#0f172a', marginBottom:12}}>
          <Icon name="calendar" size={18}/> Sinh nhật trong tháng này
        </div>
        {birthdaysThisMonth.length === 0 ? (
          <div style={{fontSize:13, color:'#94a3b8'}}>Tháng này chưa có học sinh nào có ngày sinh.</div>
        ) : (
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(220px, 1fr))', gap:10}}>
            {birthdaysThisMonth.map(student => (
              <div key={`month-${student.classId}-${student.id}`} style={{border:'1px solid #e2e8f0', borderRadius:10, padding:'10px 12px', background:'#f8fafc'}}>
                <div style={{fontWeight:800, color:'#0f172a', fontSize:13}}>{student.name}</div>
                <div style={{fontSize:12, color:'#64748b', marginTop:3}}>
                  {String(student.birthdayInfo.day).padStart(2, "0")}/{String(student.birthdayInfo.month).padStart(2, "0")} · {student.className}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
