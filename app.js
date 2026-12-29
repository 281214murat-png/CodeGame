const SUPABASE_URL = "https://jffrokwkqhcpggxifyxw.supabase.co";
const SUPABASE_KEY = "sb_publishable_QAZka15-OFssA_q-2Id0vQ_YHRGVEhb";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentProfile = null;

// Инициализация авторизации и синхронизация звёзд
async function initCodeGameAuth() {
  const localStars = parseInt(localStorage.getItem("pyarcade_stars") || "0", 10);
  updateStarsUI(localStars);

  const { data: { session } } = await sb.auth.getSession();
  if (session && session.user) {
    currentUser = session.user;
    await loadUserProfile();
  }
  renderAuthButton();

  if (document.getElementById("leaderboard-list")) {
    loadLeaderboard();
  }
  if (document.getElementById("chat-messages")) {
    loadChatMessages();
    subscribeToChat();
  }
}

async function loadUserProfile() {
  if (!currentUser) return;
  const { data } = await sb
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (data) {
    currentProfile = data;
    const localStars = parseInt(localStorage.getItem("pyarcade_stars") || "0", 10);
    // Берём максимальный счёт между локальным и облачным
    const bestStars = Math.max(localStars, data.stars || 0);
    localStorage.setItem("pyarcade_stars", String(bestStars));
    updateStarsUI(bestStars);

    if (bestStars > (data.stars || 0)) {
      await syncStarsToCloud(bestStars);
    }
  }
}

async function syncStarsToCloud(newTotal) {
  if (!currentUser) return;
  await sb
    .from("profiles")
    .update({ stars: newTotal, updated_at: new Date().toISOString() })
    .eq("id", currentUser.id);
}

function updateStarsUI(val) {
  const el = document.getElementById("total-stars");
  if (el) el.textContent = String(val);
}

// Перехватываем сохранение звёзд в localStorage, чтобы автоматически отправлять их в таблицу лидеров
const origSetItem = localStorage.setItem.bind(localStorage);
localStorage.setItem = function(key, value) {
  origSetItem(key, value);
  if (key === "pyarcade_stars" && currentUser) {
    syncStarsToCloud(parseInt(value || "0", 10));
  }
};

function renderAuthButton() {
  const slot = document.getElementById("auth-slot");
  if (!slot) return;

  if (currentProfile) {
    slot.innerHTML = `
      <span style="color:#a5b4fc; font-weight:600; font-size:0.9rem;">👤 ${escapeHtml(currentProfile.username)}</span>
      <button class="btn btn-secondary" style="padding:5px 10px; font-size:0.82rem;" onclick="logoutUser()">Выйти</button>
    `;
  } else {
    slot.innerHTML = `
      <button class="btn" style="padding:6px 14px; font-size:0.86rem;" onclick="openAuthModal()">👤 Войти / Регистрация</button>
    `;
  }

  const chatForm = document.getElementById("chat-form-area");
  const chatHint = document.getElementById("chat-login-hint");
  if (chatForm && chatHint) {
    chatForm.style.display = currentProfile ? "flex" : "none";
    chatHint.style.display = currentProfile ? "none" : "block";
  }
}

function openAuthModal() {
  const modal = document.getElementById("auth-modal");
  if (modal) modal.style.display = "flex";
}

function closeAuthModal() {
  const modal = document.getElementById("auth-modal");
  if (modal) modal.style.display = "none";
}

