const list = document.getElementById("list");
const search = document.getElementById("search");

const API_BASE = "http://localhost:3000/api";
const DETAILS_PAGE = "questionsD.html"; // غيّرها لـ question.html إذا هذا اسم صفحتك

let all = [];

function getUser() {
  try { return JSON.parse(localStorage.getItem("user")); }
  catch { return null; }
}

function escapeHtml(str){
  return (str || "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;");
}

function fmtDate(d){
  try { return new Date(d).toLocaleString(); }
  catch { return ""; }
}

function render(items) {
  list.innerHTML = "";

  if (!items.length) {
    list.innerHTML = `<p class="small">لا يوجد نتائج</p>`;
    return;
  }

  items.forEach(q => {
    const div = document.createElement("div");
    div.className = "item";
    div.style.cursor = "pointer";

    const liked = Number(q.liked_by_me || 0) === 1;

    div.innerHTML = `
      <div class="small">
        #${q.id} • ${escapeHtml(q.subject || "بدون مادة")} • ${fmtDate(q.created_at)}
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:6px;">
        <div style="font-weight:900;">${escapeHtml(q.title)}</div>

        <button
          type="button"
          class="heart-btn ${liked ? "liked" : ""}"
          data-like="${q.id}"
          style="
            width:38px;height:38px;border-radius:12px;
            border:1px solid #e5e7eb;background:#fff;cursor:pointer;
            display:grid;place-items:center;
          "
          aria-label="like"
        >
          <span style="font-size:18px; color:${liked ? "#ef4444" : "#94a3b8"};">❤</span>
        </button>
      </div>

      <div class="small" style="margin-top:6px; color:#475569;">
        ${(escapeHtml(q.description || "").slice(0, 180))}${(q.description && q.description.length > 180) ? "..." : ""}
      </div>

      <div style="display:flex; gap:10px; align-items:center; margin-top:10px; flex-wrap:wrap;">
        <span class="small" style="
          display:inline-flex; align-items:center; gap:8px;
          padding:6px 10px; border-radius:999px;
          background:#f8fafc; border:1px solid #e5e7eb; font-weight:900; color:#0f172a;
        ">
          <span style="width:8px;height:8px;border-radius:50%;background:#22c55e;display:inline-block;"></span>
          ${Number(q.answers_count) || 0} إجابة
        </span>

        <span class="small" style="
          display:inline-flex; align-items:center; gap:8px;
          padding:6px 10px; border-radius:999px;
          background:#f8fafc; border:1px solid #e5e7eb; font-weight:900; color:#0f172a;
        ">
          👍 <span id="lc-${q.id}">${Number(q.likes_count) || 0}</span>
        </span>
      </div>
    `;

    // فتح التفاصيل عند الضغط على الكرت (غير زر اللايك)
    div.addEventListener("click", (e) => {
      const isLike = e.target.closest("[data-like]");
      if (isLike) return;
      window.location.href = `${DETAILS_PAGE}?id=${q.id}`;
    });

    // زر اللايك
    const likeBtn = div.querySelector(`[data-like="${q.id}"]`);
    likeBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await toggleLike(q.id);
    });

    list.appendChild(div);
  });
}

function applySearch(){
  const q = (search.value || "").trim().toLowerCase();
  if (!q) return render(all);

  const filtered = all.filter(x =>
    (x.title || "").toLowerCase().includes(q) ||
    (x.subject || "").toLowerCase().includes(q) ||
    (x.description || "").toLowerCase().includes(q)
  );

  render(filtered);
}

async function load() {
  const user = getUser();
  const viewer = user && user.id ? `?user_id=${encodeURIComponent(user.id)}` : "";

  const res = await fetch(`${API_BASE}/questions${viewer}`);
  const data = await res.json().catch(() => null);

  if (!res.ok || !Array.isArray(data)) {
    list.innerHTML = `<p class="small">تعذر تحميل الأسئلة</p>`;
    return;
  }

  all = data;
  render(all);
}

async function toggleLike(questionId){
  const user = getUser();
  if(!user || !user.id){
    alert("سجل دخول أولاً");
    window.location.href = "login.html";
    return;
  }

  const btn = document.querySelector(`[data-like="${questionId}"]`);
  const countEl = document.getElementById(`lc-${questionId}`);
  if(!btn || !countEl) return;

  // optimistic
  const wasLiked = btn.classList.contains("liked");
  const current = Number(countEl.textContent || 0);

  btn.classList.toggle("liked", !wasLiked);
  btn.querySelector("span").style.color = (!wasLiked ? "#ef4444" : "#94a3b8");
  countEl.textContent = String(wasLiked ? Math.max(0, current - 1) : current + 1);

  try{
    const res = await fetch(`${API_BASE}/questions/${questionId}/like`, {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body: JSON.stringify({ user_id: user.id })
    });

    const data = await res.json().catch(() => null);
    if(!res.ok || !data){
      throw new Error((data && data.error) ? data.error : "فشل اللايك");
    }

    // sync from server
    btn.classList.toggle("liked", !!data.liked);
    btn.querySelector("span").style.color = (data.liked ? "#ef4444" : "#94a3b8");
    if (typeof data.likes_count === "number") {
      countEl.textContent = String(data.likes_count);
    }

    // كمان نحدث all عشان “Top Questions” لو عندك فرز
    const idx = all.findIndex(x => Number(x.id) === Number(questionId));
    if (idx !== -1) {
      all[idx].likes_count = Number(data.likes_count || all[idx].likes_count || 0);
      all[idx].liked_by_me = data.liked ? 1 : 0;
    }

  }catch(err){
    // rollback
    btn.classList.toggle("liked", wasLiked);
    btn.querySelector("span").style.color = (wasLiked ? "#ef4444" : "#94a3b8");
    countEl.textContent = String(current);
    alert(err.message || "فشل اللايك");
  }
}

search.addEventListener("input", applySearch);
load();