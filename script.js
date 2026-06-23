// ===== SUPABASE ТОХИРГОО (config.js-ээс авна, давхардал арилгасан) =====
const SUPABASE_URL = CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = CONFIG.SUPABASE_ANON_KEY;

// Supabase client
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);


// Cloudflare R2 тохиргоо (public bucket URL) — config.js-ээс авна
const R2_PUBLIC_URL = CONFIG.R2_PUBLIC_URL;

// ===== ДОТООД ӨГӨГДЛИЙН ХАДГАЛАЛТ (Supabase холбоогүй үед) =====
let movies = JSON.parse(localStorage.getItem('nova_movies')) || [
    {
        id: 1, title: 'Solo Leveling',
        desc: 'Дэлхийн хамгийн сул ангууч хэрхэн хүчирхэгжсэн бэ...',
        price: 0, code: 'SL-01', category: 'web',
        status: 'Үргэлжилж байгаа', views: 1540,
        cover: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400',
        episodes: [
            { num: 1, title: '1-р анги', file: 'https://www.w3schools.com/html/mov_bbb.mp4', thumb: '' },
            { num: 2, title: '2-р анги', file: 'https://www.w3schools.com/html/movie.mp4', thumb: '' }
        ],
        isTrending: true, isNew: true
    },
    {
        id: 2, title: 'Crash Landing on You',
        desc: 'Өмнөд Солонгосын баян өв залгамжлагч бүсгүй шүхрээр нисэж яваад Хойд Солонгост очиход...',
        price: 2500, code: 'CL-99', category: 'drama',
        status: 'Дууссан', views: 890,
        cover: 'https://images.unsplash.com/photo-1533488765986-dfa2a9939acd?w=400',
        episodes: [
            { num: 1, title: '1-р анги', file: 'https://www.w3schools.com/html/mov_bbb.mp4', thumb: '' }
        ],
        isTrending: true, isNew: false
    }
];

let users = [];


// movies/requests эхэндээ localStorage-аас уншиж байгаа нь зөвхөн Supabase
// холболт өгөгдөл ирэхээс өмнө (window.onload бүрэн дуусахаас өмнө) дэлгэц
// хоосон харагдахаас сэргийлэх түр placeholder. loadInitialDataFromSupabase()
// дуудагдсаны дараа эдгээр массивууд Supabase-ийн бодит өгөгдлөөр дарагдана.
let requests = JSON.parse(localStorage.getItem('nova_requests')) || [];
let currentUser = JSON.parse(sessionStorage.getItem('nova_current_user')) || null;
let currentSelectedMovieId = null;
let tempSelectedAvatarUrl = '';
let currentActiveCategory = 'all';
let tempSelectedVideoFile = '';
let tempSelectedCoverFile = '';
let tempSelectedEpThumb = '';
let adminSelectedSeriesId = null;
let adminEditingMovieId = null;
let adminActiveTab = 'moviesTab';

// ===== APP ЭХЛҮҮЛЭХ =====
window.onload = async function () {
    // Supabase Auth-ийн одоогийн session-г шалгаж currentUser-г сэргээх
    await restoreSessionFromSupabaseAuth();

    // ✅ ЗАСВАР: loadInitialDataFromSupabase дуусахыг хүлээж байж дараагийн алхамд орно
    // (renderHomeMovies() аль хэдийн дотроо renderCarousel()-г дуудна, тэгэхээр энд
    // өгөгдөл ирэхээс өмнө хоосон carousel render хийгддэг race condition арилна)
    await loadInitialDataFromSupabase();

    checkAuthUI();
    updateRequestBadge();
    showPage('homePage');

    // Sidebar overlay нэмэх
    let overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    overlay.id = 'sidebarOverlay';
    overlay.onclick = closeSidebar;
    document.body.appendChild(overlay);
};

// Supabase Auth event listener: имэйлийн "нууц үг сэргээх" линк дээр дарж ирэхэд
// автоматаар PASSWORD_RECOVERY event илгээгддэг — энд алхам 3 (шинэ нууц үг) модалыг нээнэ
supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
        ['forgotStep1', 'forgotStep2'].forEach(id => {
            let el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });
        let step3 = document.getElementById('forgotStep3');
        if (step3) step3.classList.remove('hidden');
        openModal('forgotModal');
        showToast('Шинэ нууц үгээ оруулна уу.');
    }
});

// Supabase Auth session-оос currentUser-г сэргээх (хуудас дахин ачаалахад нэвтэрсэн хэвээр байх)
async function restoreSessionFromSupabaseAuth() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session || !session.user) return;

    const { data: profileData, error } = await supabaseClient
        .from('profile')
        .select('*')
        .eq('id', session.user.id)
        .single();

    if (!error && profileData) {
        currentUser = profileData;
        sessionStorage.setItem('nova_current_user', JSON.stringify(currentUser));
    }
}

// ===== CAROUSEL =====
let carouselIndex = 0;
let carouselAutoTimer = null;

