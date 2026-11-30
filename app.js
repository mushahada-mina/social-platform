// مفاتيح التخزين المحلي (تحاكي قاعدة البيانات)
const USERS_KEY = "omni_social_users";
const POSTS_KEY = "omni_social_posts";
const CURRENT_USER_KEY = "omni_social_current_user";

// تحميل البيانات أو إنشاء بيانات افتراضية أولية
let users = loadJSON(USERS_KEY, [
  {
    id: "USR-1001",
    name: "مدير النظام",
    username: "admin",
    bio: "الحساب الافتراضي لتجربة المنصة",
    noLogin: true
  }
]);

let posts = loadJSON(POSTS_KEY, [
  {
    id: 1,
    authorId: "USR-1001",
    authorName: "مدير النظام",
    content: "أهلاً بك في المنصة! هذه الصفحة الواحدة تتكيف تلقائياً مع كل مستخدم يسجل الدخول.",
    privacy: "public",
    likes: 0,
    likedBy: [],
    createdAt: "الآن"
  }
]);

let currentUser = loadJSON(CURRENT_USER_KEY, null);
let currentView = "feed"; // feed | profile
let filterMineOnly = false;

// عناصر الواجهة
const authModal = document.getElementById("auth-modal");
const authToggleBtn = document.getElementById("auth-toggle-btn");
const authCloseBtn = document.getElementById("auth-close-btn");
const authSubmitBtn = document.getElementById("auth-submit-btn");

const postText = document.getElementById("post-text");
const postPrivacy = document.getElementById("post-privacy");
const publishBtn = document.getElementById("publish-btn");
const postsContainer = document.getElementById("posts-container");
const searchInput = document.getElementById("search-input");

// الصورة المرفقة بالمنشور (تُصغَّر قبل الحفظ)
let pendingImage = null;
const imgInput = document.getElementById("post-image");
const imgPreview = document.getElementById("img-preview");
const imgPreviewImg = document.getElementById("img-preview-img");

function clearImage() {
  pendingImage = null;
  if (!imgInput) return;
  imgInput.value = "";
  imgPreview.classList.add("hidden");
  imgPreviewImg.removeAttribute("src");
}

if (imgInput) {
document.getElementById("img-btn").addEventListener("click", () => imgInput.click());
document.getElementById("img-remove-btn").addEventListener("click", clearImage);
imgInput.addEventListener("change", () => {
  const file = imgInput.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { alert("اختار ملف صورة."); clearImage(); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const max = 800;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    pendingImage = c.toDataURL("image/jpeg", 0.75);
    URL.revokeObjectURL(url);
    imgPreviewImg.src = pendingImage;
    imgPreview.classList.remove("hidden");
  };
  img.onerror = () => { alert("مقدرتش أفتح الصورة دي."); clearImage(); };
  img.src = url;
});
}

// حماية: تحويل أي نص إلى نص آمن قبل عرضه في الصفحة
function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// تشفير كلمة المرور (SHA-256) بدل حفظها كنص عادي
async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(salt + ":" + password);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// قراءة آمنة من التخزين المحلي (لا ينهار لو البيانات تالفة)
function loadJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

// حفظ البيانات
function saveData() {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
  localStorage.setItem(POSTS_KEY, JSON.stringify(posts));
  localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
}

