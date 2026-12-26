import {
    sb,
    boot,
    state,
    esc,
    formatDate,
    roleBadge,
    avatarMarkup
} from './app.js?v=7';
import { attachmentFieldMarkup, bindAttachmentPicker } from './attachments.js?v=1';

let categories = [];
let activeSlug = '';

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const s = await boot();
    if (!s.session) {
        document.getElementById('forum-gate').hidden = false;
        return;
    }
    document.getElementById('forum-app').hidden = false;
    if (state.profile?.banned) document.getElementById('forum-banned').hidden = false;

    const params = new URLSearchParams(location.search);
    activeSlug = (params.get('category') || '').trim();

    const { data, error } = await sb
        .from('forum_categories')
        .select('*')
        .order('position', { ascending: true });
    if (error) {
        document.getElementById('forum-main').innerHTML = `<div class="alert alert-danger">Could not load categories: ${esc(error.message)}</div>`;
        return;
    }
    categories = data || [];
    if (activeSlug && !categories.some(c => c.slug === activeSlug)) activeSlug = '';
    renderNav();
    await renderMain();
}

function renderNav() {
    const nav = document.getElementById('category-nav');
    nav.innerHTML = `
        <a href="forum.html" class="${activeSlug ? '' : 'active'}">All discussions</a>
        ${categories.map(cat => `
            <a href="forum.html?category=${encodeURIComponent(cat.slug)}" class="${activeSlug === cat.slug ? 'active' : ''}">${esc(cat.name)}</a>
        `).join('')}
    `;
}

async function fetchAuthors(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return new Map();
    const { data, error } = await sb
        .from('public_profiles')
        .select('id,username,role,avatar_url')
        .in('id', unique);
    if (error) return new Map();
    return new Map((data || []).map(p => [p.id, p]));
}

async function fetchReplyCounts(threadIds) {
    const map = new Map();
    if (!threadIds.length) return map;
    const { data, error } = await sb
        .from('forum_replies')
        .select('thread_id')
        .in('thread_id', threadIds);
    if (error) return map;
    for (const row of data || []) map.set(row.thread_id, (map.get(row.thread_id) || 0) + 1);
    return map;
}