async function handleRegister() {
  const username = document.getElementById("auth-username").value.trim();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value.trim();
  const statusEl = document.getElementById("auth-status");

  if (!username || !email || password.length < 6) {
    statusEl.textContent = "Укажи никнейм, Email и пароль (минимум 6 символов).";
    return;
  }

  statusEl.textContent = "⏳ Создаю аккаунт...";
  const { data, error } = await sb.auth.signUp({
  email,
  password,
  options: { emailRedirectTo: "https://281214murat-png.github.io/CodeGame/" }
});

  if (error) {
    statusEl.textContent = "❌ Ошибка: " + error.message;
    return;
  }

  if (data.user) {
    const localStars = parseInt(localStorage.getItem("pyarcade_stars") || "0", 10);
    const { error: profErr } = await sb.from("profiles").insert({
      id: data.user.id,
      username: username,
      stars: localStars
    });

    if (profErr) {
      statusEl.textContent = "❌ Этот никнейм уже занят или требуется подтверждение почты.";
      return;
    }

    currentUser = data.user;
    await loadUserProfile();
    renderAuthButton();
    if (document.getElementById("leaderboard-list")) loadLeaderboard();
    closeAuthModal();
  }
}

async function handleLogin() {
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value.trim();
  const statusEl = document.getElementById("auth-status");

  if (!email || !password) {
    statusEl.textContent = "Введи Email и пароль.";
    return;
  }

  statusEl.textContent = "⏳ Вхожу...";
  const { data, error } = await sb.auth.signInWithPassword({ email, password });

  if (error) {
    statusEl.textContent = "❌ Неверный Email или пароль (либо подтверди почту).";
    return;
  }

  currentUser = data.user;
  await loadUserProfile();
  renderAuthButton();
  if (document.getElementById("leaderboard-list")) loadLeaderboard();
  closeAuthModal();
}

async function logoutUser() {
  await sb.auth.signOut();
  currentUser = null;
  currentProfile = null;
  renderAuthButton();
}

// Таблица лидеров (Топ-10)
async function loadLeaderboard() {
  const listEl = document.getElementById("leaderboard-list");
  if (!listEl) return;

  const { data, error } = await sb
    .from("profiles")
    .select("username, stars")
    .order("stars", { ascending: false })
    .limit(10);

  if (error || !data || data.length === 0) {
    listEl.innerHTML = "<p style='color:#94a3b8;'>Пока нет рекордов. Стань первым лидером!</p>";
    return;
  }

  listEl.innerHTML = data.map((row, idx) => {
    const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
    return `
      <div style="display:flex; justify-content:space-between; padding:8px 12px; border-radius:8px; background:rgba(30,36,64,0.65); margin-bottom:6px;">
        <span><b>${medal}</b> ${escapeHtml(row.username)}</span>
        <span style="color:#fde047; font-weight:700;">${row.stars} ⭐</span>
      </div>
    `;
  }).join("");
}

// Живой чат / Стена идей
async function loadChatMessages() {
  const box = document.getElementById("chat-messages");
  if (!box) return;

  const { data } = await sb
    .from("chat_messages")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);

  if (!data || data.length === 0) {
    box.innerHTML = "<p style='color:#94a3b8;'>Сообщений пока нет. Напиши первую идею для новых игр!</p>";
    return;
  }

  box.innerHTML = data.reverse().map(msg => `
    <div style="padding:8px 12px; border-radius:8px; background:rgba(9,11,20,0.85); border-left:3px solid #6366f1; margin-bottom:8px;">
      <div style="font-size:0.8rem; color:#a5b4fc; font-weight:700; margin-bottom:2px;">${escapeHtml(msg.username)}</div>
      <div style="font-size:0.92rem; color:#e2e8f0; word-break:break-word;">${escapeHtml(msg.message)}</div>
    </div>
  `).join("");
  box.scrollTop = box.scrollHeight;
}

async function sendChatMessage() {
  if (!currentProfile) return alert("Войди в аккаунт, чтобы писать в чат!");
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;

  input.value = "";
  await sb.from("chat_messages").insert({
    username: currentProfile.username,
    message: text.slice(0, 300)
  });
  await loadChatMessages();
}

function subscribeToChat() {
  sb.channel("public:chat_messages")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, () => {
      loadChatMessages();
    })
    .subscribe();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

document.addEventListener("DOMContentLoaded", initCodeGameAuth);