// تحديث معلومات المستخدم في الصفحة تلقائياً
function updateUserUI() {
  const badge = document.getElementById("current-user-badge");
  const sideName = document.getElementById("side-name");
  const sideBio = document.getElementById("side-bio");
  const sideAvatar = document.getElementById("side-avatar");
  const usersCount = document.getElementById("users-count");

  usersCount.textContent = users.length;

  if (currentUser) {
    badge.textContent = currentUser.name;
    authToggleBtn.textContent = "حسابي / خروج";
    sideName.textContent = currentUser.name;
    sideBio.textContent = currentUser.bio || "لا توجد نبذة شخصية.";
    sideAvatar.textContent = currentUser.name.charAt(0);

    // تعبئة صفحة الملف الشخصي الديناميكية
    document.getElementById("profile-avatar").textContent = currentUser.name.charAt(0);
    document.getElementById("profile-full-name").textContent = currentUser.name;
    document.getElementById("profile-username-text").textContent = `@${currentUser.username}`;
    document.getElementById("profile-bio-text").textContent = currentUser.bio || "عضو في المنصة";
    document.getElementById("profile-uid").textContent = currentUser.id;
    
    const myPostsCount = posts.filter(p => p.authorId === currentUser.id).length;
    document.getElementById("profile-posts-count").textContent = myPostsCount;
  } else {
    badge.textContent = "زائر";
    authToggleBtn.textContent = "تسجيل الدخول";
    sideName.textContent = "زائر";
    sideBio.textContent = "سجّل دخولك لتخصيص صفحتك ونشر أفكارك.";
    sideAvatar.textContent = "؟";
  }
}

// عرض المنشورات مع تطبيق عزل الخصوصية والبحث
function renderPosts() {
  const query = searchInput.value.trim().toLowerCase();
  postsContainer.innerHTML = "";

  const visiblePosts = posts.filter(post => {
    // عزل المنشورات الخاصة: لا يراها إلا صاحبها
    if (post.privacy === "private") {
      if (!currentUser || post.authorId !== currentUser.id) return false;
    }

    // في وضع الملف الشخصي أو تصفية "منشوراتي فقط"
    if (currentView === "profile" || filterMineOnly) {
      if (!currentUser || post.authorId !== currentUser.id) return false;
    }

    // البحث
    if (query && !post.content.toLowerCase().includes(query) && !post.authorName.toLowerCase().includes(query)) {
      return false;
    }

    return true;
  });

  if (visiblePosts.length === 0) {
    postsContainer.innerHTML = `<div class="card"><p class="muted">لا توجد منشورات لعرضها حالياً.</p></div>`;
    return;
  }

  visiblePosts.forEach(post => {
    const isLiked = currentUser && post.likedBy.includes(currentUser.id);
    const privacyTag = post.privacy === "private" ? "🔒 خاص بك" : "🌍 عام";

    const article = document.createElement("article");
    article.className = "card";
    article.innerHTML = `
      <div class="post-header">
        <div class="post-author-info">
          <div class="avatar">${escapeHTML(post.authorName.charAt(0))}</div>
          <div>
            <strong>${escapeHTML(post.authorName)}</strong>
            <div class="muted">${escapeHTML(post.createdAt)} • ${privacyTag}</div>
          </div>
        </div>
        ${currentUser && post.authorId === currentUser.id ? `<button class="btn-secondary delete-btn" data-id="${post.id}">حذف</button>` : ""}
      </div>
      <div class="post-body">${escapeHTML(post.content)}</div>
      ${post.image && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(post.image) ? `<img class="post-image" alt="صورة المنشور" src="${post.image}" />` : ""}
      <div class="post-actions">
        <button class="action-btn like-btn ${isLiked ? "liked" : ""}" data-id="${post.id}">
          👍 أعجبني (${post.likes})
        </button>
      </div>
    `;
    postsContainer.appendChild(article);
  });
}

// تسجيل الدخول أو إنشاء حساب جديد
authSubmitBtn.addEventListener("click", async () => {
  const name = document.getElementById("auth-name").value.trim();
  const username = document.getElementById("auth-username").value.trim().toLowerCase();
  const password = document.getElementById("auth-password").value;
  const bio = document.getElementById("auth-bio").value.trim();

  if (!username) {
    alert("يرجى إدخال اسم المستخدم.");
    return;
  }
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    alert("اسم المستخدم: حروف إنجليزية صغيرة وأرقام و _ فقط، من 3 إلى 20 حرف.");
    return;
  }
  if (password.length < 4) {
    alert("كلمة المرور لازم تكون 4 حروف على الأقل.");
    return;
  }

  let existingUser = users.find(u => u.username === username);
  if (existingUser) {
    if (existingUser.noLogin) {
      alert("هذا الحساب للتجربة فقط. اختر اسم مستخدم آخر.");
      return;
    }
    const hash = await hashPassword(password, existingUser.id);
    if (hash !== existingUser.passwordHash) {
      alert("كلمة المرور غير صحيحة.");
      return;
    }
  } else {
    const id = "USR-" + Date.now().toString(36) + Math.floor(Math.random() * 1000);
    existingUser = {
      id: id,
      name: name || username,
      username: username,
      bio: bio,
      passwordHash: await hashPassword(password, id)
    };
    users.push(existingUser);
  }

  // لا نحفظ كلمة المرور في الجلسة الحالية
  currentUser = { id: existingUser.id, name: existingUser.name, username: existingUser.username, bio: existingUser.bio };
  saveData();
  updateUserUI();
  renderPosts();
  document.getElementById("auth-password").value = "";
  authModal.classList.add("hidden");
});

