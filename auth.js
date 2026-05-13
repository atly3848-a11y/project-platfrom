const API = "http://localhost:3000";

function $(id){ return document.getElementById(id); }

function setMsg(text, type=""){
  const el = $("msg");
  if (!el) return;
  el.textContent = text;
  el.className = "small " + type;
}

function saveUser(user){
  localStorage.setItem("user", JSON.stringify({
    id: user.id,
    name: user.name,
    email: user.email,
    is_admin: Number(user.is_admin || 0)
  }));
}

function getUser(){
  try { return JSON.parse(localStorage.getItem("user")); }
  catch { return null; }
}

function logout(){
  localStorage.removeItem("user");
  window.location.href = "home.html";
}

// إذا المستخدم داخل وخلاص
(function autoRedirect(){
  const path = (location.pathname || "").toLowerCase();
  const user = getUser();

  // لو داخل وفتح login/signup حوله للأسئلة
  if (user && (path.includes("login") || path.includes("signup"))) {
    window.location.href = "questions.html";
  }
})();

// LOGIN
const loginBtn = $("loginBtn");
if (loginBtn){
  loginBtn.addEventListener("click", async () => {
    setMsg("");

    const email = $("email").value.trim().toLowerCase();
    const password = $("password").value.trim();

    if (!email || !password){
      setMsg("اكتب الإيميل وكلمة المرور.", "err");
      return;
    }

    loginBtn.disabled = true;
    loginBtn.textContent = "جارٍ الدخول...";

    try{
      const res = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({ email, password })
      });

      const data = await res.json().catch(()=>null);

      if (!res.ok || !data) {
        throw new Error((data && data.error) ? data.error : "فشل تسجيل الدخول");
      }

      // ✅ مهم: نحفظ is_admin أيضًا
      saveUser({
        id: data.id,
        name: data.name,
        email: data.email,
        is_admin: data.is_admin
      });

      window.location.href = "questions.html";
    }catch(e){
      setMsg("❌ " + e.message, "err");
    }finally{
      loginBtn.disabled = false;
      loginBtn.textContent = "دخول";
    }
  });
}

// SIGNUP
const signupBtn = $("signupBtn");
if (signupBtn){
  signupBtn.addEventListener("click", async () => {
    setMsg("");

    const name = $("name").value.trim();
    const email = $("email").value.trim().toLowerCase();
    const password = $("password").value.trim();

    if (!name || !email || !password){
      setMsg("اكتبي الاسم + الإيميل + كلمة المرور.", "err");
      return;
    }

    signupBtn.disabled = true;
    signupBtn.textContent = "جارٍ الإنشاء...";

    try{
      const res = await fetch(`${API}/api/auth/signup`, {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({ name, email, password })
      });

      const data = await res.json().catch(()=>null);

      if (!res.ok || !data) {
        throw new Error((data && data.error) ? data.error : "فشل إنشاء الحساب");
      }

      // بعد الإنشاء: نسجل دخوله تلقائيًا كمستخدم عادي
      saveUser({
        id: data.id,
        name: data.name,
        email: data.email,
        is_admin: data.is_admin || 0
      });

      window.location.href = "questions.html";
    }catch(e){
      setMsg("❌ " + e.message, "err");
    }finally{
      signupBtn.disabled = false;
      signupBtn.textContent = "إنشاء";
    }
  });
}