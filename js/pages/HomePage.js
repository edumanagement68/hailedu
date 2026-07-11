// HOMEPAGE
// ─────────────────────────────────────────────────────────────────

function HomePage({ onNavigate, isOwner, profile = DEFAULT_PROFILE }) {
  const logoSrc = profile.logoDataUrl || "images/logo2.png";
  return (
    <div className="home-page">
      {/* Hero */}
      <div className="home-hero">
        <div className="home-hero-icon">
          <img src={logoSrc} alt="Logo" style={{maxWidth:340, height:"auto"}} onError={e=>{e.target.style.display="none";}} />
        </div>

      </div>

      {/* Cards */}
      <div className="home-cards">
        {isOwner && (
          <button className="home-card hc-card-blue" onClick={() => onNavigate("overview")}>
            <div className="home-card-icon hc-blue">
              <Icon name="database" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Tổng Quan</div>
              <div className="home-card-desc">Xem số liệu và biểu đồ doanh thu</div>
            </div>
          </button>
        )}

        <button className="home-card hc-card-blue" onClick={() => onNavigate("attendance")}>
          <div className="home-card-icon hc-blue">
            <Icon name="notebook" size={30} />
          </div>
          <div className="home-card-body">
            <div className="home-card-title">Điểm Danh</div>
            <div className="home-card-desc">Quản lý lớp, điểm danh theo buổi học</div>
          </div>
        </button>

        {isOwner && (
          <button className="home-card hc-card-green" onClick={() => onNavigate("tuition")}>
            <div className="home-card-icon hc-pink">
              <Icon name="money" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Học Phí</div>
              <div className="home-card-desc">Tính toán và theo dõi học phí theo tháng</div>
            </div>
          </button>
        )}

        {isOwner && (
          <button className="home-card hc-card-orange" onClick={() => onNavigate("registrations")}>
            <div className="home-card-icon hc-orange">
              <Icon name="user-plus" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Đăng Ký Mới</div>
              <div className="home-card-desc">Duyệt học sinh từ Google Form</div>
            </div>
          </button>
        )}

        {isOwner && (
          <button className="home-card hc-card-purple" onClick={() => onNavigate("students")}>
            <div className="home-card-icon hc-purple">
              <Icon name="users" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Danh Sách Học Sinh</div>
              <div className="home-card-desc">Quản lý thông tin học sinh theo lớp</div>
            </div>
          </button>
        )}

        <button className="home-card hc-card-amber" onClick={() => onNavigate("timetable")}>
            <div className="home-card-icon hc-green">
              <Icon name="calendar" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Thời Khóa Biểu</div>
              <div className="home-card-desc">Sắp xếp lịch học theo tuần</div>
            </div>
        </button>

        <button className="home-card hc-card-rose" onClick={() => onNavigate("birthdays")}>
            <div className="home-card-icon hc-rose">
              <Icon name="gift" size={30} />
            </div>
            <div className="home-card-body">
              <div className="home-card-title">Sinh Nhật</div>
              <div className="home-card-desc">Theo dõi học sinh sắp tới sinh nhật</div>
            </div>
        </button>

        <button className="home-card hc-card-cyan" onClick={() => onNavigate("documents")}>
          <div className="home-card-icon hc-cyan">
            <Icon name="file-text" size={30} />
          </div>
          <div className="home-card-body">
            <div className="home-card-title">Tài Liệu</div>
            <div className="home-card-desc">{isOwner ? "Upload file hoặc lưu link tài liệu" : "Xem và tải tài liệu học tập"}</div>
          </div>
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