// تسجيل الخروج
document.getElementById("auth-logout-btn").addEventListener("click", () => {
  currentUser = null;
  filterMineOnly = false;
  currentView = "feed";
  document.querySelectorAll(".nav-tab").forEach(t => t.classList.toggle("active", t.dataset.view === "feed"));
  document.getElementById("profile-banner").classList.add("hidden");
  saveData();
  updateUserUI();
  renderPosts();
  authModal.classList.add("hidden");
});

// نشر منشور جديد
publishBtn.addEventListener("click", () => {
  if (!currentUser) {
    authModal.classList.remove("hidden");
    return;
  }

  const text = postText.value.trim();
  if (!text && !pendingImage) return;

  const newPost = {
    id: Date.now(),
    authorId: currentUser.id,
    authorName: currentUser.name,
    content: text,
    image: pendingImage,
    privacy: postPrivacy.value,
    likes: 0,
    likedBy: [],
    createdAt: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
  };

  posts.unshift(newPost);
  try {
    saveData();
  } catch (e) {
    posts.shift();
    alert("مساحة التخزين على الجهاز امتلأت. جرب صورة أصغر أو احذف منشورات قديمة.");
    return;
  }
  postText.value = "";
  clearImage();
  updateUserUI();
  renderPosts();
});

// التفاعل مع الإعجاب والحذف
postsContainer.addEventListener("click", (e) => {
  if (e.target.classList.contains("like-btn")) {
    if (!currentUser) {
      authModal.classList.remove("hidden");
      return;
    }
    const postId = Number(e.target.dataset.id);
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const index = post.likedBy.indexOf(currentUser.id);
    if (index === -1) {
      post.likedBy.push(currentUser.id);
      post.likes++;
    } else {
      post.likedBy.splice(index, 1);
      post.likes--;
    }
    saveData();
    renderPosts();
  }

  if (e.target.classList.contains("delete-btn")) {
    const postId = Number(e.target.dataset.id);
    const target = posts.find(p => p.id === postId);
    if (!target || !currentUser || target.authorId !== currentUser.id) return;
    if (!confirm("متأكد إنك عايز تحذف المنشور؟")) return;
    posts = posts.filter(p => p.id !== postId);
    saveData();
    updateUserUI();
    renderPosts();
  }
});

// التبديل بين الرئيسية والملف الشخصي
document.querySelectorAll(".nav-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    const banner = document.getElementById("profile-banner");
    if (tab.dataset.view === "profile" && !currentUser) {
      authModal.classList.remove("hidden");
      return;
    }
    document.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    currentView = tab.dataset.view;

    if (currentView === "profile") {
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
    renderPosts();
  });
});

// أزرار التحكم الأخرى
authToggleBtn.addEventListener("click", () => {
  document.getElementById("auth-logout-btn").classList.toggle("hidden", !currentUser);
  authModal.classList.remove("hidden");
});
authCloseBtn.addEventListener("click", () => authModal.classList.add("hidden"));
searchInput.addEventListener("input", renderPosts);

document.getElementById("filter-all-btn").addEventListener("click", () => {
  filterMineOnly = false;
  renderPosts();
});

document.getElementById("filter-mine-btn").addEventListener("click", () => {
  filterMineOnly = true;
  renderPosts();
});

// التشغيل الأولي
updateUserUI();
renderPosts();
