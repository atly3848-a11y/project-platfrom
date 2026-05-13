// ======================
// NAVBAR.JS
// ======================

// جلب المستخدم من localStorage
function getUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

// تسجيل خروج
function logout() {
  localStorage.removeItem("user");
  window.location.href = "home.html";
}

// رسم النافبار
function renderNavbar() {
  const nav = document.getElementById("navbar");
  if (!nav) return;

  const user = getUser();

  // ===== إذا مو مسجل =====
  if (!user) {
    nav.innerHTML = `
      <div class="nav-card">
        <div class="nav-inner">
          <div class="nav-left">
           <div class="logo">
  <div class="logo-icon">
    <span>AP</span>
  </div>
  <span>Academic Platform</span>
</div>

          <div class="nav-right">
            <a class="nav-btn" href="login.html">تسجيل الدخول</a>
            <a class="nav-btn primary" href="signup.html">إنشاء حساب</a>
          </div>
        </div>
      </div>
    `;
    return;
  }

  // ===== إذا مسجل =====
  nav.innerHTML = `
    <div class="nav-card">
      <div class="nav-inner">

        <div class="nav-left">
          <div class="logo">
  <div class="logo-icon">
    <span>AP</span>
  </div>
  <span>Academic Platform</span>
</div>

          <div class="user-badge">
            <span class="user-badge-icon">
              <svg viewBox="0 0 24 24">
                <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v1h20v-1c0-3.33-6.67-5-10-5z"/>
              </svg>
            </span>
            <span>
              ${user.name}
              ${user.is_admin == 1 ? `<span class="admin-badge">(Admin)</span>` : ""}
            </span>
          </div>
        </div>

        <div class="nav-right">
          <a class="nav-btn" href="home.html">الرئيسية</a>
          <a class="nav-btn" href="questions.html">الأسئلة</a>
          <a class="nav-btn" href="index.html">إضافة سؤال</a>
          <a class="nav-btn" href="profile.html">ملفي الشخصي</a>
          <div class="notif-wrap">
 <button class="notif-btn" id="notifBtn" aria-label="الإشعارات" type="button"
  onclick="window.location.href='notifications.html'">
    <svg class="notif-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm6-6V11a6 6 0 1 0-12 0v5l-1.6 1.6a1 1 0 0 0 .7 1.7h13.8a1 1 0 0 0 .7-1.7L18 16z"/>
    </svg>

    <span class="notif-badge" id="notifCount">3</span>
  </button>
  

</div>

          ${
            user.is_admin == 1
              ? `<a class="nav-btn primary" href="admin.html">لوحة الأدمن</a>`
              : ""
          }
<button class="nav-btn" id="darkBtn" onclick="toggleDarkMode()">
  <svg id="darkIcon" viewBox="0 0 24 24" width="20" height="20">
    <path fill="currentColor"
      d="M12 2a9.77 9.77 0 0 0-3 .46 1 1 0 0 0-.1 1.87A8 8 0 1 1 19.67 15a1 1 0 0 0 1.86-.1A10 10 0 0 0 12 2z"/>
  </svg>
</button>
          <button id="logoutBtn" class="nav-btn" style="cursor:pointer;">
            تسجيل خروج
          </button>
        </div>

      </div>
    </div>
  `;

  // زر تسجيل الخروج
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", logout);
  }
 loadNotifCount();
 
}
async function loadNotifCount() {
  const user = getUser();
  if (!user || !user.id) return;

  try {
    const res = await fetch(`http://localhost:3000/api/notifications/${user.id}/count`);
    const data = await res.json();

    const badge = document.getElementById("notifCount");
    if (!badge) return;

    badge.textContent = data.count || 0;

    if (Number(data.count || 0) <= 0) {
      badge.style.display = "none";
    } else {
      badge.style.display = "flex";
    }
  } catch (err) {
    console.error("Notification count error:", err);
  }
}
// تشغيل عند تحميل الصفحة
renderNavbar();

function applyDarkMode(){
  const mode = localStorage.getItem("darkMode");

  if(mode === "on"){
    document.body.classList.add("dark-mode");
  }else{
    document.body.classList.remove("dark-mode");
  }
}

function toggleDarkMode(){
  const isDark = document.body.classList.toggle("dark-mode");

  localStorage.setItem("darkMode", isDark ? "on" : "off");

  updateDarkIcon();
}

function updateDarkIcon(){
  const icon = document.getElementById("darkIcon");
  const mode = localStorage.getItem("darkMode");

  if(!icon) return;

  if(mode === "on"){
    // شمس ☀️
    icon.innerHTML = `
      <circle cx="12" cy="12" r="5" fill="currentColor"/>
      <g stroke="currentColor" stroke-width="2">
        <line x1="12" y1="1" x2="12" y2="4"/>
        <line x1="12" y1="20" x2="12" y2="23"/>
        <line x1="4.2" y1="4.2" x2="6.3" y2="6.3"/>
        <line x1="17.7" y1="17.7" x2="19.8" y2="19.8"/>
        <line x1="1" y1="12" x2="4" y2="12"/>
        <line x1="20" y1="12" x2="23" y2="12"/>
        <line x1="4.2" y1="19.8" x2="6.3" y2="17.7"/>
        <line x1="17.7" y1="6.3" x2="19.8" y2="4.2"/>
      </g>
    `;
  } else {
    // قمر 🌙
    icon.innerHTML = `
      <path fill="currentColor"
        d="M12 2a9.77 9.77 0 0 0-3 .46 1 1 0 0 0-.1 1.87A8 8 0 1 1 19.67 15a1 1 0 0 0 1.86-.1A10 10 0 0 0 12 2z"/>
    `;
  }
}

applyDarkMode();
updateDarkIcon();