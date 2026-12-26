import {
    sb,
    boot,
    esc,
    formatDate,
    hasActiveSubscription,
    daysLeft,
    isStaff,
    roleBadge
} from './app.js?v=7';
import { LOADER_PATH } from './config.js?v=13';

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const state = await boot();
    const actions = document.getElementById('hero-actions');
    const status = document.getElementById('hero-status');

    if (state.profile) {
        const active = hasActiveSubscription(state.profile);
        if (active) {
            actions.innerHTML = `
                <a class="btn btn-primary" href="${LOADER_PATH}" download>Download loader</a>
                <a class="btn" href="account.html">Account &amp; subscription</a>
            `;
            const left = state.profile.role === 'owner'
                ? 'Owner access'
                : `${daysLeft(state.profile.subscription_expires_at)} days left`;
            status.innerHTML = `<div class="alert alert-ok">Signed in as <strong>${esc(state.profile.username)}</strong> · ${esc(left)}</div>`;
        } else {
            actions.innerHTML = `
                <a class="btn btn-primary" href="account.html">Redeem a key</a>
                <a class="btn" href="forum.html">Visit the forum</a>
            `;
            status.innerHTML = `<div class="alert alert-danger">Signed in as <strong>${esc(state.profile.username)}</strong> — no active subscription yet. Redeem a key to unlock the loader.</div>`;
        }
        await loadThreads();
    } else {
        actions.innerHTML = `
            <a class="btn btn-primary" href="register.html">Get invited access</a>
            <a class="btn" href="login.html">Sign in</a>
        `;
        status.innerHTML = `<div class="alert">Already have an account? <a href="login.html" style="color:#ff93a0;font-weight:700">Sign in</a></div>`;
        document.getElementById('latest-threads').innerHTML = `
            <div class="alert">The forum is available to registered members. <a href="login.html" style="color:#ff93a0;font-weight:700">Sign in</a> or use an invite to join.</div>
        `;
    }
}

async function loadThreads() {
    const target = document.getElementById('latest-threads');
    const { data, error } = await sb
        .from('forum_threads')
        .select('id,title,created_at,updated_at,views,pinned,locked,category_id')
        .order('updated_at', { ascending: false })
        .limit(7);

    if (error) {
        target.innerHTML = `<div class="alert alert-danger">Could not load threads: ${esc(error.message)}</div>`;
        return;
    }
    if (!data || !data.length) {
        target.innerHTML = `<div class="empty">No threads yet. Be the first to start a discussion in the forum.</div>`;
        return;
    }

    const categoryIds = [...new Set(data.map(t => t.category_id))];
    const authorIds = [];
    const [catsRes, profilesRes] = await Promise.all([
        sb.from('forum_categories').select('id,slug,name').in('id', categoryIds),
        Promise.resolve({ data: [] })
    ]);

    const cats = new Map((catsRes.data || []).map(c => [c.id, c]));
    // Author information for the compact list is not essential for rendering.
    // Keeping the query small makes the landing page fast.
    void authorIds;
    void profilesRes;

    target.innerHTML = data.map(thread => {
        const cat = cats.get(thread.category_id);
        const badges = [
            thread.pinned ? '<span class="badge badge-warn">Pinned</span>' : '',
            thread.locked ? '<span class="badge badge-danger">Locked</span>' : ''
        ].join('');
        return `
            <a class="thread-row" href="thread.html?id=${encodeURIComponent(thread.id)}">
                <div class="avatar">${esc((thread.title || '?').slice(0, 1).toUpperCase())}</div>
                <div class="thread-main">
                    <div class="thread-title">${esc(thread.title)} ${badges}</div>
                    <div class="thread-meta">
                        <span>${esc(cat?.name || 'Forum')}</span>
                        <span>${esc(formatDate(thread.updated_at || thread.created_at))}</span>
                    </div>
                </div>
                <div class="thread-stats">
                    <span>${Number(thread.views || 0)} views</span>
                </div>
            </a>
        `;
    }).join('');
}

main();
