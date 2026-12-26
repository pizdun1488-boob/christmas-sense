import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=7';

try {
    if (window.top !== window.self) {
        window.top.location = window.self.location;
    }
} catch {
    document.documentElement.style.display = 'none';
}

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const state = {
    session: null,
    user: null,
    profile: null
};

export function esc(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

export function toast(message, type = 'info') {
    let root = document.getElementById('toast-root');
    if (!root) {
        root = document.createElement('div');
        root.id = 'toast-root';
        document.body.appendChild(root);
    }
    const item = document.createElement('div');
    item.className = `toast toast-${type}`;
    item.textContent = message;
    root.appendChild(item);
    requestAnimationFrame(() => item.classList.add('show'));
    setTimeout(() => {
        item.classList.remove('show');
        setTimeout(() => item.remove(), 250);
    }, 3800);
}

export function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

export function daysLeft(expiresAt) {
    if (!expiresAt) return 0;
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 0;
    return Math.ceil(ms / 86400000);
}

export function isStaff(profile) {
    return !!profile && !profile.banned && (profile.role === 'owner' || profile.role === 'moderator');
}

export function isOwner(profile) {
    return !!profile && !profile.banned && profile.role === 'owner';
}

export function hasActiveSubscription(profile) {
    if (!profile || profile.banned) return false;
    if (profile.role === 'owner') return true;
    return !!profile.subscription_expires_at && new Date(profile.subscription_expires_at).getTime() > Date.now();
}

export function roleBadge(role) {
    const r = String(role || 'member');
    const label = r.charAt(0).toUpperCase() + r.slice(1);
    return `<span class="badge badge-${esc(r)}">${esc(label)}</span>`;
}

export function safeAvatarUrl(url) {
    if (!url) return '';
    const value = String(url);
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-z0-9+/=]+$/i.test(value)) return value;
    if (/^https:\/\//i.test(value)) return value;
    return '';
}