async function renderMain() {
    const main = document.getElementById('forum-main');
    main.innerHTML = `<div class="loading">Loading discussions…</div>`;

    const selected = categories.find(c => c.slug === activeSlug) || null;

    let query = sb
        .from('forum_threads')
        .select('*')
        .order('pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(80);
    if (selected) query = query.eq('category_id', selected.id);

    const { data, error } = await query;
    if (error) {
        main.innerHTML = `<div class="alert alert-danger">Could not load threads: ${esc(error.message)}</div>`;
        return;
    }
    const threads = data || [];
    const threadIds = threads.map(t => t.id);
    const [authors, replyCounts] = await Promise.all([
        fetchAuthors(threads.map(t => t.author_id)),
        fetchReplyCounts(threadIds)
    ]);
    const categoryMap = new Map(categories.map(c => [c.id, c]));

    if (!selected) {
        const counts = new Map();
        for (const thread of threads) counts.set(thread.category_id, (counts.get(thread.category_id) || 0) + 1);
        main.innerHTML = `
            <div class="card card-pad card-shimmer" style="margin-bottom:20px">
                <h2 class="card-title">Boards</h2>
                <p class="card-desc" style="margin-bottom:18px">Pick a board to read threads or start a new discussion.</p>
                <div class="cat-grid">
                    ${categories.map(cat => `
                        <a class="cat-card" href="forum.html?category=${encodeURIComponent(cat.slug)}">
                            <h3>${esc(cat.name)}</h3>
                            <p>${esc(cat.description || '')}</p>
                            <div class="cat-meta">${counts.get(cat.id) || 0} thread${(counts.get(cat.id) || 0) === 1 ? '' : 's'}</div>
                        </a>
                    `).join('')}
                </div>
            </div>
            <div class="card card-pad">
                <h2 class="card-title" style="margin-bottom:16px">Latest discussions</h2>
                ${renderThreadList(threads, authors, replyCounts, categoryMap)}
            </div>
        `;
        return;
    }

    const canPost = !state.profile?.banned;
    main.innerHTML = `
        <div class="card card-pad card-shimmer" style="margin-bottom:18px">
            <div class="breadcrumbs"><a href="forum.html">Forum</a> / <span>${esc(selected.name)}</span></div>
            <h2 class="card-title" style="font-size:20px">${esc(selected.name)}</h2>
            <p class="card-desc">${esc(selected.description || '')}</p>
        </div>
        ${canPost ? `
        <div class="card card-pad" style="margin-bottom:18px">
            <h2 class="card-title">Start a thread</h2>
            <p class="card-desc" style="margin-bottom:14px">Post a new discussion in ${esc(selected.name)}.</p>
            <form id="new-thread-form">
                <div class="form-row">
                    <label for="thread-title">Title</label>
                    <input id="thread-title" type="text" maxlength="140" placeholder="Thread title" required>
                </div>
                <div class="form-row">
                    <label for="thread-body">Message</label>
                    <textarea id="thread-body" maxlength="20000" placeholder="Write your message... (optional if you attach files)"></textarea>
                </div>
                ${attachmentFieldMarkup()}
                <button class="btn btn-primary" type="submit">Post thread</button>
            </form>
        </div>` : ''}
        <div class="card card-pad">
            <h2 class="card-title" style="margin-bottom:16px">Threads</h2>
            ${renderThreadList(threads, authors, replyCounts, categoryMap, false)}
        </div>
    `;

    const form = document.getElementById('new-thread-form');
    if (form) {
        const picker = bindAttachmentPicker(form);
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const title = form.querySelector('#thread-title').value.trim();
            const body = form.querySelector('#thread-body').value.trim();
            if (title.length < 3) return alert('Title must be at least 3 characters.');
            if (!body && picker.count() === 0) return alert('Write a message or attach a photo/file first.');
            const btn = form.querySelector('button[type="submit"]');
            btn.disabled = true;
            btn.textContent = 'Posting...';
            const { data: created, error: insertError } = await sb
                .from('forum_threads')
                .insert({ category_id: selected.id, author_id: state.user.id, title, body })
                .select('id')
                .single();
            if (insertError) {
                btn.disabled = false;
                btn.textContent = 'Post thread';
                alert(insertError.message || 'Could not create thread.');
                return;
            }
            if (picker.count() > 0) {
                btn.textContent = 'Uploading files...';
                try {
                    await picker.upload({ threadId: created.id });
                } catch (uploadError) {
                    alert(uploadError.message || 'Thread posted, but files could not be uploaded.');
                }
            }
            location.href = `thread.html?id=${encodeURIComponent(created.id)}`;
        });
    }
}

function renderThreadList(threads, authors, replyCounts, categoryMap, showCategory = true) {
    if (!threads.length) {
        return `<div class="empty">No threads here yet. Start the first discussion.</div>`;
    }
    return `<div class="thread-list">${threads.map(thread => {
        const author = authors.get(thread.author_id);
        const cat = categoryMap.get(thread.category_id);
        const replies = replyCounts.get(thread.id) || 0;
        const badges = [
            thread.pinned ? '<span class="badge badge-warn">Pinned</span>' : '',
            thread.locked ? '<span class="badge badge-danger">Locked</span>' : ''
        ].join('');
        return `
            <a class="thread-row" href="thread.html?id=${encodeURIComponent(thread.id)}">
                ${avatarMarkup(author || { username: '?' }, '', 'avatar-md')}
                <div class="thread-main">
                    <div class="thread-title">${esc(thread.title)} ${badges}</div>
                    <div class="thread-meta">
                        <span>${esc(author?.username || 'Unknown')} ${roleBadge(author?.role)}</span>
                        ${showCategory ? `<span>${esc(cat?.name || 'Forum')}</span>` : ''}
                        <span>${esc(formatDate(thread.updated_at || thread.created_at))}</span>
                    </div>
                </div>
                <div class="thread-stats">
                    <span>${replies} repl${replies === 1 ? 'y' : 'ies'}</span>
                    <span>${Number(thread.views || 0)} views</span>
                </div>
            </a>
        `;
    }).join('')}</div>`;
}

main();