function renderCarousel() {
    let track = document.getElementById('carouselTrack');
    let dotsEl = document.getElementById('carouselDots');
    if (!track || !dotsEl) return;

    let featured = movies.slice(0, 6);
    if (featured.length === 0) {
        document.getElementById('homeCarousel').style.display = 'none';
        return;
    }
    document.getElementById('homeCarousel').style.display = 'block';

    track.innerHTML = featured.map((m, i) => {
        let cover = m.cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800';
        let badge = m.price === 0
            ? `<span class="carousel-badge" style="background:#10b981;">Үнэгүй</span>`
            : `<span class="carousel-badge" style="background:var(--vip-color);color:#000;">${m.price.toLocaleString()} ₮</span>`;
        return `
            <div class="carousel-slide" onclick="showMovieProfile(${m.id})">
                <img src="${cover}" alt="${m.title}" class="carousel-img">
                <div class="carousel-overlay">
                    <div class="carousel-content">
                        ${badge}
                        <h2 class="carousel-title">${m.title}</h2>
                        <p class="carousel-desc">${(m.desc || '').substring(0, 100)}${m.desc && m.desc.length > 100 ? '...' : ''}</p>
                        <button class="btn-main" style="margin-top:10px;" onclick="event.stopPropagation();showMovieProfile(${m.id})">
                            <i class="fas fa-play"></i> Үзэх
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    dotsEl.innerHTML = featured.map((_, i) =>
        `<span class="carousel-dot ${i === 0 ? 'active' : ''}" onclick="carouselGoTo(${i})"></span>`
    ).join('');

    carouselIndex = 0;
    updateCarouselPosition();
    startCarouselAuto(featured.length);
}

function updateCarouselPosition() {
    let track = document.getElementById('carouselTrack');
    if (track) track.style.transform = `translateX(-${carouselIndex * 100}%)`;
    document.querySelectorAll('.carousel-dot').forEach((d, i) => {
        d.classList.toggle('active', i === carouselIndex);
    });
}

function carouselMove(dir) {
    let slides = document.querySelectorAll('.carousel-slide');
    if (!slides.length) return;
    carouselIndex = (carouselIndex + dir + slides.length) % slides.length;
    updateCarouselPosition();
}

function carouselGoTo(idx) {
    carouselIndex = idx;
    updateCarouselPosition();
}

function startCarouselAuto(len) {
    if (carouselAutoTimer) clearInterval(carouselAutoTimer);
    carouselAutoTimer = setInterval(() => {
        carouselIndex = (carouselIndex + 1) % len;
        updateCarouselPosition();
    }, 4500);
}

// ===== САНАЛ БОЛГОХ КИНО (Movie profile хажуу) =====
function renderRecommendedMovies(currentId) {
    let container = document.getElementById('recommendedMoviesList');
    if (!container) return;
    let recs = movies.filter(m => m.id !== currentId).slice(0, 8);
    if (recs.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);font-size:13px;">Санал болгох кино байхгүй.</p>';
        return;
    }
    container.innerHTML = recs.map(m => {
        let cover = m.cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=200';
        let price = m.price === 0 ? '<span style="color:#10b981;font-size:11px;">Үнэгүй</span>' : `<span style="color:var(--vip-color);font-size:11px;">${m.price.toLocaleString()} ₮</span>`;
        return `
            <div class="rec-movie-item" onclick="showMovieProfile(${m.id})">
                <img src="${cover}" alt="${m.title}" class="rec-movie-thumb">
                <div class="rec-movie-info">
                    <div class="rec-movie-title">${m.title}</div>
                    <div>${price}</div>
                    <div style="font-size:10px;color:var(--text-muted);">${m.category === 'drama' ? 'Цуврал' : 'Вэбтун'}</div>
                </div>
            </div>
        `;
    }).join('');
}

// ===== МОДЕРАТОР ТАБ =====
function switchModTab(tabId) {
    document.querySelectorAll('#modPage .admin-tab-content').forEach(c => c.classList.add('hidden'));
    document.querySelectorAll('#modPage .admin-tabs-nav button').forEach(b => b.classList.remove('active'));
    let tab = document.getElementById(tabId);
    if (tab) tab.classList.remove('hidden');
    let btnMap = { modAddMovieTab: 'btn-mod-tab-add', modAddEpTab: 'btn-mod-tab-ep' };
    let btn = document.getElementById(btnMap[tabId]);
    if (btn) btn.classList.add('active');

    if (tabId === 'modAddEpTab') populateModEpMovieSelect();
}

function populateModEpMovieSelect() {
    let sel = document.getElementById('modEpMovieSelect');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Кино сонгох --</option>' +
        movies.map(m => `<option value="${m.id}">${m.title} (${m.code})</option>`).join('');
}

async function submitModEpisodeRequest() {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'moderator')) {
        return showToast('Зөвхөн модератор эсвэл админ хүсэлт гаргах боломжтой!', 'error');
    }
    let movieId = parseInt(document.getElementById('modEpMovieSelect').value);
    let epNum = parseInt(document.getElementById('modEpNumber').value);
    let epTitle = document.getElementById('modEpTitle').value.trim();
    let videoUrl = document.getElementById('modEpVideoUrl').value.trim();

    if (!movieId) return showToast('Кино сонгоно уу!', 'error');
    if (!epNum) return showToast('Ангийн дугаар оруулна уу!', 'error');
    if (!videoUrl) return showToast('Видео URL оруулна уу!', 'error');

    let m = movies.find(mv => mv.id === movieId);
    if (!m) return;

    let newReq = {
        type: 'EPISODE_ADD',
        movieId, movieTitle: m.title, movieCode: m.code,
        epNum, epTitle: epTitle || `${epNum}-р анги`, videoUrl,
        senderName: currentUser.name, senderId: currentUser.id,
        status: 'pending', createdAt: new Date().toISOString()
    };
    const { data: inserted, error } = await supabaseClient.from('requests').insert(newReq).select().single();
    if (error) { console.error('Supabase ep request алдаа:', error); showToast('Хүсэлт илгээхэд алдаа гарлаа!', 'error'); return; }
    requests.push(inserted);
    saveData();
    updateRequestBadge();

    document.getElementById('modEpNumber').value = '';
    document.getElementById('modEpTitle').value = '';
    document.getElementById('modEpVideoUrl').value = '';

    showToast('Анги нэмэх хүсэлт амжилттай илгээгдлээ!');
}

function saveData() {
    if (currentUser) {
        let idx = users.findIndex(u => u.id === currentUser.id);
        if (idx !== -1) users[idx] = currentUser;
    }
    // ✅ ЗАСВАР: 'nova_users' localStorage бичлэгийг хассан — users массив хэзээ ч
    // localStorage-аас уншигддаггүй (зөвхөн Supabase-аас ирдэг), тэгэхээр хадгалах
    // шаардлагагүй байсан хуучин dead code байсан.
    localStorage.setItem('nova_movies', JSON.stringify(movies));
    localStorage.setItem('nova_requests', JSON.stringify(requests));
    if (currentUser) sessionStorage.setItem('nova_current_user', JSON.stringify(currentUser));
}

// ===== ХУУДАС ШИЛЖИЛТ =====
function showPage(pageId) {
    document.querySelectorAll('.page-section').forEach(p => p.classList.add('hidden'));
    let target = document.getElementById(pageId);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav-menu a').forEach(a => a.classList.remove('active'));

    let navMap = {
        homePage: 'nav-home', allMoviesPage: 'nav-allMovies',
        vipPage: 'nav-vip', profilePage: 'nav-profile',
        adminPage: 'nav-admin', modPage: 'nav-modPanel'
    };
    let navEl = document.getElementById(navMap[pageId]);
    if (navEl) navEl.classList.add('active');

    if (pageId === 'allMoviesPage') renderAllMoviesPage();
    if (pageId === 'profilePage') renderUserProfile();
    if (pageId === 'adminPage') initAdminPanel();

    if (window.innerWidth <= 768) closeSidebar();
    window.scrollTo(0, 0);
}

function toggleSidebar() {
    let sidebar = document.getElementById('appSidebar');
    let overlay = document.getElementById('sidebarOverlay');
    sidebar.classList.toggle('open');
    if (overlay) overlay.classList.toggle('active');
}

function closeSidebar() {
    let sidebar = document.getElementById('appSidebar');
    let overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.classList.remove('active');
}

// ===== AUTH UI =====
function checkAuthUI() {
    const authBtn = document.getElementById('authBtnContainer');
    const userBox = document.getElementById('topUserAvatarBox');

    ['nav-profile', 'nav-admin', 'nav-modPanel'].forEach(id => {
        let el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    });

    if (currentUser) {
        if (authBtn) authBtn.classList.add('hidden');
        if (userBox) userBox.classList.remove('hidden');
        document.getElementById('topUsername').innerText = currentUser.name;
        document.getElementById('topUserImg').src = currentUser.avatar || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';

        let navProfile = document.getElementById('nav-profile');
        if (navProfile) navProfile.classList.remove('hidden');

        if (currentUser.role === 'admin') {
            let navAdmin = document.getElementById('nav-admin');
            if (navAdmin) navAdmin.classList.remove('hidden');
        } else if (currentUser.role === 'moderator') {
            let navMod = document.getElementById('nav-modPanel');
            if (navMod) navMod.classList.remove('hidden');
        }
    } else {
        if (authBtn) authBtn.classList.remove('hidden');
        if (userBox) userBox.classList.add('hidden');
    }
}

// ===== МОДАЛ НЭЭХ/ХААХ =====
function openModal(modalId) {
    let modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.remove('hidden');
    }
}

function closeModal(modalId) {
    let modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'none';
        modal.classList.add('hidden');
    }
}

function switchForm(formId) {
    ['loginForm', 'registerForm'].forEach(f => {
        let el = document.getElementById(f);
        if (el) el.classList.add('hidden');
    });
    let target = document.getElementById(formId);
    if (target) target.classList.remove('hidden');
}

// ===== НЭВТРЭХ / ГАРАХ =====
async function loginLogic() {
    let email = document.getElementById('loginEmail').value.trim();
    let pass = document.getElementById('loginPass').value;

    if (!email || !pass) return showToast('Имэйл болон нууц үгээ оруулна уу!', 'error');

    // ✅ ЗАСВАР: Supabase Auth ашиглан нэвтэрнэ — нууц үг hash хийгдсэн байдлаар
    // Supabase сервер дээр шалгагдана, plaintext харьцуулга хийгдэхгүй
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password: pass });

    if (error) {
        showToast('Имэйл эсвэл нууц үг буруу байна!', 'error');
        return;
    }

    // Нэвтэрсэн хэрэглэгчийн profile мэдээллийг авах
    const { data: profileData, error: profileErr } = await supabaseClient
        .from('profile')
        .select('*')
        .eq('id', data.user.id)
        .single();

    if (profileErr || !profileData) {
        showToast('Хэрэглэгчийн профайл олдсонгүй!', 'error');
        return;
    }

    currentUser = profileData;
    let idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) users[idx] = currentUser; else users.push(currentUser);
    sessionStorage.setItem('nova_current_user', JSON.stringify(currentUser));

    closeModal('loginModal');
    checkAuthUI();
    showPage('homePage');
    showToast(`Тавтай морил, ${currentUser.name}! 👋`);
}

async function registerLogic() {
    let name = document.getElementById('regName').value.trim();
    let phone = document.getElementById('regPhone').value.trim();
    let email = document.getElementById('regEmail').value.trim();
    let pass = document.getElementById('regPass').value;

    if (!name || !phone || !email || !pass)
        return showToast('Бүх талбарыг бөглөнө үү!', 'error');
    if (pass.length < 6)
        return showToast('Нууц үг дор хаяж 6 тэмдэгт байх ёстой!', 'error');

    // ✅ ЗАСВАР: Supabase Auth-р бүртгэл үүсгэнэ — нууц үгийг Supabase өөрөө
    // bcrypt-р hash хийж хадгална, plaintext хэзээ ч profile хүснэгтэд хадгалагдахгүй
    const { data, error } = await supabaseClient.auth.signUp({ email, password: pass });

    if (error) {
        if (error.message && error.message.toLowerCase().includes('already registered')) {
            showToast('Энэ имэйл аль хэдийн бүртгэгдсэн байна!', 'error');
        } else {
            console.error('Supabase signUp алдаа:', error);
            showToast('Бүртгүүлэхэд алдаа гарлаа: ' + error.message, 'error');
        }
        return;
    }

    let newUser = {
        id: data.user.id, // Auth-ийн UID-тай адил байх ёстой (profile.id = auth.users.id)
        name,
        phone,
        email,
        role: 'user',
        vipExpires: null,
        rentedMovies: [],
        history: [],
        avatar: 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'
    };

    const { error: profileErr } = await supabaseClient.from('profile').insert(newUser);
    if (profileErr) {
        console.error('Supabase profile insert алдаа:', profileErr);
        showToast('Профайл хадгалахад алдаа гарлаа!', 'error');
        return;
    }

    users.push(newUser);
    currentUser = newUser;
    sessionStorage.setItem('nova_current_user', JSON.stringify(currentUser));

    closeModal('loginModal');
    checkAuthUI();
    showPage('homePage');
    showToast('Бүртгэл амжилттай үүслээ! 🎉');
}

async function logout() {
    await supabaseClient.auth.signOut();
    currentUser = null;
    sessionStorage.removeItem('nova_current_user');
    checkAuthUI();
    showPage('homePage');
}

// ===== ТОСТ МЭДЭГДЭЛ (alert-н оронд) =====
function showToast(message, type = 'success') {
    let existing = document.getElementById('toastBox');
    if (existing) existing.remove();

    let toast = document.createElement('div');
    toast.id = 'toastBox';
    toast.style.cssText = `
        position:fixed;bottom:30px;right:20px;z-index:9999;
        background:${type === 'error' ? '#ef4444' : '#10b981'};
        color:white;padding:14px 20px;border-radius:10px;
        font-size:14px;font-weight:600;max-width:320px;
        box-shadow:0 4px 20px rgba(0,0,0,0.3);
        animation:slideIn 0.3s ease;
    `;
    toast.innerHTML = `<i class="fas fa-${type === 'error' ? 'times-circle' : 'check-circle'}"></i> ${message}`;
    document.body.appendChild(toast);

    let style = document.createElement('style');
    style.textContent = '@keyframes slideIn{from{opacity:0;transform:translateX(100px);}to{opacity:1;transform:translateX(0);}}';
    document.head.appendChild(style);

    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 3500);
}

// ===== КИНО КАРТ ҮҮСГЭХ =====
function createMovieCard(m) {
    let badge = m.price > 0
        ? `<div class="badge-vip-card">${m.price.toLocaleString()} ₮</div>`
        : `<div class="badge-vip-card" style="background:#10b981;">Үнэгүй</div>`;
    let cover = m.cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400';
    let epCount = (m.episodes && m.episodes.length > 0)
        ? `<span style="font-size:11px;color:var(--text-muted);margin-left:5px;"><i class="fas fa-film" style="font-size:10px;"></i> ${m.episodes.length} анги</span>`
        : '';
    return `
        <div class="movie-card" onclick="showMovieProfile(${m.id})">
            ${badge}
            <img class="card-cover" src="${cover}" alt="${m.title}" loading="lazy">
            <div class="card-info">
                <div class="card-title">${m.title}</div>
                <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-top:4px;">
                    <span class="badge">${m.category === 'drama' ? 'Цуврал' : 'Вэбтун'}</span>
                    ${epCount}
                </div>
            </div>
        </div>
    `;
}

function renderHomeMovies() {
    let trendingGrid = document.getElementById('grid-trending');
    let newGrid = document.getElementById('grid-new');

    // Trend: views-аар эрэмбэлж бүх кино
    if (trendingGrid) {
        let trending = [...movies].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10);
        trendingGrid.innerHTML = trending.length > 0
            ? trending.map(createMovieCard).join('')
            : '<p style="color:var(--text-muted);">Трэнд контент байхгүй байна.</p>';
    }

    // Шинэ: id-аар (сүүлд нэмэгдсэн) бүх кино
    if (newGrid) {
        let newest = [...movies].sort((a, b) => (b.id || 0) - (a.id || 0)).slice(0, 10);
        newGrid.innerHTML = newest.length > 0
            ? newest.map(createMovieCard).join('')
            : '<p style="color:var(--text-muted);">Шинэ контент байхгүй байна.</p>';
    }

    renderCarousel();
}

function renderAllMoviesPage() {
    let grid = document.getElementById('grid-all-movies');
    if (!grid) return;
    let filtered = currentActiveCategory === 'all' ? movies : movies.filter(m => m.category === currentActiveCategory);
    grid.innerHTML = filtered.length > 0 ? filtered.map(createMovieCard).join('') : '<p style="color:var(--text-muted);">Энэ ангилалд одоогоор контент байхгүй байна.</p>';
}

function filterCategory(cat, element) {
    currentActiveCategory = cat;
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    if (element) element.classList.add('active');
    renderAllMoviesPage();
}

function searchMoviesHome() {
    let val = document.getElementById('mainMovieSearchInput').value.toLowerCase();
    let tGrid = document.getElementById('grid-trending');
    let nGrid = document.getElementById('grid-new');
    let filtered = movies.filter(m => m.title.toLowerCase().includes(val));
    if (tGrid) tGrid.innerHTML = filtered.filter(m => m.isTrending).map(createMovieCard).join('');
    if (nGrid) nGrid.innerHTML = filtered.filter(m => m.isNew).map(createMovieCard).join('');
}

// ===== КИНО ДЭЛГЭРЭНГҮЙ =====
function showMovieProfile(id) {
    let m = movies.find(mv => mv.id === id);
    if (!m) return;
    currentSelectedMovieId = id;
    m.views = (m.views || 0) + 1;

    if (currentUser) {
        if (!currentUser.history) currentUser.history = [];
        currentUser.history = currentUser.history.filter(hid => hid !== id);
        currentUser.history.unshift(id);
        if (currentUser.history.length > 8) currentUser.history = currentUser.history.slice(0, 8);
    }
    saveData();

    document.getElementById('mProfType').innerText = m.category === 'drama' ? 'ЦУВРАЛ КИНО' : 'ВЭБТУН / КОМИК';
    document.getElementById('mProfTitle').innerText = m.title;
    document.getElementById('mProfDesc').innerText = m.desc;
    document.getElementById('mProfStatus').innerText = m.status;
    document.getElementById('mProfViews').innerText = m.views.toLocaleString();
    document.getElementById('mProfPrice').innerText = m.price === 0 ? 'Үнэгүй' : `${m.price.toLocaleString()} ₮`;

    let cover = m.cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500';
    document.getElementById('mProfCoverContainer').innerHTML = `<img src="${cover}" alt="cover">`;

    // Видео тоглуулагчийг нуух
    closeVideoPlayer();
    renderMovieActionButtons(m);
    showPage('movieProfilePage');
    renderRecommendedMovies(id);
}

function isVipActive(user) {
    if (!user || !user.vipExpires) return false;
    return user.vipExpires > Date.now();
}

function renderMovieActionButtons(m) {
    let container = document.getElementById('movieActionButtonsContainer');
    let epBlock = document.getElementById('episodesBlockContainer');
    container.innerHTML = '';

    if (m.price === 0) {
        container.innerHTML = `<span style="color:#10b981;font-weight:bold;"><i class="fas fa-unlock"></i> Үнэгүй үзэх боломжтой</span>`;
        if (epBlock) epBlock.classList.remove('hidden');
        renderEpisodesList(m.episodes);
        return;
    }

    if (!currentUser) {
        container.innerHTML = `<button class="btn-main" onclick="openModal('loginModal')"><i class="fas fa-sign-in-alt"></i> Нэвтэрч үзэх</button>`;
        if (epBlock) epBlock.classList.add('hidden');
        return;
    }

    let hasVip = isVipActive(currentUser);
    let hasRented = currentUser.rentedMovies && currentUser.rentedMovies.includes(m.code);

    if (hasVip || hasRented) {
        container.innerHTML = `<span style="color:var(--vip-color);font-weight:bold;"><i class="fas fa-check-circle"></i> Үзэх эрх нээлттэй ${hasVip ? '(VIP)' : '(Түрээслэсэн)'}</span>`;
        if (epBlock) epBlock.classList.remove('hidden');
        renderEpisodesList(m.episodes);
    } else {
        container.innerHTML = `
            <button class="btn-vip" onclick="showPage('vipPage')"><i class="fas fa-crown"></i> VIP авах</button>
            <button class="btn-main" onclick="rentMovieDirect('${m.code}', ${m.price})"><i class="fas fa-key"></i> Түрээслэх (${m.price.toLocaleString()} ₮)</button>
        `;
        if (epBlock) epBlock.classList.add('hidden');
    }
}

function renderEpisodesList(episodes) {
    let grid = document.getElementById('mProfEpisodesGrid');
    if (!grid) return;
    if (!episodes || episodes.length === 0) {
        grid.innerHTML = `<p style="color:var(--text-muted);font-size:12px;">Анги одоогоор оруулаагүй байна.</p>`;
        return;
    }

    let sorted = [...episodes].sort((a, b) => a.num - b.num);
    grid.innerHTML = sorted.map(ep => `
        <button class="ep-btn" id="epBtn-${ep.num}" onclick="playEpisode(${ep.num}, '${ep.file}', '${ep.title || ep.num + '-р анги'}')">
            <i class="fas fa-play" style="font-size:10px;"></i><br>
            Анги ${ep.num}
            ${ep.title ? `<br><span style="font-size:10px;font-weight:400;color:var(--text-muted);">${ep.title}</span>` : ''}
        </button>
    `).join('');
}

// ===== ВИДЕО ТОГЛУУЛАГЧ - Засварласан =====
function playEpisode(num, file, title) {
    let videoPlayerBox = document.getElementById('videoPlayerBox');
    let myVideo = document.getElementById('myVideo');
    let nowPlaying = document.getElementById('videoNowPlayingTitle');

    if (!file || file === 'undefined' || file === '') {
        showToast('Видео файл байхгүй байна.', 'error');
        return;
    }

    if (videoPlayerBox && myVideo) {
        videoPlayerBox.classList.remove('hidden');
        myVideo.src = file;
        myVideo.load();
        myVideo.play().catch(e => {
            console.log('Автоматаар тоглуулж чадсангүй:', e);
        });

        if (nowPlaying) nowPlaying.innerHTML = `<i class="fas fa-play-circle"></i> Анги ${num} ${title ? '- ' + title : ''} тоглуулж байна...`;

        // Идэвхтэй товчийг тэмдэглэх
        document.querySelectorAll('.ep-btn').forEach(btn => btn.classList.remove('active-ep'));
        let activeBtn = document.getElementById(`epBtn-${num}`);
        if (activeBtn) activeBtn.classList.add('active-ep');

        // Тоглуулагч руу скролл хийх
        setTimeout(() => {
            videoPlayerBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
    }
}

function closeVideoPlayer() {
    let videoPlayerBox = document.getElementById('videoPlayerBox');
    let myVideo = document.getElementById('myVideo');
    if (videoPlayerBox) videoPlayerBox.classList.add('hidden');
    if (myVideo) {
        myVideo.pause();
        myVideo.src = '';
    }
    document.querySelectorAll('.ep-btn').forEach(btn => btn.classList.remove('active-ep'));
}

function goBackToContent() {
    closeVideoPlayer();
    if (currentActiveCategory !== 'all') showPage('allMoviesPage');
    else showPage('homePage');
}

// ===== VIP БА ТҮРЭЭС ТӨЛБӨР =====
let activePaymentType = null;
let pendingCode = '';
let pendingAmount = 0;

function buyVipPackageAction(name, price, code) {
    if (!currentUser) return openModal('loginModal');
    activePaymentType = 'VIP';
    pendingCode = code;
    pendingAmount = price;

    document.getElementById('payAmount').innerText = `${price.toLocaleString()} ₮`;
    document.getElementById('payDetail').innerText = `${code}-${currentUser.phone}`;
    openModal('paymentModal');
}

function rentMovieDirect(movieCode, price) {
    if (!currentUser) return openModal('loginModal');
    activePaymentType = 'RENT';
    pendingCode = movieCode;
    pendingAmount = price;

    document.getElementById('payAmount').innerText = `${price.toLocaleString()} ₮`;
    document.getElementById('payDetail').innerText = `${movieCode}-${currentUser.phone}`;
    openModal('paymentModal');
}

function copyText(elementId) {
    let el = document.getElementById(elementId);
    if (!el) return;
    let text = el.innerText.replace('Хуулах', '').trim();
    navigator.clipboard.writeText(text).then(() => {
        showToast('Амжилттай хуулагдлаа: ' + text);
    }).catch(() => {
        showToast('Хуулж чадсангүй.', 'error');
    });
}

async function confirmPaymentSubmit() {
    let newRequest = {
        type: 'PAYMENT',
        paymentType: activePaymentType, code: pendingCode,
        amount: pendingAmount, userId: currentUser.id,
        userEmail: currentUser.email,
        userName: currentUser.name, userPhone: currentUser.phone,
        status: 'pending', createdAt: new Date().toISOString()
    };
    const { data: inserted, error } = await supabaseClient.from('requests').insert(newRequest).select().single();
    if (error) { console.error('Supabase request insert алдаа:', error); showToast('Хүсэлт илгээхэд алдаа гарлаа!', 'error'); return; }
    requests.push(inserted);
    saveData();
    closeModal('paymentModal');
    updateRequestBadge();
    showToast('Төлбөрийн хүсэлт илгээгдлээ. Админ шалгаж эрхийг нээнэ.');
}

// ===== ПРОФАЙЛ =====
function renderUserProfile() {
    if (!currentUser) return;
    document.getElementById('profileNameField').innerText = currentUser.name;
    document.getElementById('profileEmail').innerText = currentUser.email;
    document.getElementById('profilePhoneField').innerText = currentUser.phone || 'Заагаагүй';
    document.getElementById('profileMainImg').src = currentUser.avatar || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';

    let roleText = '👤 Хэрэглэгч';
    if (currentUser.role === 'admin') roleText = '⚙️ Админ';
    if (currentUser.role === 'moderator') roleText = '✒️ Модератор';
    document.getElementById('profileRoleBadge').innerText = roleText;

    if (isVipActive(currentUser)) {
        document.getElementById('profileVipStatus').innerText = '👑 VIP Идэвхтэй';
        document.getElementById('profileVipTimeValue').innerText = new Date(currentUser.vipExpires).toLocaleDateString('mn-MN');
    } else {
        document.getElementById('profileVipStatus').innerText = 'Ердийн хэрэглэгч';
        document.getElementById('profileVipTimeValue').innerText = 'Хугацаа дууссан эсвэл аваагүй';
    }

    let rentedGrid = document.getElementById('profileRentedGrid');
    let renteds = movies.filter(m => currentUser.rentedMovies && currentUser.rentedMovies.includes(m.code));
    if (rentedGrid) rentedGrid.innerHTML = renteds.length > 0 ? renteds.map(createMovieCard).join('') : '<p style="color:var(--text-muted);font-size:12px;padding:10px;">Түрээсэлсэн кино байхгүй.</p>';

    let historyGrid = document.getElementById('profileHistoryGrid');
    let historyList = (currentUser.history || []).map(hid => movies.find(m => m.id === hid)).filter(Boolean);
    if (historyGrid) historyGrid.innerHTML = historyList.length > 0 ? historyList.map(createMovieCard).join('') : '<p style="color:var(--text-muted);font-size:12px;padding:10px;">Үзсэн түүх байхгүй.</p>';
}

function openProfileEditBox() {
    document.getElementById('editProfileName').value = currentUser.name;
    document.getElementById('editProfilePhone').value = currentUser.phone || '';
    tempSelectedAvatarUrl = currentUser.avatar || '';
    let statusEl = document.getElementById('editAvatarStatus');
    if (statusEl) statusEl.innerText = 'Сонгоогүй байна.';
    openModal('profileEditModal');
}

function previewUserAvatarFile(event) {
    let file = event.target.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function (e) {
            tempSelectedAvatarUrl = e.target.result;
            let statusEl = document.getElementById('editAvatarStatus');
            if (statusEl) statusEl.innerText = `✅ Сонгогдлоо: ${file.name}`;
        };
        reader.readAsDataURL(file);
    }
}

async function saveUserProfileChanges() {
    let newName = document.getElementById('editProfileName').value.trim();
    let newPhone = document.getElementById('editProfilePhone').value.trim();
    if (!newName || !newPhone) return showToast('Талбаруудыг бүрэн бөглөнө үү!', 'error');

    let updatedFields = { name: newName, phone: newPhone };
    if (tempSelectedAvatarUrl) updatedFields.avatar = tempSelectedAvatarUrl;

    // ✅ ЗАСВАР: localStorage-д хадгалаад зогсохгүй Supabase-д бодитоор update хийнэ
    // (өмнө нь зөвхөн currentUser объект болон localStorage-д л хадгалагдаж,
    // Supabase-д очдоггүй байсан тул хуудас дахин ачаалахад/өөр төхөөрөмжөөс орвол алга болдог байсан)
    const { error } = await supabaseClient
        .from('profile')
        .update(updatedFields)
        .eq('id', currentUser.id);

    if (error) {
        console.error('Профайл шинэчлэх алдаа:', error);
        showToast('Профайл хадгалахад алдаа гарлаа!', 'error');
        return;
    }

    currentUser.name = newName;
    currentUser.phone = newPhone;
    if (tempSelectedAvatarUrl) currentUser.avatar = tempSelectedAvatarUrl;

    let idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) users[idx] = currentUser;
    sessionStorage.setItem('nova_current_user', JSON.stringify(currentUser));

    closeModal('profileEditModal');
    checkAuthUI();
    renderUserProfile();
    showToast('Мэдээлэл амжилттай шинэчлэгдлээ!');
}

// ===== НУУЦ ҮГ ХАРУУЛАХ/НУУХ =====
function togglePasswordVisibility(inputId, iconId) {
    let input = document.getElementById(inputId);
    let icon = document.getElementById(iconId);
    if (input && icon) {
        if (input.type === 'password') {
            input.type = 'text';
            icon.classList.replace('fa-eye', 'fa-eye-slash');
        } else {
            input.type = 'password';
            icon.classList.replace('fa-eye-slash', 'fa-eye');
        }
    }
}

// ===== НУУЦ ҮГ СЭРГЭЭХ - Supabase Auth имэйл линк системтэй =====
function openForgotModal() {
    closeModal('loginModal');

    // Reset алхмуудыг
    ['forgotStep1', 'forgotStep2', 'forgotStep3'].forEach(id => {
        let el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    });
    let step1 = document.getElementById('forgotStep1');
    if (step1) step1.classList.remove('hidden');

    // Form цэвэрлэх
    let emailEl = document.getElementById('forgotEmail');
    if (emailEl) emailEl.value = '';

    openModal('forgotModal');
}

// ✅ ЗАСВАР: EmailJS/OTP-ийн оронд Supabase Auth-ийн өөрийн "нууц үг сэргээх" имэйл
// системийг ашиглана. Supabase сервер дээрээсээ имэйл илгээж, линк дээр дарахад
// хэрэглэгчийг түр session-той болгоно (PASSWORD_RECOVERY event, window.onload-д бариад байгаа).
async function recoverPasswordLogic() {
    let email = document.getElementById('forgotEmail').value.trim();
    if (!email) return showToast('Имэйл хаягаа оруулна уу!', 'error');

    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname
    });

    if (error) {
        console.error('Нууц үг сэргээх линк илгээх алдаа:', error);
        showToast('Линк илгээхэд алдаа гарлаа!', 'error');
        return;
    }

    document.getElementById('forgotStep1').classList.add('hidden');
    document.getElementById('forgotStep2').classList.remove('hidden');
    let otpEmailEl = document.getElementById('recoveryTargetEmail');
    if (otpEmailEl) otpEmailEl.innerText = email;

    showToast('Нууц үг сэргээх линк имэйл рүү илгээгдлээ!');
}

// Хэрэглэгч имэйл доторх линк дээр дарж буцаж ирэхэд (PASSWORD_RECOVERY session-той үед)
// энэ функц дуудагдана. Supabase Auth session дотроос шууд шинэ нууц үг тохируулна.
async function resetPasswordLogic() {
    let newPass = document.getElementById('newPassInput').value;
    if (!newPass || newPass.length < 6) return showToast('Нууц үг дор хаяж 6 тэмдэгт байх ёстой!', 'error');

    const { error } = await supabaseClient.auth.updateUser({ password: newPass });

    if (error) {
        console.error('Нууц үг солих алдаа:', error);
        showToast('Нууц үг солиход алдаа гарлаа!', 'error');
        return;
    }

    showToast('Нууц үг амжилттай солигдлоо! Шинэ нууц үгээрээ нэвтэрнэ үү.');
    closeModal('forgotModal');
    await supabaseClient.auth.signOut();
    currentUser = null;
    sessionStorage.removeItem('nova_current_user');
    checkAuthUI();
    setTimeout(() => openModal('loginModal'), 500);
}

// ===== МОДЕРАТОР =====
async function submitModRequest() {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'moderator')) {
        return showToast('Зөвхөн админ эсвэл модератор хүсэлт гаргах боломжтой!', 'error');
    }
    let title = document.getElementById('modReqTitle').value.trim();
    let desc = document.getElementById('modReqDesc').value.trim();
    let price = parseInt(document.getElementById('modReqPrice').value) || 0;
    let code = document.getElementById('modReqCode').value.trim();
    let category = document.getElementById('modReqCategory').value;
    let status = document.getElementById('modReqStatus').value;

    if (!title || !code) return showToast('Нэр болон код заавал хэрэгтэй!', 'error');

    let newReq = {
        type: 'MOVIE_ADD', title, desc, price, code,
        category, status, senderName: currentUser.name, senderId: currentUser.id,
        createdAt: new Date().toISOString()
    };
    const { data: inserted, error } = await supabaseClient.from('requests').insert(newReq).select().single();
    if (error) { console.error('Supabase mod request алдаа:', error); showToast('Хүсэлт илгээхэд алдаа гарлаа!', 'error'); return; }
    requests.push(inserted);
    saveData();
    updateRequestBadge();
    document.getElementById('modReqTitle').value = '';
    document.getElementById('modReqDesc').value = '';
    document.getElementById('modReqCode').value = '';
    showToast('Кино нэмэх хүсэлтийг админд амжилттай илгээлээ!');
}

function updateRequestBadge() {
    let el = document.getElementById('reqBadgeCount');
    if (el) el.innerText = requests.filter(r => r.status === 'pending').length;
}

// ===== ADMIN =====
function switchAdminTab(tabId) {
    adminActiveTab = tabId;
    document.querySelectorAll('.admin-tabs-nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.add('hidden'));

    let tabBtnMap = { moviesTab: 'btn-tab-movies', requestsTab: 'btn-tab-requests', usersTab: 'btn-tab-users' };
    let btn = document.getElementById(tabBtnMap[tabId]);
    if (btn) btn.classList.add('active');
    let tab = document.getElementById(tabId);
    if (tab) tab.classList.remove('hidden');
    initAdminPanel();
}

function initAdminPanel() {
    if (adminActiveTab === 'moviesTab') renderAdminMovieList();
    else if (adminActiveTab === 'usersTab') renderAdminUsersTable();
    else if (adminActiveTab === 'requestsTab') renderAdminRequests();
    updateRequestBadge();
}

// Cover файл сонгох
function handleCoverFileSelect(event) {
    let file = event.target.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function (e) {
            tempSelectedCoverFile = e.target.result;
            let preview = document.getElementById('coverPreviewImg');
            let previewBox = document.getElementById('coverPreviewBox');
            if (preview) preview.src = e.target.result;
            if (previewBox) previewBox.style.display = 'block';
        };
        reader.readAsDataURL(file);
    }
}

function toggleCoverUrlInput() {
    let urlInput = document.getElementById('admCoverUrl');
    if (urlInput) {
        urlInput.style.display = urlInput.style.display === 'none' ? 'block' : 'none';
        if (urlInput.style.display === 'block') {
            urlInput.focus();
            urlInput.oninput = function () {
                tempSelectedCoverFile = this.value;
                let preview = document.getElementById('coverPreviewImg');
                let previewBox = document.getElementById('coverPreviewBox');
                if (preview && this.value) {
                    preview.src = this.value;
                    if (previewBox) previewBox.style.display = 'block';
                }
            };
        }
    }
}

// Видео файл сонгох → шууд серверийн /api/upload-video endpoint-р дамжуулан R2 руу upload хийнэ
let isVideoUploading = false;
async function handleVideoFileSelect(event) {
    let file = event.target.files[0];
    if (!file) return;

    let statusText = document.getElementById('admVideoStatusText');
    isVideoUploading = true;
    tempSelectedVideoFile = '';
    if (statusText) statusText.innerText = `⏳ "${file.name}" R2 руу хадгалж байна...`;

    try {
        let formData = new FormData();
        formData.append('video', file);

        let res = await fetch('/api/upload-video', {
            method: 'POST',
            body: formData
        });
        let result = await res.json();

        if (!res.ok || !result.url) {
            throw new Error(result.error || 'Upload амжилтгүй боллоо.');
        }

        tempSelectedVideoFile = result.url;
        if (statusText) statusText.innerText = `✅ R2-д хадгалагдлаа: ${file.name}`;
        showToast('Видео амжилттай R2 руу хадгалагдлаа!');
    } catch (err) {
        console.error('Видео upload алдаа:', err);
        if (statusText) statusText.innerText = '❌ Upload амжилтгүй боллоо. Дахин оролдоно уу.';
        showToast('Видео upload хийхэд алдаа гарлаа!', 'error');
    } finally {
        isVideoUploading = false;
    }
}

function toggleVideoUrlInput() {
    let urlInput = document.getElementById('admVideoUrl');
    if (urlInput) {
        urlInput.style.display = urlInput.style.display === 'none' ? 'block' : 'none';
        if (urlInput.style.display === 'block') {
            urlInput.focus();
            urlInput.oninput = function () {
                tempSelectedVideoFile = this.value;
                let statusText = document.getElementById('admVideoStatusText');
                if (statusText) statusText.innerText = `✅ URL оруулсан: ${this.value.substring(0, 40)}...`;
            };
        }
    }
}

function handleEpThumbSelect(event) {
    let file = event.target.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function (e) {
            tempSelectedEpThumb = e.target.result;
            let statusEl = document.getElementById('admThumbStatusText');
            if (statusEl) statusEl.innerText = `✅ Thumbnail: ${file.name}`;
        };
        reader.readAsDataURL(file);
    }
}

async function adminAddEpisodeToMovie() {
    if (!adminSelectedSeriesId) return showToast('Эхлээд жагсаалтаас кино сонгоно уу!', 'error');
    if (isVideoUploading) return showToast('Видео хадгалж дуусахыг хүлээнэ үү...', 'error');
    let num = parseInt(document.getElementById('admNewEpNumber').value);
    let epTitle = document.getElementById('admNewEpTitle')?.value.trim() || `${num}-р анги`;

    if (!num) return showToast('Ангийн дугаар заавал оруулна уу!', 'error');
    if (!tempSelectedVideoFile) return showToast('Видео файл эсвэл URL оруулна уу!', 'error');

    let m = movies.find(mv => mv.id === adminSelectedSeriesId);
    if (!m.episodes) m.episodes = [];
    if (m.episodes.some(e => e.num === num)) return showToast('Энэ ангийн дугаар аль хэдийн байна!', 'error');

    m.episodes.push({ num, title: epTitle, file: tempSelectedVideoFile, thumb: tempSelectedEpThumb });
    m.episodes.sort((a, b) => a.num - b.num);
    const { error: epErr } = await supabaseClient.from('movies').update({ episodes: m.episodes }).eq('id', adminSelectedSeriesId);
    if (epErr) console.error('Supabase episode update алдаа:', epErr);
    saveData();

    document.getElementById('admNewEpNumber').value = '';
    if (document.getElementById('admNewEpTitle')) document.getElementById('admNewEpTitle').value = '';
    document.getElementById('admVideoFileInput').value = '';
    document.getElementById('admVideoStatusText').innerText = 'Файл сонгоогүй байна.';
    if (document.getElementById('admEpThumbInput')) document.getElementById('admEpThumbInput').value = '';
    if (document.getElementById('admThumbStatusText')) document.getElementById('admThumbStatusText').innerText = 'Thumbnail сонгоогүй.';
    tempSelectedVideoFile = '';
    tempSelectedEpThumb = '';

    renderAdminMovieList();
    renderHomeMovies();
    showToast(`${m.title} кинонд Анги ${num} нэмэгдлээ!`);
}

async function adminSaveMovie() {
    let title = document.getElementById('admTitle').value.trim();
    let desc = document.getElementById('admDesc').value.trim();
    let price = parseInt(document.getElementById('admPrice').value) || 0;
    let code = document.getElementById('admManualCode').value.trim();
    let category = document.getElementById('admCategory').value;
    let status = document.getElementById('admStatus').value;

    // Cover: файлаас сонгосон > URL-с оруулсан > одоогийн утга
    let cover = tempSelectedCoverFile || document.getElementById('admCoverUrl')?.value || '';

    if (!title || !code) return showToast('Нэр болон код заавал хэрэгтэй!', 'error');

    if (adminEditingMovieId) {
        let m = movies.find(mv => mv.id === adminEditingMovieId);
        if (m) {
            m.title = title; m.desc = desc; m.price = price;
            m.code = code; m.category = category; m.status = status;
            if (cover) m.cover = cover;
            // Supabase update
            const { error } = await supabaseClient.from('movies').update({ title, desc, price, code, category, status, cover: m.cover }).eq('id', adminEditingMovieId);
            if (error) console.error('Supabase movie update алдаа:', error);
            else showToast('Киноны мэдээлэл амжилттай шинэчлэгдлээ!');
        }
        adminEditingMovieId = null;
        let btn = document.getElementById('btnAdminMovieSubmit');
        if (btn) { btn.innerText = 'Шууд нийтлэх'; btn.style.background = '#10b981'; }
    } else {
        let newMovie = {
            title, desc, price, code, category, status,
            cover: cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400',
            views: 0, episodes: [], isTrending: false, isNew: true
        };
        // Supabase insert
        const { data: inserted, error } = await supabaseClient.from('movies').insert(newMovie).select().single();
        if (error) {
            console.error('Supabase movie insert алдаа:', error);
            showToast('Кино хадгалахад алдаа гарлаа!', 'error');
            return;
        }
        movies.unshift(inserted);
        showToast('Шинэ кино амжилттай нэмэгдлээ!');
    }

    saveData();
    // Form цэвэрлэх
    ['admTitle', 'admDesc', 'admManualCode'].forEach(id => { let el = document.getElementById(id); if (el) el.value = ''; });
    document.getElementById('admPrice').value = '0';
    if (document.getElementById('admCoverUrl')) document.getElementById('admCoverUrl').value = '';
    let previewBox = document.getElementById('coverPreviewBox');
    if (previewBox) previewBox.style.display = 'none';
    tempSelectedCoverFile = '';

    renderAdminMovieList();
    renderHomeMovies();
}

function adminPrepareEditMovie(id) {
    let m = movies.find(mv => mv.id === id);
    if (!m) return;
    adminEditingMovieId = id;
    document.getElementById('admTitle').value = m.title;
    document.getElementById('admDesc').value = m.desc;
    document.getElementById('admPrice').value = m.price;
    document.getElementById('admManualCode').value = m.code;
    document.getElementById('admCategory').value = m.category;
    document.getElementById('admStatus').value = m.status;

    if (m.cover) {
        tempSelectedCoverFile = m.cover;
        let preview = document.getElementById('coverPreviewImg');
        let previewBox = document.getElementById('coverPreviewBox');
        if (preview) preview.src = m.cover;
        if (previewBox) previewBox.style.display = 'block';
    }

    let btn = document.getElementById('btnAdminMovieSubmit');
    if (btn) { btn.innerText = 'Өөрчлөлтийг хадгалах'; btn.style.background = '#3b82f6'; }

    // Movies tab руу scroll
    switchAdminTab('moviesTab');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Засах горим: ${m.title}`);
}

function adminSelectMovieForEpisodes(id) {
    let m = movies.find(mv => mv.id === id);
    if (!m) return;
    adminSelectedSeriesId = id;
    let display = document.getElementById('admSelectedSeriesDisplay');
    if (display) display.innerHTML = `✅ Сонгогдсон: <strong>${m.title}</strong> (${m.code}) - ${m.episodes ? m.episodes.length : 0} анги`;
}

function renderAdminMovieList() {
    let container = document.getElementById('adminMovieList');
    if (!container) return;
    if (movies.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:10px;">Кино байхгүй байна.</p>';
        return;
    }
    container.innerHTML = movies.map(m => {
        let epList = (m.episodes && m.episodes.length > 0)
            ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #334155;">
                <div style="font-size:11px;color:var(--text-muted);margin-bottom:5px;">Ангиуд:</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                    ${m.episodes.map(ep => `
                        <div style="display:flex;align-items:center;gap:3px;background:#1e3a8a;padding:3px 6px;border-radius:4px;">
                            <span style="font-size:11px;color:#93c5fd;">${ep.num}-р анги</span>
                            <button onclick="adminDeleteEpisode(${m.id},${ep.num})" title="Устгах" style="background:#ef4444;color:#fff;border:none;width:16px;height:16px;border-radius:3px;cursor:pointer;font-size:10px;line-height:1;padding:0;">×</button>
                        </div>
                    `).join('')}
                </div>
              </div>`
            : '<div style="font-size:11px;color:var(--text-muted);margin-top:5px;">Анги байхгүй</div>';

        return `
        <div style="margin-bottom:8px;background:var(--bg-dark);padding:10px;border-radius:6px;border:1px solid var(--border-color);">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:10px;">
                    ${m.cover ? `<img src="${m.cover}" style="width:40px;height:55px;object-fit:cover;border-radius:4px;">` : '<div style="width:40px;height:55px;background:#334155;border-radius:4px;"></div>'}
                    <div>
                        <strong style="font-size:13px;">${m.title}</strong>
                        <div style="font-size:11px;color:var(--text-muted);">${m.code} · ${m.episodes ? m.episodes.length : 0} анги · ${m.price === 0 ? 'Үнэгүй' : m.price.toLocaleString() + ' ₮'}</div>
                    </div>
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button onclick="adminSelectMovieForEpisodes(${m.id})" style="background:#8b5cf6;color:#fff;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;">Анги+</button>
                    <button onclick="adminPrepareEditMovie(${m.id})" style="background:#f59e0b;color:#000;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600;">Засах</button>
                    <button onclick="adminDeleteMovie(${m.id})" style="background:#ef4444;color:#fff;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:11px;">Устгах</button>
                </div>
            </div>
            ${epList}
        </div>
        `;
    }).join('');
}

async function adminDeleteMovie(id) {
    if (!confirm('Та устгахдаа итгэлтэй байна уу?')) return;
    const { error } = await supabaseClient.from('movies').delete().eq('id', id);
    if (error) { console.error('Supabase delete алдаа:', error); showToast('Устгахад алдаа гарлаа!', 'error'); return; }
    movies = movies.filter(m => m.id !== id);
    if (adminSelectedSeriesId === id) {
        adminSelectedSeriesId = null;
        let display = document.getElementById('admSelectedSeriesDisplay');
        if (display) display.innerText = 'Кино сонгогдоогүй байна.';
    }
    saveData();
    renderAdminMovieList();
    renderHomeMovies();
    showToast('Кино устгагдлаа.');
}

// ===== ХЭРЭГЛЭГЧДИЙН ХҮСНЭГТ =====
function renderAdminUsersTable() {
    let tbody = document.getElementById('adminUsersTableBody');
    if (!tbody) return;
    tbody.innerHTML = users.map((u, idx) => {
        let vipText = u.vipExpires && u.vipExpires > Date.now()
            ? `<span style="color:#10b981;">Идэвхтэй (${new Date(u.vipExpires).toLocaleDateString('mn-MN')})</span>`
            : '<span style="color:var(--text-muted);">Ердийн</span>';

        // email-ийг identifier болгон ашиглана (Supabase-д найдвартай)
        let safeEmail = encodeURIComponent(u.email);

        let actionButtons = u.role !== 'admin' ? `
            <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
                ${u.role === 'moderator'
                    ? `<button onclick="changeUserRole('${u.email}','user')" style="background:#d97706;color:#fff;padding:4px 8px;font-size:11px;border:none;border-radius:4px;cursor:pointer;">Mod цуцлах</button>`
                    : `<button onclick="changeUserRole('${u.email}','moderator')" style="background:#3b82f6;color:#fff;padding:4px 8px;font-size:11px;border:none;border-radius:4px;cursor:pointer;">Mod болгох</button>`
                }
                <input type="number" id="vipDays-${idx}" placeholder="Хоног" style="width:60px;padding:4px;font-size:11px;background:#0f172a;border:1px solid #334155;color:#fff;border-radius:4px;">
                <button onclick="adminGiveVipDays('${u.email}',${idx})" style="background:#10b981;color:#fff;padding:4px 8px;font-size:11px;border:none;border-radius:4px;cursor:pointer;">VIP өгөх</button>
                <button onclick="adminApprovePayment('${u.email}')" style="background:#8b5cf6;color:#fff;padding:4px 8px;font-size:11px;border:none;border-radius:4px;cursor:pointer;">Түрээс нээх</button>
            </div>
        ` : `<span style="color:var(--vip-color);font-weight:600;">Үндсэн Админ</span>`;

        return `
            <tr>
                <td><img src="${u.avatar || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'}" style="width:28px;height:28px;border-radius:50%;margin-right:8px;vertical-align:middle;">${u.name}</td>
                <td>${u.email}</td>
                <td>${u.phone || '-'}</td>
                <td><span class="badge" style="background:#475569;color:#fff;">${(u.role || 'user').toUpperCase()}</span></td>
                <td>${vipText}</td>
                <td>${actionButtons}</td>
            </tr>
        `;
    }).join('');
}

async function adminGiveVipDays(userEmail, idx) {
    let dayInput = document.getElementById(`vipDays-${idx}`);
    let days = parseInt(dayInput.value);
    if (!days || days <= 0) return showToast('Зөв хоногийн тоо оруулна уу!', 'error');
    let u = users.find(us => us.email === userEmail);
    if (u) {
        let current = u.vipExpires && u.vipExpires > Date.now() ? u.vipExpires : Date.now();
        u.vipExpires = current + days * 24 * 60 * 60 * 1000;
        saveData();
        const { error } = await supabaseClient
            .from('profile')
            .update({ vipExpires: u.vipExpires })
            .eq('email', userEmail);
        if (error) console.error('Supabase VIP update алдаа:', error);
        renderAdminUsersTable();
        dayInput.value = '';
        showToast(`${u.name} хэрэглэгчид ${days} хоногийн VIP нэмлээ!`);
    }
}

async function adminApprovePayment(userEmail) {
    let u = users.find(us => us.email === userEmail);
    if (!u) return;
    let pendingPayments = requests.filter(r => r.userEmail === userEmail && r.type === 'PAYMENT' && r.status === 'pending');
    if (pendingPayments.length === 0) return showToast('Энэ хэрэглэгчид хүлээгдэж байгаа төлбөрийн хүсэлт байхгүй байна.', 'error');

    for (let r of pendingPayments) {
        if (r.paymentType === 'VIP') {
            let vipDays = r.code === 'VIP-1M' ? 30 : r.code === 'VIP-3M' ? 90 : r.code === 'VIP-YEAR' ? 365 : 3650;
            let current = u.vipExpires && u.vipExpires > Date.now() ? u.vipExpires : Date.now();
            u.vipExpires = current + vipDays * 24 * 60 * 60 * 1000;
            await supabaseClient.from('profile').update({ vipExpires: u.vipExpires }).eq('email', userEmail);
        } else if (r.paymentType === 'RENT') {
            if (!u.rentedMovies) u.rentedMovies = [];
            if (!u.rentedMovies.includes(r.code)) u.rentedMovies.push(r.code);
            await supabaseClient.from('profile').update({ rentedMovies: u.rentedMovies }).eq('email', userEmail);
        }
        r.status = 'approved';
        await supabaseClient.from('requests').update({ status: 'approved' }).eq('id', r.id);
    }
    saveData();
    renderAdminUsersTable();
    showToast(`${u.name} хэрэглэгчийн ${pendingPayments.length} хүсэлт баталгаажлаа!`);
}

function changeUserRole(userEmail, newRole) {
    let u = users.find(us => us.email === userEmail);
    if (u) {
        u.role = newRole;
        saveData();
        supabaseClient.from('profile').update({ role: newRole }).eq('email', userEmail)
            .then(({ error }) => { if (error) console.error('Supabase role update алдаа:', error); });
        renderAdminUsersTable();
        checkAuthUI();
        showToast(`${u.name} → ${newRole === 'moderator' ? 'Модератор болголлоо ✅' : 'Энгийн хэрэглэгч болголлоо'}`);
    }
}

// ===== ХҮСЭЛТҮҮД ХАРАХ =====
function renderAdminRequests() {
    let container = document.getElementById('adminRequestsList');
    if (!container) return;

    let pendingReqs = requests.filter(r => r.status === 'pending');
    if (pendingReqs.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:20px;">Шинэ хүсэлт ирээгүй байна.</p>';
        return;
    }

    container.innerHTML = pendingReqs.map(r => {
        if (r.type === 'PAYMENT') {
            return `
                <div class="request-card" style="border-left:4px solid var(--vip-color);">
                    <div class="request-header">
                        <strong>💰 ТӨЛБӨРИЙН ХҮСЭЛТ</strong>
                        <span class="badge" style="background:#1e3a8a;color:#fff;">${r.paymentType || 'PAYMENT'}</span>
                    </div>
                    <p>Хэрэглэгч: <strong>${r.userName}</strong> (Утас: ${r.userPhone})</p>
                    <p>Код: <strong>${r.code}</strong> · Дүн: <strong style="color:#10b981;">${r.amount?.toLocaleString()} ₮</strong></p>
                    <p style="font-size:11px;color:var(--text-muted);">${new Date(r.createdAt).toLocaleString('mn-MN')}</p>
                    <div style="display:flex;gap:10px;margin-top:10px;">
                        <button onclick="approveRequest(${r.id})" style="background:#10b981;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;font-weight:bold;">✅ Баталгаажуулах</button>
                        <button onclick="rejectRequest(${r.id})" style="background:#ef4444;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;">❌ Татгалзах</button>
                    </div>
                </div>
            `;
        } else if (r.type === 'MOVIE_ADD') {
            return `
                <div class="request-card" style="border-left:4px solid var(--primary);">
                    <div class="request-header">
                        <strong>🎬 КИНО НЭМЭХ ХҮСЭЛТ</strong>
                        <span class="badge">${r.category === 'drama' ? 'Цуврал' : 'Вэбтун'}</span>
                    </div>
                    <h4>${r.title} (${r.code})</h4>
                    <p style="color:var(--text-muted);font-size:13px;">${r.desc}</p>
                    <p>Үнэ: <strong>${r.price === 0 ? 'Үнэгүй' : r.price.toLocaleString() + ' ₮'}</strong> · Илгээсэн: <strong>${r.senderName}</strong></p>
                    <div style="display:flex;gap:10px;margin-top:10px;">
                        <button onclick="approveMovieRequest(${r.id})" style="background:#10b981;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;font-weight:bold;">✅ Нийтлэх</button>
                        <button onclick="rejectRequest(${r.id})" style="background:#ef4444;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;">❌ Татгалзах</button>
                    </div>
                </div>
            `;
        } else if (r.type === 'EPISODE_ADD') {
            return `
                <div class="request-card" style="border-left:4px solid #8b5cf6;">
                    <div class="request-header">
                        <strong>📺 АНГИ НЭМЭХ ХҮСЭЛТ</strong>
                        <span class="badge" style="background:#8b5cf6;color:#fff;">Анги ${r.epNum}</span>
                    </div>
                    <h4>${r.movieTitle} · <span style="color:var(--text-muted);font-size:13px;">${r.epTitle}</span></h4>
                    <p style="font-size:12px;color:var(--text-muted);">Видео: <a href="${r.videoUrl}" target="_blank" style="color:var(--primary);">${r.videoUrl.substring(0, 50)}...</a></p>
                    <p style="font-size:12px;">Илгээсэн: <strong>${r.senderName}</strong> · ${new Date(r.createdAt).toLocaleString('mn-MN')}</p>
                    <div style="display:flex;gap:10px;margin-top:10px;">
                        <button onclick="approveEpisodeRequest(${r.id})" style="background:#10b981;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;font-weight:bold;">✅ Нэмэх</button>
                        <button onclick="rejectRequest(${r.id})" style="background:#ef4444;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;">❌ Татгалзах</button>
                    </div>
                </div>
            `;
        }
        return '';
    }).join('');
}

async function approveRequest(reqId) {
    let r = requests.find(req => req.id === reqId);
    if (!r) return;
    let u = users.find(us => us.id === r.userId);
    if (u) {
        if (r.paymentType === 'VIP') {
            let days = r.code === 'VIP-1M' ? 30 : r.code === 'VIP-3M' ? 90 : r.code === 'VIP-YEAR' ? 365 : 3650;
            let current = u.vipExpires && u.vipExpires > Date.now() ? u.vipExpires : Date.now();
            u.vipExpires = current + days * 24 * 60 * 60 * 1000;
            await supabaseClient.from('profile').update({ vipExpires: u.vipExpires }).eq('email', u.email);
        } else if (r.paymentType === 'RENT') {
            if (!u.rentedMovies) u.rentedMovies = [];
            if (!u.rentedMovies.includes(r.code)) u.rentedMovies.push(r.code);
            await supabaseClient.from('profile').update({ rentedMovies: u.rentedMovies }).eq('email', u.email);
        }
    }
    r.status = 'approved';
    await supabaseClient.from('requests').update({ status: 'approved' }).eq('id', reqId);
    saveData();
    renderAdminRequests();
    updateRequestBadge();
    showToast('Хүсэлт баталгаажлаа!');
}

async function approveMovieRequest(reqId) {
    let r = requests.find(req => req.id === reqId);
    if (!r) return;
    let newMovie = {
        title: r.title, desc: r.desc, price: r.price,
        code: r.code, category: r.category, status: r.status,
        cover: r.cover || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400',
        views: 0, episodes: [], isTrending: false, isNew: true
    };
    const { data: inserted, error } = await supabaseClient.from('movies').insert(newMovie).select().single();
    if (error) { console.error('Supabase movie approve алдаа:', error); showToast('Кино нэмэхэд алдаа гарлаа!', 'error'); return; }
    movies.unshift(inserted);
    r.status = 'approved';
    await supabaseClient.from('requests').update({ status: 'approved' }).eq('id', reqId);
    saveData();
    renderAdminRequests();
    renderHomeMovies();
    updateRequestBadge();
    showToast('Кино нийтлэгдлээ!');
}

async function approveEpisodeRequest(reqId) {
    let r = requests.find(req => req.id === reqId);
    if (!r) return;
    let m = movies.find(mv => mv.id === r.movieId);
    if (!m) return showToast('Кино олдсонгүй!', 'error');
    if (!m.episodes) m.episodes = [];
    if (m.episodes.some(e => e.num === r.epNum)) return showToast('Энэ ангийн дугаар аль хэдийн байна!', 'error');
    m.episodes.push({ num: r.epNum, title: r.epTitle, file: r.videoUrl, thumb: '' });
    m.episodes.sort((a, b) => a.num - b.num);
    await supabaseClient.from('movies').update({ episodes: m.episodes }).eq('id', r.movieId);
    r.status = 'approved';
    await supabaseClient.from('requests').update({ status: 'approved' }).eq('id', reqId);
    saveData();
    renderAdminRequests();
    renderHomeMovies();
    updateRequestBadge();
    showToast(`${m.title} кинонд Анги ${r.epNum} нэмэгдлээ!`);
}

async function adminDeleteEpisode(movieId, epNum) {
    if (!confirm(`Анги ${epNum}-г устгахдаа итгэлтэй байна уу?`)) return;
    let m = movies.find(mv => mv.id === movieId);
    if (!m) return;
    m.episodes = m.episodes.filter(e => e.num !== epNum);
    const { error } = await supabaseClient.from('movies').update({ episodes: m.episodes }).eq('id', movieId);
    if (error) console.error('Supabase ep delete алдаа:', error);
    saveData();
    renderAdminMovieList();
    showToast(`Анги ${epNum} устгагдлаа.`);
}

async function rejectRequest(reqId) {
    let r = requests.find(req => req.id === reqId);
    if (r) {
        r.status = 'rejected';
        await supabaseClient.from('requests').update({ status: 'rejected' }).eq('id', reqId);
        saveData();
        renderAdminRequests();
        updateRequestBadge();
        showToast('Хүсэлт татгалзагдлаа.', 'error');
    }
}

// ===== SUPABASE ИНТЕГРАЦИ (Тохируулсны дараа ашиглана) =====
// Энэ хэсгийг Supabase project үүсгэж тохируулсны дараа uncomment хийнэ

/*
async function loadMoviesFromSupabase() {
    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/movies?select=*&order=created_at.desc`, {
            headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
        });
        const data = await res.json();
        if (Array.isArray(data)) {
            movies = data;
            renderHomeMovies();
        }
    } catch (err) { console.error('Supabase алдаа:', err); }
}

async function saveMovieToSupabase(movie) {
    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/movies`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(movie)
        });
        return await res.json();
    } catch (err) { console.error('Supabase хадгалах алдаа:', err); }
}

// Cloudflare R2 руу файл upload хийх
// R2 нь S3-compatible API дэмждэг. Presigned URL ашиглана.
async function uploadToR2(file, fileName) {
    // Энэ function-г server-side (Edge Function) дээр ажиллуулах ёстой
    // Client-дэс шууд R2 руу upload хийхэд presigned URL хэрэгтэй
    const presignedRes = await fetch(`${SUPABASE_URL}/functions/v1/get-r2-upload-url`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ fileName, fileType: file.type })
    });
    const { uploadUrl, publicUrl } = await presignedRes.json();

    await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file
    });

    return publicUrl;
}
*/
async function loadInitialDataFromSupabase() {
    // movies
    const { data: moviesData, error: moviesErr } = await supabaseClient
        .from('movies')
        .select('*')
        .order('id', { ascending: false });
    if (!moviesErr && Array.isArray(moviesData)) {
        movies = moviesData;
    }

    // profile
    const { data: usersData, error: usersErr } = await supabaseClient
        .from('profile')
        .select('*');
    if (!usersErr && Array.isArray(usersData)) {
        users = usersData;
    }

    // requests
    const { data: reqData, error: reqErr } = await supabaseClient
        .from('requests')
        .select('*');
    if (!reqErr && Array.isArray(reqData)) {
        requests = reqData;
    }

    renderHomeMovies();
    renderAllMoviesPage();
}