function avatarHue(name) {
    let hash = 0;
    for (const ch of String(name || '?')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    return hash % 360;
}

export function avatarMarkup(profileOrName, avatarUrl, extraClass = '') {
    let name = '?';
    let url = avatarUrl;
    if (profileOrName && typeof profileOrName === 'object') {
        name = profileOrName.username || '?';
        url = profileOrName.avatar_url;
    } else if (profileOrName != null) {
        name = String(profileOrName);
    }
    const safe = safeAvatarUrl(url);
    if (safe) {
        return `<span class="avatar ${esc(extraClass)}"><img src="${esc(safe)}" alt="${esc(name)} avatar"></span>`;
    }
    const hue = avatarHue(name);
    return `<span class="avatar ${esc(extraClass)}" style="--avatar-hue:${hue}">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

export async function imageFileToAvatar(file, size = 192) {
    if (!file) throw new Error('Choose an image file.');
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
    if (file.size > 8 * 1024 * 1024) throw new Error('Image is too large (max 8 MB).');
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read the image.'));
        reader.readAsDataURL(file);
    });
    const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#160d10';
    ctx.fillRect(0, 0, size, size);
    const side = Math.min(image.width, image.height);
    const sx = (image.width - side) / 2;
    const sy = (image.height - side) / 2;
    ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.86);
}

export function safeNext(fallback = 'account.html') {
    const raw = new URLSearchParams(location.search).get('next');
    if (!raw) return fallback;
    // Only internal .html pages with an optional simple query string are allowed.
    if (!/^(index|account|admin|chat|forum|thread|login|register)\.html(\?[a-zA-Z0-9_=%&.-]*)?$/.test(raw)) return fallback;
    return raw;
}

export async function refreshProfile() {
    if (!state.user) {
        state.profile = null;
        return null;
    }
    const { data, error } = await sb
        .from('profiles')
        .select('*')
        .eq('id', state.user.id)
        .maybeSingle();
    if (error) {
        console.warn('profile load failed', error.message);
        state.profile = null;
    } else {
        state.profile = data;
    }
    updateNav();
    return state.profile;
}

export function updateNav() {
    const loggedIn = !!state.session;
    const profile = state.profile;

    const navLinks = document.getElementById('nav-links');
    if (navLinks && !navLinks.querySelector('a[href="chat.html"]')) {
        const chatLink = document.createElement('a');
        chatLink.href = 'chat.html';
        chatLink.textContent = 'Chat';
        chatLink.dataset.auth = 'user';
        const forumLink = navLinks.querySelector('a[href="forum.html"]');
        if (forumLink) forumLink.insertAdjacentElement('afterend', chatLink);
        else navLinks.appendChild(chatLink);
    }

    document.querySelectorAll('[data-auth="guest"]').forEach(el => {
        el.hidden = loggedIn;
    });
    document.querySelectorAll('[data-auth="user"]').forEach(el => {
        el.hidden = !loggedIn;
    });
    document.querySelectorAll('[data-auth="staff"]').forEach(el => {
        el.hidden = !isStaff(profile);
    });
    document.querySelectorAll('[data-auth="owner"]').forEach(el => {
        el.hidden = !isOwner(profile);
    });

    const chip = document.getElementById('nav-user');
    if (chip) {
        if (loggedIn && profile) {
            chip.hidden = false;
            chip.innerHTML = `<a class="user-chip" href="account.html">
                ${avatarMarkup(profile, '', 'avatar-nav')}
                <span>${esc(profile.username)}</span>
                ${roleBadge(profile.role)}
            </a>`;
        } else {
            chip.hidden = true;
            chip.innerHTML = '';
        }
    }

    const active = location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-links a').forEach(a => {
        const href = a.getAttribute('href') || '';
        if (href === active) a.classList.add('active');
    });
}

export async function logout() {
    await sb.auth.signOut();
    location.href = 'index.html';
}

export async function boot(options = {}) {
    const { requireAuth = false, requireOwner = false } = options;
    initSnow();
    bindNav();

    const { data } = await sb.auth.getSession();
    state.session = data.session || null;
    state.user = state.session?.user || null;
    if (state.user) {
        await refreshProfile();
    } else {
        state.profile = null;
        updateNav();
    }

    sb.auth.onAuthStateChange((_event, session) => {
        state.session = session || null;
        state.user = session?.user || null;
        if (state.user) {
            // Never await Supabase queries inside this callback: auth-js holds its lock until it returns.
            setTimeout(() => { refreshProfile(); }, 0);
        } else {
            state.profile = null;
            updateNav();
        }
    });

    if (requireAuth && !state.session) {
        const next = encodeURIComponent(location.pathname.split('/').pop() + location.search);
        location.href = `login.html?next=${next}`;
        return state;
    }

    if (requireOwner && !isOwner(state.profile)) {
        document.dispatchEvent(new CustomEvent('cs-denied'));
    }

    return state;
}

function bindNav() {
    document.querySelectorAll('[data-action="logout"]').forEach(btn => {
        btn.addEventListener('click', event => {
            event.preventDefault();
            logout();
        });
    });
    const toggle = document.getElementById('nav-toggle');
    const links = document.getElementById('nav-links');
    if (toggle && links) {
        toggle.addEventListener('click', () => links.classList.toggle('open'));
    }
}

export function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
            () => toast('Copied to clipboard', 'success'),
            () => fallbackCopy(text)
        );
    } else {
        fallbackCopy(text);
    }
}

function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
        document.execCommand('copy');
        toast('Copied to clipboard', 'success');
    } catch {
        toast('Could not copy', 'error');
    }
    area.remove();
}

let snowStarted = false;
function initSnow() {
    if (snowStarted) return;
    snowStarted = true;
    const canvas = document.getElementById('snow');
    if (!canvas) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx || reduce) {
        canvas.style.display = 'none';
        return;
    }

    let width = 0;
    let height = 0;
    let flakes = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const count = width < 700 ? 45 : Math.min(120, Math.floor(width * height / 16000));
        flakes = Array.from({ length: count }, () => makeFlake(true));
    }

    function makeFlake(initial = false) {
        const red = Math.random() < 0.12;
        return {
            x: Math.random() * width,
            y: initial ? Math.random() * height : -10,
            r: 0.8 + Math.random() * 2.4,
            speed: 0.35 + Math.random() * 1.15,
            drift: -0.35 + Math.random() * 0.7,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.28 + Math.random() * 0.55,
            red
        };
    }

    let last = performance.now();
    function tick(now) {
        const dt = Math.min(32, now - last) / 16.667;
        last = now;
        ctx.clearRect(0, 0, width, height);
        for (const f of flakes) {
            f.phase += 0.012 * dt;
            f.y += f.speed * dt;
            f.x += (f.drift + Math.sin(f.phase) * 0.35) * dt;
            if (f.y > height + 8 || f.x < -12 || f.x > width + 12) {
                Object.assign(f, makeFlake(false));
            }
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fillStyle = f.red
                ? `rgba(255, 63, 82, ${f.alpha})`
                : `rgba(255, 248, 248, ${f.alpha})`;
            ctx.fill();
        }
        requestAnimationFrame(tick);
    }

    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(tick);
}
