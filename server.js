const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
require("dotenv").config();

const OpenAI = require("openai");

const app = express();
app.use(cors());
app.use(express.json());

const dbConfig = {
  host: "127.0.0.1",
  user: "root",
  password: "",
  database: "academic_platform",
};

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const AI_USER_ID = Number(process.env.AI_USER_ID || 5);

// =========================
// Helpers
// =========================
function getResponseText(resp) {
  if (resp && typeof resp.output_text === "string" && resp.output_text.trim()) {
    return resp.output_text.trim();
  }
  try {
    const parts = resp.output?.[0]?.content || [];
    const text = parts
      .filter((c) => c.type === "output_text" && c.text)
      .map((c) => c.text)
      .join("\n")
      .trim();
    if (text) return text;
  } catch {}
  return "";
}

async function getConn() {
  return mysql.createConnection(dbConfig);
}

async function isAdminUser(conn, userId) {
  const id = Number(userId || 0);
  if (!id) return false;

  const [rows] = await conn.query(
    "SELECT id, is_admin FROM users WHERE id = ? LIMIT 1",
    [id]
  );

  return rows.length > 0 && Number(rows[0].is_admin) === 1;
}

// =========================
// Health check
// =========================
app.get("/api/health", async (req, res) => {
  try {
    const conn = await getConn();
    const [rows] = await conn.query("SELECT 1 AS ok");
    await conn.end();
    res.json({ ok: true, db: rows[0].ok });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

/* =========================
   AUTH (Signup / Login)
========================= */

app.post("/api/auth/signup", async (req, res) => {
  const name = (req.body.name || "").trim();
  const email = (req.body.email || "").trim().toLowerCase();
  const password = (req.body.password || "").trim();

  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email, password مطلوبة" });
  }

  let conn;
  try {
    conn = await getConn();

    const [exists] = await conn.query(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    if (exists.length) {
      return res.status(409).json({ error: "الإيميل مستخدم مسبقًا" });
    }

    const [result] = await conn.execute(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      [name, email, password]
    );

    res.status(201).json({
      id: result.insertId,
      name,
      email,
      is_admin: 0,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

app.post("/api/auth/login", async (req, res) => {
  const email = (req.body.email || "").trim().toLowerCase();
  const password = (req.body.password || "").trim();

  if (!email || !password) {
    return res.status(400).json({ error: "email و password مطلوبة" });
  }

  let conn;
  try {
    conn = await getConn();

    const [rows] = await conn.query(
      "SELECT id, name, email, password_hash, is_admin FROM users WHERE email = ? LIMIT 1",
      [email]
    );

    if (!rows.length) {
      return res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
    }

    const user = rows[0];

    if ((user.password_hash || "") !== password) {
      return res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      is_admin: Number(user.is_admin || 0)
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

/* =========================
   QUESTIONS
========================= */

// إضافة سؤال
app.post("/api/questions", async (req, res) => {
  const { user_id, title, description, subject } = req.body;

  if (!user_id || !title || !description) {
    return res.status(400).json({ error: "user_id, title, description مطلوبة" });
  }

  let conn;
  try {
    conn = await getConn();
    const [result] = await conn.execute(
      "INSERT INTO questions (user_id, title, description, subject) VALUES (?, ?, ?, ?)",
      [user_id, title, description, subject || null]
    );

    res.status(201).json({ id: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// جلب الأسئلة + counts + liked_by_me
app.get("/api/questions", async (req, res) => {
  const viewerId = Number(req.query.user_id || 0);
  const sort = String(req.query.sort || "new").toLowerCase();

  let orderBy = "q.id DESC";
  if (sort === "old") orderBy = "q.id ASC";
  if (sort === "top") orderBy = "likes_count DESC, q.id DESC";

  let conn;
  try {
    conn = await getConn();

    const [rows] = await conn.query(
      `
      SELECT
        q.id,
        q.user_id,
        q.subject,
        q.title,
        q.description,
        q.created_at,

        (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.id) AS answers_count,
        (SELECT COUNT(*) FROM question_likes l WHERE l.question_id = q.id) AS likes_count,

        (SELECT CASE WHEN COUNT(*) > 0 THEN 1 ELSE 0 END
           FROM question_likes lm
           WHERE lm.question_id = q.id AND lm.user_id = ?
        ) AS liked_by_me

      FROM questions q
      ORDER BY ${orderBy}
      LIMIT 200
      `,
      [viewerId]
    );

    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// سؤال واحد
app.get("/api/questions/:id", async (req, res) => {
  const id = Number(req.params.id);

  let conn;
  try {
    conn = await getConn();
    const [rows] = await conn.query(
      "SELECT id, user_id, subject, title, description, created_at FROM questions WHERE id = ?",
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "السؤال غير موجود" });
    }

    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

/* =========================
   LIKES (question_likes)
========================= */

// Toggle Like
app.post("/api/questions/:id/like", async (req, res) => {
  const questionId = Number(req.params.id);
  const userId = Number(req.body.user_id);

  if (!questionId || !userId) {
    return res.status(400).json({ error: "question_id & user_id required" });
  }

  let conn;
  try {
    conn = await getConn();

    const [ins] = await conn.execute(
      "INSERT IGNORE INTO question_likes (question_id, user_id) VALUES (?, ?)",
      [questionId, userId]
    );

    let liked;
    if (ins.affectedRows === 1) {
  liked = true;

  // ✅ نجيب صاحب السؤال
  const [qRows] = await conn.query(
    "SELECT user_id, title FROM questions WHERE id = ? LIMIT 1",
    [questionId]
  );

  if (qRows.length) {
    const questionOwnerId = Number(qRows[0].user_id || 0);
    const questionTitle = qRows[0].title || "سؤالك";

    // ✅ لا ترسل إشعار إذا صاحب السؤال هو نفسه اللي ضغط لايك
    if (questionOwnerId && questionOwnerId !== userId) {
      await conn.execute(
        "INSERT INTO notifications (user_id, type, message, question_id) VALUES (?, ?, ?, ?)",
        [
  questionOwnerId,
  "like",
  `أحد أعجب بسؤالك: ${questionTitle}`,
  questionId
]
      );
    }
  }

} else {
  await conn.execute(
    "DELETE FROM question_likes WHERE question_id = ? AND user_id = ?",
    [questionId, userId]
  );
  liked = false;
  }

      

    const [cnt] = await conn.query(
      "SELECT COUNT(*) AS likes_count FROM question_likes WHERE question_id = ?",
      [questionId]
    );

    res.json({
      liked,
      likes_count: Number(cnt[0].likes_count)
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || "server error" });
  } finally {
    if (conn) await conn.end();
  }
});

/* =========================
   ANSWERS
========================= */

// جلب الإجابات
app.get("/api/questions/:id/answers", async (req, res) => {
  const id = Number(req.params.id);

  let conn;
  try {
    conn = await getConn();
    const [rows] = await conn.query(
      `SELECT a.id, a.answer, a.created_at, a.user_id, u.name AS user_name
       FROM answers a
       JOIN users u ON u.id = a.user_id
       WHERE a.question_id = ?
       ORDER BY a.id DESC`,
      [id]
    );

    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// إضافة إجابة
app.post("/api/questions/:id/answers", async (req, res) => {
  const id = Number(req.params.id);
  const { user_id, answer } = req.body;

  if (!id || !user_id || !answer) {
    return res.status(400).json({ error: "user_id و answer مطلوبة" });
  }

  let conn;
  try {
    conn = await getConn();

    // 1) إضافة الإجابة
    const [result] = await conn.execute(
      "INSERT INTO answers (question_id, user_id, answer) VALUES (?, ?, ?)",
      [id, Number(user_id), answer]
    );

    // 2) جلب صاحب السؤال
    const [qRows] = await conn.query(
      "SELECT user_id, title FROM questions WHERE id = ? LIMIT 1",
      [id]
    );

    // 3) إضافة إشعار لصاحب السؤال إذا كان المجيب شخصًا آخر
    if (qRows.length) {
      const questionOwnerId = Number(qRows[0].user_id || 0);
      const questionTitle = qRows[0].title || "سؤالك";

      if (questionOwnerId && questionOwnerId !== Number(user_id)) {
        await conn.execute(
  "INSERT INTO notifications (user_id, type, message, question_id) VALUES (?, ?, ?, ?)",
  [
    questionOwnerId,
    "answer",
    `تمت إضافة إجابة على سؤالك: ${questionTitle}`,
    id //  هذا أهم شيء
  ]
);
      }
    }

    res.status(201).json({ id: result.insertId });
  } catch (e) {
  console.error("🔥 ERROR ADD ANSWER:", e); // هذا المهم
  res.status(500).json({ error: e.message });
} finally {
    if (conn) await conn.end();
  }
});

/* =========================
   AI ANSWER
========================= */

app.post("/api/questions/:id/ai-answer", async (req, res) => {
  const question_id = Number(req.params.id);

  if (!question_id) {
    return res.status(400).json({ error: "question_id غير صحيح" });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: "OPENAI_API_KEY غير موجود في .env" });
  }

  let conn;
  try {
    conn = await getConn();

    const [qRows] = await conn.query(
      "SELECT id, subject, title, description FROM questions WHERE id = ? LIMIT 1",
      [question_id]
    );

    if (!qRows.length) {
      return res.status(404).json({ error: "السؤال غير موجود" });
    }

    const [aiExists] = await conn.query(
      "SELECT id FROM answers WHERE question_id = ? AND user_id = ? LIMIT 1",
      [question_id, AI_USER_ID]
    );

    if (aiExists.length) {
      return res.json({ ok: true, already: true });
    }

    const q = qRows[0];

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content:
            "أنت مساعد أكاديمي. اكتب إجابة عربية واضحة ومختصرة. إذا احتاجت خطوات اكتبها بنقاط. إذا السؤال ناقص معلومات اطلب توضيح بسطر واحد.",
        },
        {
          role: "user",
          content: `المادة: ${q.subject || "غير محددة"}\nالعنوان: ${q.title}\nالتفاصيل: ${q.description}`,
        },
      ],
    });

    const aiText = getResponseText(response) || "لم أستطع توليد إجابة الآن.";

    const [ins] = await conn.execute(
      "INSERT INTO answers (question_id, user_id, answer) VALUES (?, ?, ?)",
      [question_id, AI_USER_ID, aiText]
    );

    res.json({
      ok: true,
      answer_id: ins.insertId,
      answer: aiText,
      user_id: AI_USER_ID,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

/* =========================
   ADMIN
========================= */

// إحصائيات الأدمن + المستخدمين
app.get("/api/admin/stats", async (req, res) => {
  const adminId = Number(req.query.admin_id || 0);

  let conn;
  try {
    conn = await getConn();

    const allowed = await isAdminUser(conn, adminId);
    if (!allowed) {
      return res.status(403).json({ error: "Not allowed" });
    }

    const [[usersTotalRow]] = await conn.query(
      "SELECT COUNT(*) AS total FROM users"
    );

    const [[questionsTotalRow]] = await conn.query(
      "SELECT COUNT(*) AS total FROM questions"
    );

    const [users] = await conn.query(`
      SELECT
        u.id,
        u.name,
        u.email,
        u.is_admin,
        COUNT(DISTINCT q.id) AS questions_count,
        COUNT(DISTINCT ql.id) AS likes_count
      FROM users u
      LEFT JOIN questions q ON q.user_id = u.id
      LEFT JOIN question_likes ql ON ql.user_id = u.id
      GROUP BY u.id, u.name, u.email, u.is_admin
      ORDER BY u.id ASC
    `);

    res.json({
      users_total: Number(usersTotalRow.total || 0),
      questions_total: Number(questionsTotalRow.total || 0),
      users
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// جميع الأسئلة للأدمن
app.get("/api/admin/questions", async (req, res) => {
  const adminId = Number(req.query.admin_id || 0);

  let conn;
  try {
    conn = await getConn();

    const allowed = await isAdminUser(conn, adminId);
    if (!allowed) {
      return res.status(403).json({ error: "Not allowed" });
    }

    const [rows] = await conn.query(`
      SELECT
        q.id,
        q.user_id,
        u.name AS user_name,
        q.subject,
        q.title,
        q.description,
        q.created_at,
        (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.id) AS answers_count,
        (SELECT COUNT(*) FROM question_likes l WHERE l.question_id = q.id) AS likes_count
      FROM questions q
      JOIN users u ON u.id = q.user_id
      ORDER BY q.id DESC
    `);

    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// حذف سؤال من الأدمن
app.delete("/api/admin/questions/:id", async (req, res) => {
  const adminId = Number(req.query.admin_id || 0);
  const questionId = Number(req.params.id);

  let conn;
  try {
    conn = await getConn();

    const allowed = await isAdminUser(conn, adminId);
    if (!allowed) {
      return res.status(403).json({ error: "Not allowed" });
    }

    await conn.execute("DELETE FROM answers WHERE question_id = ?", [questionId]);
    await conn.execute("DELETE FROM question_likes WHERE question_id = ?", [questionId]);

    const [result] = await conn.execute(
      "DELETE FROM questions WHERE id = ?",
      [questionId]
    );

    res.json({
      ok: true,
      deleted: Number(result.affectedRows || 0)
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

// حذف مستخدم (Admin فقط)
app.delete("/api/admin/users/:id", async (req, res) => {
  const adminId = Number(req.query.admin_id || 0);
  const userId = Number(req.params.id);

  let conn;
  try {
    conn = await getConn();

    const allowed = await isAdminUser(conn, adminId);
    if (!allowed) {
      return res.status(403).json({ error: "Not allowed" });
    }

    if (adminId === userId) {
      return res.status(400).json({ error: "لا يمكنك حذف نفسك" });
    }

    const [userRows] = await conn.query(
      "SELECT id, is_admin FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (!userRows.length) {
      return res.status(404).json({ error: "المستخدم غير موجود" });
    }

    if (Number(userRows[0].is_admin) === 1) {
      return res.status(400).json({ error: "لا يمكن حذف أدمن" });
    }

    // حذف كل ما يتعلق بمحتوى المستخدم
    await conn.execute("DELETE FROM question_likes WHERE user_id = ?", [userId]);
    await conn.execute("DELETE FROM answers WHERE user_id = ?", [userId]);

    // نحذف لايكات وإجابات الأسئلة التابعة له قبل حذف أسئلته
    const [userQuestions] = await conn.query(
      "SELECT id FROM questions WHERE user_id = ?",
      [userId]
    );

    for (const q of userQuestions) {
      await conn.execute("DELETE FROM answers WHERE question_id = ?", [q.id]);
      await conn.execute("DELETE FROM question_likes WHERE question_id = ?", [q.id]);
    }

    await conn.execute("DELETE FROM questions WHERE user_id = ?", [userId]);
    await conn.execute("DELETE FROM users WHERE id = ?", [userId]);

    res.json({ ok: true });
  } catch (e) {
    console.error("DELETE USER ERROR:", e);
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

/* =========================
   PROFILE
========================= */

app.get("/api/profile/:id", async (req, res) => {
  const userId = Number(req.params.id);

  if (!userId) {
    return res.status(400).json({ error: "user_id غير صحيح" });
  }

  let conn;
  try {
    conn = await getConn();

    const [users] = await conn.query(
      "SELECT id, name, email FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (!users.length) {
      return res.status(404).json({ error: "المستخدم غير موجود" });
    }

    const user = users[0];

    const [[questionsCountRow]] = await conn.query(
      "SELECT COUNT(*) AS total FROM questions WHERE user_id = ?",
      [userId]
    );

    const [[likesCountRow]] = await conn.query(
      "SELECT COUNT(*) AS total FROM question_likes WHERE user_id = ?",
      [userId]
    );

    const [questions] = await conn.query(
      `
      SELECT
        q.id,
        q.subject,
        q.title,
        q.description,
        q.created_at,
        (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.id) AS answers_count,
        (SELECT COUNT(*) FROM question_likes l WHERE l.question_id = q.id) AS likes_count
      FROM questions q
      WHERE q.user_id = ?
      ORDER BY q.id DESC
      `,
      [userId]
    );

    res.json({
      user,
      questions_count: Number(questionsCountRow.total || 0),
      likes_count: Number(likesCountRow.total || 0),
      questions
    });

  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});
/* =========================
   SMART CATEGORIES
========================= */

app.get("/api/categories/stats", async (req, res) => {
  let conn;
  try {
    conn = await getConn();

    const [rows] = await conn.query(`
      SELECT
        subject,
        COUNT(*) AS total_questions
      FROM questions
      WHERE subject IS NOT NULL
        AND TRIM(subject) <> ''
      GROUP BY subject
      ORDER BY total_questions DESC, subject ASC
    `);

    const top_category = rows.length ? rows[0] : null;

    res.json({
      total_categories: rows.length,
      top_category,
      categories: rows
    });

  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});
app.get("/api/notifications/:userId/count", async (req, res) => {
  const userId = Number(req.params.userId || 0);

  let conn;
  try {
    conn = await getConn();

    const [rows] = await conn.execute(
      "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0",
      [userId]
    );

    res.json({
      count: Number(rows[0].count || 0)
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});
app.get("/api/notifications/:userId", async (req, res) => {
  const userId = Number(req.params.userId || 0);

  let conn;
  try {
    conn = await getConn();

    const [rows] = await conn.execute(
      `SELECT id, user_id, type, message, question_id, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY id DESC`,
      [userId]
    );

    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});
app.post("/api/notifications/read-all", async (req, res) => {
  const userId = Number(req.body.user_id || 0);

  let conn;
  try {
    conn = await getConn();

    await conn.execute(
      "UPDATE notifications SET is_read = 1 WHERE user_id = ?",
      [userId]
    );

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  } finally {
    if (conn) await conn.end();
  }
});

app.post("/api/questions/:id/ai-followup", async (req, res) => {
  const question_id = Number(req.params.id);
  const { prompt } = req.body;

  if (!question_id || !prompt) {
    return res.status(400).json({ error: "question id و prompt مطلوبة" });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: "OPENAI_API_KEY غير موجود في .env" });
  }

  let conn;
  try {
    conn = await getConn();

    const [qRows] = await conn.query(
      "SELECT id, subject, title, description FROM questions WHERE id = ? LIMIT 1",
      [question_id]
    );

    if (!qRows.length) {
      return res.status(404).json({ error: "السؤال غير موجود" });
    }

    const question = qRows[0];

    const [answerRows] = await conn.query(
      "SELECT answer, user_id, created_at FROM answers WHERE question_id = ? ORDER BY id ASC",
      [question_id]
    );

    const previousAnswersText = answerRows.length
      ? answerRows.map((a, i) => `إجابة ${i + 1}: ${a.answer}`).join("\n\n")
      : "لا توجد إجابات سابقة.";

    const fullPrompt = `
أنت مساعد أكاديمي ذكي داخل منصة استشارات أكاديمية.

السؤال الأصلي:
العنوان: ${question.title}
المادة: ${question.subject || "غير محددة"}
التفاصيل: ${question.description || ""}

الإجابات السابقة:
${previousAnswersText}

طلب المستخدم الجديد:
${prompt}

المطلوب:
- جاوب بالعربية
- كن واضحًا ومختصرًا ومفيدًا
- إذا كان المستخدم طلب تبسيطًا، فبسّط
- إذا طلب مثالًا، أعطه مثالًا
- لا تكرر الرد السابق حرفيًا
`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "أنت مساعد أكاديمي ذكي ومفيد." },
          { role: "user", content: fullPrompt }
        ],
        temperature: 0.7
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(500).json({
        error: data?.error?.message || "فشل في توليد رد الذكاء الاصطناعي"
      });
    }

    const aiText = data.choices?.[0]?.message?.content?.trim();
    if (!aiText) {
      return res.status(500).json({ error: "لم يتم توليد رد" });
    }

    const AI_USER_ID = 5;

    const [ins] = await conn.execute(
      "INSERT INTO answers (question_id, user_id, answer) VALUES (?, ?, ?)",
      [question_id, AI_USER_ID, aiText]
    );

    res.json({
      ok: true,
      answer_id: ins.insertId,
      answer: aiText
    });
  } catch (e) {
    console.error("AI followup error:", e);
    res.status(500).json({ error: e.message || "server error" });
  } finally {
    if (conn) await conn.end();
  }
});

app.get("/api/categories/ai-analysis", async (req, res) => {
  let conn;

  try {
    conn = await getConn();

    const [rows] = await conn.query(`
      SELECT subject, COUNT(*) AS total
      FROM questions
      WHERE subject IS NOT NULL AND subject <> ''
      GROUP BY subject
      ORDER BY total DESC
      LIMIT 10
    `);

    if (!rows.length) {
      return res.json({ analysis: "لا توجد بيانات كافية للتحليل." });
    }

    const textData = rows
      .map(r => `${r.subject}: ${r.total} سؤال`)
      .join("\n");

    const response = await openai.responses.create({
      model: "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content: "أنت محلل بيانات أكاديمي. قدم تحليل مختصر وواضح بالعربية مع توصيات."
        },
        {
          role: "user",
          content: `حلل هذه البيانات:\n${textData}`
        }
      ]
    });

    const analysis = getResponseText(response);

    res.json({ analysis });

  } catch (e) {
  console.error("AI ANALYSIS ERROR:", e.message);

  res.json({
    analysis: "تعذر الاتصال بالذكاء الاصطناعي حاليًا، لكن يمكن تحليل التصنيفات من خلال عدد الأسئلة لكل مادة لمعرفة أكثر المجالات نشاطًا داخل المنصة."
  });
}
});

// =========================
// AI STUDY PLAN
// =========================

app.get("/api/ai/study-plan/:userId", async (req, res) => {
  const userId = Number(req.params.userId || 0);

  if (!userId) {
    return res.status(400).json({ error: "user_id غير صحيح" });
  }

  let conn;
  try {
    conn = await getConn();

    // نجيب نشاط المستخدم حسب المادة
    const [rows] = await conn.query(`
      SELECT subject, COUNT(*) AS total
      FROM questions
      WHERE user_id = ? AND subject IS NOT NULL AND subject <> ''
      GROUP BY subject
      ORDER BY total DESC
    `, [userId]);

    if (!rows.length) {
      return res.json({
        plan: "لا توجد بيانات كافية لإنشاء خطة مذاكرة."
      });
    }

    const textData = rows
      .map(r => `${r.subject}: ${r.total} سؤال`)
      .join("\n");

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: [
        {
          role: "system",
          content: "أنت مستشار دراسي ذكي. أنشئ خطة مذاكرة أسبوعية بسيطة وواضحة بالعربية."
        },
        {
          role: "user",
          content: `بيانات نشاط الطالب:\n${textData}\n\nأنشئ خطة أسبوعية (أيام + مهام)`
        }
      ]
    });

    const plan = getResponseText(response) || "تعذر إنشاء الخطة.";

    res.json({ plan });

  } catch (e) {
    console.error("STUDY PLAN ERROR:", e.message);

    res.json({
      plan: "تعذر إنشاء الخطة حالياً، حاول لاحقاً."
    });
  } finally {
    if (conn) await conn.end();
  }
});

app.get("/api/ai/dashboard", async (req, res) => {
  try {
    const conn = await getConn();

    const [[qCount]] = await conn.query(
      "SELECT COUNT(*) as total FROM questions"
    );

    const [[catCount]] = await conn.query(
      "SELECT COUNT(DISTINCT subject) as total FROM questions"
    );

    const [topRows] = await conn.query(`
      SELECT subject, COUNT(*) as total
      FROM questions
      GROUP BY subject
      ORDER BY total DESC
      LIMIT 1
    `);

    const top = topRows[0]; // 👈 أهم سطر

    const aiResponse = {
      totalQuestions: qCount.total || 0,
      totalCategories: catCount.total || 0,
      topCategory: top?.subject || "-",
      analysis: `تشير البيانات إلى أن أكثر التصنيفات نشاطاً هو ${top?.subject || "-"}، مع إجمالي ${qCount.total} سؤال موزعة على ${catCount.total} تصنيف.`
    };

    res.json(aiResponse);

  } catch (err) {
    console.error(err); // 👈 يفيدك لو صار خطأ
    res.status(500).json({ error: "AI failed" });
  }
});

app.listen(3000, () => console.log("API running: http://localhost:3000"));