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

const POLL_MS = 3000;
const MAX_MESSAGES = 100;

let messages = [];
let profiles = new Map();
let lastSignature = '';
let pollTimer = null;
let sending = false;

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const s = await boot();
    if (!s.session) {
        document.getElementById('chat-gate').hidden = false;
        return;
    }
    document.getElementById('chat-app').hidden = false;
    document.getElementById('chat-tools').hidden = false;

    if (!state.profile || state.profile.banned) {
        document.getElementById('chat-banned').hidden = false;
    }
    if (state.profile?.banned) {
        document.getElementById('chat-composer').hidden = true;
        const note = document.getElementById('chat-composer-note');
        note.hidden = false;
        note.textContent = 'Sending messages is disabled for banned accounts.';
    }

    bindComposer();
    await refreshMessages(true);
    pollTimer = setInterval(() => {
        if (!document.hidden) refreshMessages(false);
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refreshMessages(false);
    });
    window.addEventListener('beforeunload', () => clearInterval(pollTimer));
}

function bindComposer() {
    const input = document.getElementById('chat-input');
    const send = document.getElementById('chat-send');

    async function submit() {
        if (sending || state.profile?.banned) return;
        const body = input.value.trim();
        if (!body) return;
        sending = true;
        send.disabled = true;
        send.textContent = 'Sending…';
        const { error } = await sb.from('chat_messages').insert({
            author_id: state.user.id,
            body
        });
        sending = false;
        send.disabled = false;
        send.textContent = 'Send';
        if (error) {
            toast(error.message || 'Could not send message', 'error');
            return;
        }
        input.value = '';
        input.focus();
        await refreshMessages(true);
    }

    send.addEventListener('click', submit);
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            submit();
        }
    });

    const clear = document.getElementById('chat-clear');
    if (clear && isStaff(state.profile)) {
        clear.addEventListener('click', async () => {
            if (!confirm('Clear all chat messages? This cannot be undone.')) return;
            clear.disabled = true;
            const { error } = await sb.rpc('clear_chat');
            clear.disabled = false;
            if (error) {
                toast(error.message || 'Could not clear chat', 'error');
                return;
            }
            toast('Chat cleared', 'success');
            lastSignature = '';
            await refreshMessages(true);
        });
    }
}

async function refreshMessages(forceScroll) {
    const box = document.getElementById('chat-messages');
    const { data, error } = await sb
        .from('chat_messages')
        .select('id,author_id,body,created_at')
        .order('id', { ascending: false })
        .limit(MAX_MESSAGES);

    if (error) {
        if (messages.length === 0) {
            box.innerHTML = `<div class="alert alert-danger">Could not load chat: ${esc(error.message)}</div>`;
        }
        setStatus('Offline', false);
        return;
    }

    const rows = (data || []).slice().reverse();
    const signature = rows.map(row => `${row.id}:${row.body.length}:${row.created_at}`).join('|');
    if (!forceScroll && signature === lastSignature) {
        setStatus('Connected', true);
        return;
    }
    lastSignature = signature;
    messages = rows;
    setStatus('Connected', true);
    await loadProfiles();
    renderMessages(forceScroll);
}

function setStatus(text, online) {
    const el = document.getElementById('chat-status');
    if (!el) return;
    el.textContent = text;
    el.className = `badge ${online ? 'badge-active' : 'badge-danger'}`;
}

async function loadProfiles() {
    const ids = [...new Set(messages.map(m => m.author_id).filter(Boolean))];
    if (!ids.length) {
        profiles = new Map();
        return;
    }
    const { data, error } = await sb
        .from('public_profiles')
        .select('id,username,role,avatar_url')
        .in('id', ids);
    if (error) return;
    profiles = new Map((data || []).map(profile => [profile.id, profile]));
}

function renderMessages(forceScroll) {
    const box = document.getElementById('chat-messages');
    const wasNearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;

    if (!messages.length) {
        box.innerHTML = `<div class="empty">No messages yet. Say hi in the chat.</div>`;
        return;
    }

    box.innerHTML = messages.map(message => {
        const author = profiles.get(message.author_id);
        const own = message.author_id === state.user.id;
        const staff = isStaff(state.profile);
        const canDelete = own || staff;
        const name = author?.username || 'Unknown';
        const role = author?.role || 'member';
        return `
            <div class="chat-message ${own ? 'own' : ''}">
                ${avatarMarkup(author || { username: name }, '', 'chat-avatar')}
                <div class="chat-bubble-wrap">
                    <div class="chat-meta">
                        <strong>${esc(name)}</strong>
                        ${roleBadge(role)}
                        <time datetime="${esc(message.created_at)}">${esc(formatDate(message.created_at))}</time>
                        ${canDelete ? `<button type="button" class="chat-delete" data-delete="${esc(message.id)}" title="Delete message">×</button>` : ''}
                    </div>
                    <div class="chat-bubble">${esc(message.body)}</div>
                </div>
            </div>
        `;
    }).join('');

    box.querySelectorAll('[data-delete]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-delete');
            if (!confirm('Delete this message?')) return;
            const { error } = await sb.from('chat_messages').delete().eq('id', id);
            if (error) {
                toast(error.message || 'Could not delete message', 'error');
                return;
            }
            lastSignature = '';
            await refreshMessages(true);
        });
    });

    if (forceScroll || wasNearBottom) {
        box.scrollTop = box.scrollHeight;
    }
}

main();
