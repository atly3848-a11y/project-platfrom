// script.js (خاص بصفحة إضافة السؤال + ما يسبب أخطاء بباقي الصفحات)

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

function setMsg(msgEl, text, type) {
  if (!msgEl) return;
  msgEl.textContent = text || "";
  msgEl.className = "msg" + (type ? " " + type : "");
}

async function safeJson(res) {
  const t = await res.text();
  try { return JSON.parse(t); } catch { return null; }
}

function showAIUI(show) {
  const aiChat = document.getElementById("aiChat");
  if (!aiChat) return;
  aiChat.style.display = show ? "block" : "none";
}

function showAITyping(show) {
  const aiTyping = document.getElementById("aiTyping");
  if (!aiTyping) return;
  aiTyping.style.display = show ? "block" : "none";
}

function setAIAnswer(text) {
  const aiAnswer = document.getElementById("aiAnswer");
  if (!aiAnswer) return;
  aiAnswer.textContent = text || "";
}

function setAIMeta(text) {
  const aiMeta = document.getElementById("aiMeta");
  if (!aiMeta) return;
  aiMeta.textContent = text || "";
}

async function generateAIAnswer(questionId) {
  showAIUI(true);
  setAIAnswer("");
  setAIMeta("جارٍ توليد الإجابة…");
  showAITyping(true);

  try {
    const res = await fetch(`http://localhost:3000/api/questions/${questionId}/ai-answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }
    });

    const data = await safeJson(res);

    showAITyping(false);

    if (!res.ok) {
      const errText = (data && data.error) ? data.error : "تعذر توليد الإجابة";
      setAIMeta("فشل ❌");
      setAIAnswer(errText);
      return;
    }

    // لو already true معناها الإجابة موجودة في قاعدة البيانات مسبقاً
    if (data && data.already) {
      setAIMeta("تم توليدها سابقًا ✅");
      setAIAnswer("يوجد إجابة AI محفوظة مسبقًا لهذا السؤال. افتح السؤال من صفحة عرض الأسئلة لرؤيتها.");
      return;
    }

    setAIMeta("تم ✅");
    setAIAnswer((data && data.answer) ? data.answer : "تمت الإضافة ✅");
  } catch (e) {
    showAITyping(false);
    setAIMeta("فشل ❌");
    setAIAnswer(e.message || "حدث خطأ");
  }
}

// =======================
// Page: index.html (إضافة سؤال)
// =======================
(function initQuestionForm() {
  const form = document.getElementById("questionForm");
  const msg = document.getElementById("msg");
  const sendBtn = document.getElementById("sendQuestionBtn");

  // لو مو موجود الفورم (يعني صفحة ثانية) لا تسوي شيء
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMsg(msg, "", "");

    const user = getUser();
    if (!user || !user.id) {
      alert("لازم تسجل دخول أولاً");
      window.location.href = "login.html";
      return;
    }

    const payload = {
      user_id: user.id,
      subject: (document.getElementById("subject")?.value || "").trim(),
      title: (document.getElementById("title")?.value || "").trim(),
      description: (document.getElementById("description")?.value || "").trim()
    };

    if (!payload.title || !payload.description) {
      setMsg(msg, "اكتب عنوان + تفاصيل السؤال", "err");
      return;
    }

    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = "جارٍ الإرسال...";
    }

    try {
      const res = await fetch("http://localhost:3000/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await safeJson(res);

      if (!res.ok) {
        throw new Error((data && data.error) ? data.error : "حدث خطأ");
      }

      // ✅ تم حفظ السؤال
      setMsg(msg, `تم حفظ السؤال ✅ (ID: ${data.id})`, "ok");

      // ✅ شغّل AI مباشرة واظهره داخل نفس الصفحة
      await generateAIAnswer(data.id);

      // (اختياري) لو تبغى ما يمسح الحقول خلّه
      // form.reset();

    } catch (err) {
      setMsg(msg, `فشل الحفظ ❌: ${err.message}`, "err");
      showAIUI(false);
    } finally {
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = "إرسال السؤال";
      }
    }
  });
})();