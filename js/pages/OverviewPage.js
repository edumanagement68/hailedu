// OVERVIEW PAGE
// ─────────────────────────────────────────────────────────────────

function OverviewPage({ classes = [], documents = [], user }) {
  const [registrationCounts, setRegistrationCounts] = useState({ all: 0, pending: 0, approved: 0, rejected: 0 });

  useEffect(() => {
    const unsubscribe = subscribeRegistrations(
      data => {
        const next = (data || []).reduce((acc, reg) => {
          const status = reg.status || "pending";
          acc[status] = (acc[status] || 0) + 1;
          acc.all += 1;
          return acc;
        }, { all: 0, pending: 0, approved: 0, rejected: 0 });
        setRegistrationCounts(next);
      },
      () => setRegistrationCounts({ all: 0, pending: 0, approved: 0, rejected: 0 })
    );
    return () => unsubscribe && unsubscribe();
  }, [user?.uid]);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const moneyShort = value => {
    const n = Number(value || 0);
    if (n >= 1000000000) return `${(n / 1000000000).toFixed(n >= 10000000000 ? 0 : 1)} tỷ`;
    if (n >= 1000000) return `${(n / 1000000).toFixed(n >= 10000000 ? 0 : 1)} tr`;
    if (n >= 1000) return `${Math.round(n / 1000)}k`;
    return fmt(n);
  };

  const getMonthKey = value => {
    const normalized = normalizeDateValue(value || "");
    const match = normalized.match(/^(\d{4})-(\d{2})-/);
    if (!match) return null;
    const month = Number(match[2]);
    return {
      key: `${match[1]}-${match[2]}`,
      year: Number(match[1]),
      month,
      label: `T${month}/${match[1]}`
    };
  };

  const overview = useMemo(() => {
    const monthlyMap = {};
    const classMap = {};

    let totalStudents = 0;
    let activeStudents = 0;
    let endedStudents = 0;
    let kemStudents = 0;
    let maleStudents = 0;
    let femaleStudents = 0;
    let sessionCount = 0;
    let presentMain = 0;
    let presentKem = 0;
    let totalRevenue = 0;
    let currentMonthRevenue = 0;
    let ageTotal = 0;
    let ageCount = 0;

    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth() + 1;

    const ensureMonth = parts => {
      if (!parts) return null;
      if (!monthlyMap[parts.key]) {
        monthlyMap[parts.key] = { key: parts.key, label: parts.label, year: parts.year, month: parts.month, revenue: 0, attendance: 0 };
      }
      return monthlyMap[parts.key];
    };

    const addRevenue = (classStats, session, amount) => {
      const value = Number(amount || 0);
      const parts = getMonthKey(session.date);
      const monthStats = ensureMonth(parts);
      totalRevenue += value;
      classStats.revenue += value;
      classStats.attendance += 1;
      if (monthStats) {
        monthStats.revenue += value;
        monthStats.attendance += 1;
      }
      if (parts && parts.year === currentYear && parts.month === currentMonth) {
        currentMonthRevenue += value;
        classStats.currentMonthRevenue += value;
      }
    };

    (classes || []).forEach(cls => {
      const students = cls.students || [];
      const studentMap = {};
      const classStats = {
        id: cls.id,
        name: cls.name || "Chưa đặt tên",
        students: students.length,
        activeStudents: 0,
        sessions: (cls.sessions || []).length,
        attendance: 0,
        revenue: 0,
        currentMonthRevenue: 0
      };
      classMap[cls.id] = classStats;

      students.forEach(student => {
        studentMap[student.id] = student;
        const isActiveStudent = !student.inactive && (student.status || "active") !== "ended";
        totalStudents += 1;
        if (isActiveStudent) {
          activeStudents += 1;
          classStats.activeStudents += 1;
        } else {
          endedStudents += 1;
        }

        if (isActiveStudent) {
          if (student.hasKem) kemStudents += 1;

          const gender = normalizeGender(student.gender || "");
          if (gender === "Nam") maleStudents += 1;
          else if (gender === "Nữ") femaleStudents += 1;

          const age = calcAgeFromBirthDate(student.birthDate || "", today);
          if (age !== "" && Number.isFinite(Number(age))) {
            ageTotal += Number(age);
            ageCount += 1;
          }
        }
      });

      (cls.sessions || []).forEach(session => {
        sessionCount += 1;

        (session.attendance || []).forEach(studentId => {
          const student = studentMap[studentId];
          if (!student) return;
          presentMain += 1;
          addRevenue(classStats, session, student.pricePerSession || 0);
        });

        (session.attendanceKem || []).forEach(studentId => {
          const student = studentMap[studentId];
          if (!student) return;
          presentKem += 1;
          addRevenue(classStats, session, student.kemPrice || 0);
        });
      });
    });

    const monthlyRevenue = Object.values(monthlyMap)
      .sort((a, b) => a.key.localeCompare(b.key));
    const recentMonthlyRevenue = monthlyRevenue.slice(-12);
    const classRevenue = Object.values(classMap)
      .sort((a, b) => b.currentMonthRevenue - a.currentMonthRevenue || a.name.localeCompare(b.name, "vi"));
    const presentTotal = presentMain + presentKem;
    const averageAge = ageCount > 0 ? ageTotal / ageCount : 0;

    return {
      classCount: (classes || []).length,
      totalStudents,
      maleStudents,
      femaleStudents,
      activeStudents,
      endedStudents,
      kemStudents,
      sessionCount,
      presentMain,
      presentKem,
      presentTotal,
      totalRevenue,
      currentMonthRevenue,
      averageAge,
      ageCount,
      documentCount: (documents || []).length,
      monthlyRevenue,
      recentMonthlyRevenue,
      classRevenue
    };
  }, [classes, documents, today]);

  const maxMonthlyRevenue = Math.max(...overview.recentMonthlyRevenue.map(item => item.revenue), 0);
  const maxClassRevenue = Math.max(...overview.classRevenue.map(item => item.currentMonthRevenue), 0);

  const percentOf = (value, max) => max > 0 ? Math.max(2, Math.round(Number(value || 0) / max * 100)) : 0;

  const statCards = [
    { label: "Doanh thu tháng này", value: `${fmt(overview.currentMonthRevenue)}đ`, tone: "blue", icon: "calendar" },
    { label: "Học sinh đang học", value: overview.activeStudents, tone: "purple", icon: "users" },
    { label: "Độ tuổi TB", value: overview.ageCount ? overview.averageAge.toFixed(1) : "-", tone: "rose", icon: "gift" },
    { label: "Nam / Nữ", value: `${overview.maleStudents} / ${overview.femaleStudents}`, tone: "cyan", icon: "users" },
    { label: "Đăng ký chờ", value: registrationCounts.pending, tone: "orange", icon: "user-plus" },
    { label: "Tài liệu", value: overview.documentCount, tone: "amber", icon: "file-text" },
    { label: "Lớp học", value: overview.classCount, tone: "blue", icon: "school" }
  ];

  return (
    <div className="page-content overview-page">
      <div className="page-topbar">
        <div className="page-topbar-title">Tổng Quan</div>
      </div>

      <div className="overview-stat-grid">
        {statCards.map(card => (
          <div className={`overview-stat-card tone-${card.tone}`} key={card.label}>
            <div className="overview-stat-icon"><Icon name={card.icon} size={22} /></div>
            <div className="overview-stat-body">
              <div className="overview-stat-label">{card.label}</div>
              <div className="overview-stat-value">{card.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="overview-chart-grid">
        <section className="overview-chart-panel">
          <div className="overview-chart-head">
            <div>
              <div className="overview-chart-title">Doanh thu hàng tháng</div>
              <div className="overview-chart-sub">12 tháng gần nhất có dữ liệu</div>
            </div>
          </div>
          <div className="overview-chart-list">
            {overview.recentMonthlyRevenue.length === 0 ? (
              <div className="overview-empty">Chưa có dữ liệu doanh thu</div>
            ) : overview.recentMonthlyRevenue.map(item => (
              <div className="overview-bar-row" key={item.key}>
                <div className="overview-bar-label">{item.label}</div>
                <div className="overview-bar-track">
                  <div className="overview-bar-fill monthly" style={{width:`${percentOf(item.revenue, maxMonthlyRevenue)}%`}} />
                </div>
                <div className="overview-bar-value">{moneyShort(item.revenue)}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="overview-chart-panel">
          <div className="overview-chart-head">
            <div>
              <div className="overview-chart-title">Doanh thu từng lớp</div>
              <div className="overview-chart-sub">Tháng {today.getMonth() + 1}/{today.getFullYear()}</div>
            </div>
          </div>
          <div className="overview-chart-list">
            {overview.classRevenue.length === 0 ? (
              <div className="overview-empty">Chưa có lớp học</div>
            ) : overview.classRevenue.map(item => (
              <div className="overview-bar-row" key={item.id}>
                <div className="overview-bar-label">{item.name}</div>
                <div className="overview-bar-track">
                  <div className="overview-bar-fill class" style={{width:`${percentOf(item.currentMonthRevenue, maxClassRevenue)}%`}} />
                </div>
                <div className="overview-bar-value">{moneyShort(item.currentMonthRevenue)}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
