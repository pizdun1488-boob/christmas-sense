import {
    sb,
    boot,
    state,
    esc,
    toast,
    formatDate,
    isStaff,
    roleBadge,
    avatarMarkup
} from './app.js?v=7';
import {
    attachmentFieldMarkup,
    bindAttachmentPicker,
    loadThreadAttachments,
    renderAttachments,
    removeStoredObjects
} from './attachments.js?v=1';

const threadId = new URLSearchParams(location.search).get('id') || '';
let thread = null;
let category = null;
let replies = [];
let profiles = new Map();
let threadAttachments = [];
let replyAttachments = new Map();

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const s = await boot();
    if (!s.session) {
        document.getElementById('thread-gate').hidden = false;
        return;
    }
    const app = document.getElementById('thread-app');
    app.hidden = false;
    if (!/^[0-9a-f-]{36}$/i.test(threadId)) {
        app.innerHTML = `<div class="alert alert-danger">Invalid thread link.</div>`;
        return;
    }
    app.innerHTML = `<div class="loading">Loading thread…</div>`;
    try {
        await loadThread();
    } catch (error) {
        console.error(error);
        app.innerHTML = `<div class="alert alert-danger">Could not render thread: ${esc(error.message || error)}</div>`;
    }
}

async function loadThread() {
    const app = document.getElementById('thread-app');
    const { data: threadData, error } = await sb
        .from('forum_threads')
        .select('*')
        .eq('id', threadId)
        .maybeSingle();
    if (error || !threadData) {
        app.innerHTML = `<div class="alert alert-danger">Thread not found or unavailable.</div><p style="margin-top:16px"><a class="btn" href="forum.html">Back to forum</a></p>`;
        return;
    }
    thread = threadData;

    const [catRes, repliesRes] = await Promise.all([
        sb.from('forum_categories').select('*').eq('id', thread.category_id).maybeSingle(),
        sb.from('forum_replies').select('*').eq('thread_id', thread.id).order('created_at', { ascending: true })
    ]);
    category = catRes.data || null;
    replies = repliesRes.data || [];

    const ids = [...new Set([thread.author_id, ...replies.map(r => r.author_id)].filter(Boolean))];
    const { data: profileRows } = await sb
        .from('public_profiles')
        .select('id,username,role,avatar_url')
        .in('id', ids);
    profiles = new Map((profileRows || []).map(p => [p.id, p]));

    const attachmentData = await loadThreadAttachments(thread.id, replies.map(r => r.id)).catch(error => {
        console.warn('attachments load failed', error);
        return { thread: [], replies: new Map() };
    });
    threadAttachments = attachmentData.thread;
    replyAttachments = attachmentData.replies;

    // Best-effort view counter; do not block rendering on it.
    Promise.resolve(sb.rpc('increment_thread_views', { p_thread: thread.id })).catch(() => {});

    render();
}

function authorName(id) {
    return profiles.get(id)?.username || 'Unknown';
}

function authorRole(id) {
    return profiles.get(id)?.role || 'member';
}

function render() {
    const app = document.getElementById('thread-app');
    const staff = isStaff(state.profile);
    const ownThread = thread.author_id === state.user.id;
    const canPost = !state.profile?.banned;
    const html = [];

    html.push(`
        <div class="breadcrumbs">
            <a href="forum.html">Forum</a>
            <span>/</span>
            <a href="forum.html?category=${encodeURIComponent(category?.slug || '')}">${esc(category?.name || 'Category')}</a>
            <span>/</span>
            <span>Thread</span>
        </div>
    `);

    const badges = [
        thread.pinned ? '<span class="badge badge-warn">Pinned</span>' : '',
        thread.locked ? '<span class="badge badge-danger">Locked</span>' : ''
    ].join('');

    html.push(`
        <article class="post card-shimmer">
            <div class="post-head">
                <div class="post-author">
                    ${avatarMarkup({ username: authorName(thread.author_id), avatar_url: profiles.get(thread.author_id)?.avatar_url }, '', 'avatar-md')}
                    <div>
                        <div>${esc(authorName(thread.author_id))} ${roleBadge(authorRole(thread.author_id))}</div>
                        <div class="post-date">${esc(formatDate(thread.created_at))}</div>
                    </div>
                </div>
                <div class="kv" style="align-items:center">
                    ${badges}
                    <span>${Number(thread.views || 0) + 1} views</span>
                </div>
            </div>
            <h1 class="page-title" style="font-size:clamp(22px,3vw,32px);margin-bottom:18px">${esc(thread.title)}</h1>
            <div class="post-body">${esc(thread.body)}</div>
            ${renderAttachments(threadAttachments)}
            ${(staff || ownThread) ? `
                <div class="divider"></div>
                <div style="display:flex;flex-wrap:wrap;gap:8px">
                    ${staff ? `
                        <button class="btn btn-sm" data-action="pin">${thread.pinned ? 'Unpin' : 'Pin thread'}</button>
                        <button class="btn btn-sm" data-action="lock">${thread.locked ? 'Unlock' : 'Lock thread'}</button>
                    ` : ''}
                    <button class="btn btn-sm btn-danger" data-action="delete-thread">Delete thread</button>
                </div>
            ` : ''}
        </article>
    `);

    html.push(`<div class="section-head" style="margin:26px 0 12px"><h2 style="font-size:18px">Replies (${replies.length})</h2></div>`);

    if (!replies.length) {
        html.push(`<div class="empty">No replies yet.</div>`);
    } else {
        html.push(replies.map(reply => {
            const ownReply = reply.author_id === state.user.id;
            return `
                <article class="post">
                    <div class="post-head">
                        <div class="post-author">
                            ${avatarMarkup({ username: authorName(reply.author_id), avatar_url: profiles.get(reply.author_id)?.avatar_url }, '', 'avatar-md')}
                            <div>
                                <div>${esc(authorName(reply.author_id))} ${roleBadge(authorRole(reply.author_id))}</div>
                                <div class="post-date">${esc(formatDate(reply.created_at))}</div>
                            </div>
                        </div>
                        ${(staff || ownReply) ? `<button class="btn btn-sm btn-danger" data-action="delete-reply" data-id="${esc(reply.id)}">Delete</button>` : ''}
                    </div>
                    <div class="post-body">${esc(reply.body)}</div>
                    ${renderAttachments(replyAttachments.get(reply.id) || [])}
                </article>
            `;
        }).join(''));
    }

    if (thread.locked) {
        html.push(`<div class="alert" style="margin-top:16px">This thread is locked. New replies are disabled.</div>`);
    } else if (!canPost) {
        html.push(`<div class="alert alert-danger" style="margin-top:16px">Your account is banned. Replying is disabled.</div>`);
    } else {
        html.push(`
            <div class="card card-pad" style="margin-top:18px">
                <h2 class="card-title">Reply</h2>
                <p class="card-desc" style="margin-bottom:14px">Join the discussion as <strong>${esc(state.profile?.username || 'member')}</strong>.</p>
                <form id="reply-form">
                    <div class="form-row">
                        <label for="reply-body">Message</label>
                        <textarea id="reply-body" maxlength="10000" placeholder="Write your reply... (optional if you attach files)"></textarea>
                    </div>
                    ${attachmentFieldMarkup()}
                    <button class="btn btn-primary" type="submit">Post reply</button>
                </form>
            </div>
        `);
    }

    app.innerHTML = html.join('');
    bindActions();
}

function bindActions() {
    const app = document.getElementById('thread-app');

    const pinBtn = app.querySelector('[data-action="pin"]');
    if (pinBtn) {
        pinBtn.addEventListener('click', async () => {
            pinBtn.disabled = true;
            const { error } = await sb.rpc('admin_set_thread_flags', {
                p_thread: thread.id,
                p_pinned: !thread.pinned,
                p_locked: thread.locked
            });
            if (error) {
                toast(error.message, 'error');
                pinBtn.disabled = false;
                return;
            }
            await loadThread();
        });
    }

    const lockBtn = app.querySelector('[data-action="lock"]');
    if (lockBtn) {
        lockBtn.addEventListener('click', async () => {
            lockBtn.disabled = true;
            const { error } = await sb.rpc('admin_set_thread_flags', {
                p_thread: thread.id,
                p_pinned: thread.pinned,
                p_locked: !thread.locked
            });
            if (error) {
                toast(error.message, 'error');
                lockBtn.disabled = false;
                return;
            }
            await loadThread();
        });
    }

    const deleteThreadBtn = app.querySelector('[data-action="delete-thread"]');
    if (deleteThreadBtn) {
        deleteThreadBtn.addEventListener('click', async () => {
            if (!confirm('Delete this thread and all replies?')) return;
            const paths = [
                ...threadAttachments.map(item => item.storage_path),
                ...[...replyAttachments.values()].flat().map(item => item.storage_path)
            ];
            await removeStoredObjects(paths);
            const { error } = isStaff(state.profile) && thread.author_id !== state.user.id
                ? await sb.rpc('admin_delete_thread', { p_thread: thread.id })
                : await sb.from('forum_threads').delete().eq('id', thread.id);
            if (error) {
                toast(error.message, 'error');
                return;
            }
            location.href = 'forum.html';
        });
    }

    app.querySelectorAll('[data-action="delete-reply"]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-id');
            if (!confirm('Delete this reply?')) return;
            const reply = replies.find(r => r.id === id);
            const own = reply && reply.author_id === state.user.id;
            await removeStoredObjects((replyAttachments.get(id) || []).map(item => item.storage_path));
            const { error } = (isStaff(state.profile) && !own)
                ? await sb.rpc('admin_delete_reply', { p_reply: id })
                : await sb.from('forum_replies').delete().eq('id', id);
            if (error) {
                toast(error.message, 'error');
                return;
            }
            await loadThread();
        });
    });

    const replyForm = document.getElementById('reply-form');
    if (replyForm) {
        const picker = bindAttachmentPicker(replyForm);
        replyForm.addEventListener('submit', async event => {
            event.preventDefault();
            const body = replyForm.querySelector('#reply-body').value.trim();
            if (!body && picker.count() === 0) {
                toast('Write a reply or attach a photo/file first.', 'error');
                return;
            }
            const btn = replyForm.querySelector('button[type="submit"]');
            btn.disabled = true;
            btn.textContent = 'Posting...';
            const { data: created, error } = await sb.from('forum_replies').insert({
                thread_id: thread.id,
                author_id: state.user.id,
                body
            }).select('id').single();
            if (error) {
                toast(error.message || 'Could not post reply', 'error');
                btn.disabled = false;
                btn.textContent = 'Post reply';
                return;
            }
            if (picker.count() > 0) {
                btn.textContent = 'Uploading files...';
                try {
                    await picker.upload({ replyId: created.id });
                } catch (uploadError) {
                    toast(uploadError.message || 'Reply posted, but files could not be uploaded.', 'error');
                }
            }
            await loadThread();
        });
    }
}

main();
