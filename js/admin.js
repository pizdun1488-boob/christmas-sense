import {
    sb,
    boot,
    state,
    esc,
    toast,
    formatDate,
    isOwner,
    daysLeft,
    roleBadge,
    copyText
} from './app.js?v=7';

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const s = await boot({ requireAuth: true });
    if (!s.session) return;
    if (!isOwner(s.profile)) {
        document.getElementById('admin-denied').hidden = false;
        return;
    }
    document.getElementById('admin-app').hidden = false;
    bindForms();
    document.getElementById('refresh-all').addEventListener('click', loadAll);
    await loadAll();
}

function bindForms() {
    const keyDays = document.getElementById('key-days');
    const customRow = document.getElementById('key-custom-row');
    keyDays.addEventListener('change', () => {
        customRow.hidden = keyDays.value !== 'custom';
    });

    document.getElementById('key-form').addEventListener('submit', async event => {
        event.preventDefault();
        const count = Math.min(100, Math.max(1, parseInt(document.getElementById('key-count').value, 10) || 1));
        const days = keyDays.value === 'custom'
            ? parseInt(document.getElementById('key-custom-days').value, 10)
            : parseInt(keyDays.value, 10);
        if (!Number.isFinite(days) || days < 1 || days > 3650) {
            toast('Duration must be between 1 and 3650 days', 'error');
            return;
        }
        const note = document.getElementById('key-note').value.trim();
        const btn = document.getElementById('key-submit');
        btn.disabled = true;
        btn.textContent = 'Generating…';
        const { data, error } = await sb.rpc('admin_generate_keys', {
            p_count: count,
            p_duration_days: days,
            p_note: note || null
        });
        btn.disabled = false;
        btn.textContent = 'Generate keys';
        if (error) {
            toast(error.message || 'Could not generate keys', 'error');
            return;
        }
        const codes = (Array.isArray(data) ? data : [data]).map(row => row.code).filter(Boolean);
        showGenerated('keys-generated', 'keys-generated-list', codes);
        document.getElementById('key-note').value = '';
        toast(`${codes.length} key${codes.length === 1 ? '' : 's'} generated`, 'success');
        await loadKeys();
    });

    document.getElementById('invite-form').addEventListener('submit', async event => {
        event.preventDefault();
        const count = Math.min(100, Math.max(1, parseInt(document.getElementById('invite-count').value, 10) || 1));
        const note = document.getElementById('invite-note').value.trim();
        const btn = document.getElementById('invite-submit');
        btn.disabled = true;
        btn.textContent = 'Generating…';
        const { data, error } = await sb.rpc('admin_generate_invites', {
            p_count: count,
            p_note: note || null
        });
        btn.disabled = false;
        btn.textContent = 'Generate invites';
        if (error) {
            toast(error.message || 'Could not generate invites', 'error');
            return;
        }
        const codes = (Array.isArray(data) ? data : [data]).map(row => row.code).filter(Boolean);
        showGenerated('invites-generated', 'invites-generated-list', codes);
        document.getElementById('invite-note').value = '';
        toast(`${codes.length} invite${codes.length === 1 ? '' : 's'} generated`, 'success');
        await loadInvites();
    });
}

function showGenerated(boxId, listId, codes) {
    const box = document.getElementById(boxId);
    const list = document.getElementById(listId);
    if (!codes.length) {
        box.classList.remove('show');
        return;
    }
    list.innerHTML = codes.map(code => `<button type="button" data-copy="${esc(code)}">${esc(code)}</button>`).join('');
    box.classList.add('show');
}

document.addEventListener('click', event => {
    const target = event.target.closest('[data-copy]');
    if (target) {
        copyText(target.getAttribute('data-copy'));
        return;
    }
    const revoke = event.target.closest('[data-action="revoke-key"]');
    if (revoke) {
        revokeKey(revoke.getAttribute('data-code'));
        return;
    }
    const grant = event.target.closest('[data-action="grant-days"]');
    if (grant) {
        grantDays(grant.getAttribute('data-user'));
        return;
    }
    const ban = event.target.closest('[data-action="toggle-ban"]');
    if (ban) {
        toggleBan(ban.getAttribute('data-user'), ban.getAttribute('data-banned') === 'true');
        return;
    }
    const setPassword = event.target.closest('[data-action="set-password"]');
    if (setPassword) {
        setUserPassword(setPassword.getAttribute('data-user'));
    }
});

document.addEventListener('change', event => {
    const select = event.target.closest('[data-action="set-role"]');
    if (select) setRole(select.getAttribute('data-user'), select.value);
});

async function loadAll() {
    await Promise.all([loadKeys(), loadInvites(), loadUsers()]);
}

async function loadKeys() {
    const body = document.getElementById('keys-body');
    const { data, error } = await sb.rpc('admin_list_keys');
    if (error) {
        body.innerHTML = `<tr><td colspan="7"><div class="alert alert-danger">${esc(error.message)}</div></td></tr>`;
        return;
    }
    if (!data || !data.length) {
        body.innerHTML = `<tr><td colspan="7"><div class="empty">No keys generated yet.</div></td></tr>`;
        return;
    }
    body.innerHTML = data.map(row => {
        let status;
        if (row.revoked) status = '<span class="badge badge-danger">Revoked</span>';
        else if (row.redeemed_by) status = '<span class="badge badge-active">Redeemed</span>';
        else status = '<span class="badge badge-ok">Unused</span>';
        return `
            <tr>
                <td><button type="button" class="copy-code" data-copy="${esc(row.code)}">${esc(row.code)}</button></td>
                <td>${Number(row.duration_days)}d</td>
                <td>${status}</td>
                <td>${esc(row.redeemed_username || '—')}</td>
                <td>${esc(formatDate(row.created_at))}</td>
                <td>${esc(row.note || '—')}</td>
                <td>${!row.redeemed_by && !row.revoked ? `<button type="button" class="btn btn-sm btn-danger" data-action="revoke-key" data-code="${esc(row.code)}">Revoke</button>` : ''}</td>
            </tr>
        `;
    }).join('');
}

async function loadInvites() {
    const body = document.getElementById('invites-body');
    const { data, error } = await sb.rpc('admin_list_invites');
    if (error) {
        body.innerHTML = `<tr><td colspan="6"><div class="alert alert-danger">${esc(error.message)}</div></td></tr>`;
        return;
    }
    if (!data || !data.length) {
        body.innerHTML = `<tr><td colspan="6"><div class="empty">No invites generated yet.</div></td></tr>`;
        return;
    }
    body.innerHTML = data.map(row => `
        <tr>
            <td><button type="button" class="copy-code" data-copy="${esc(row.code)}">${esc(row.code)}</button></td>
            <td>${row.used_by ? '<span class="badge badge-active">Used</span>' : '<span class="badge badge-ok">Unused</span>'}</td>
            <td>${esc(row.used_username || '—')}</td>
            <td>${esc(formatDate(row.created_at))}</td>
            <td>${esc(formatDate(row.used_at))}</td>
            <td>${esc(row.note || '—')}</td>
        </tr>
    `).join('');
}

async function loadUsers() {
    const body = document.getElementById('users-body');
    const { data, error } = await sb.rpc('admin_list_users');
    if (error) {
        body.innerHTML = `<tr><td colspan="6"><div class="alert alert-danger">${esc(error.message)}</div></td></tr>`;
        return;
    }
    if (!data || !data.length) {
        body.innerHTML = `<tr><td colspan="6"><div class="empty">No users found.</div></td></tr>`;
        return;
    }
    body.innerHTML = data.map(user => {
        const active = user.role === 'owner' || (user.subscription_expires_at && new Date(user.subscription_expires_at) > new Date() && !user.banned);
        const sub = user.role === 'owner'
            ? 'Lifetime'
            : user.subscription_expires_at
                ? `${active ? daysLeft(user.subscription_expires_at) + 'd left' : 'Expired'} · ${formatDate(user.subscription_expires_at)}`
                : '—';
        const self = user.id === state.user.id;
        return `
            <tr>
                <td><strong>${esc(user.username)}</strong> ${roleBadge(user.role)}</td>
                <td>${esc(user.email || '—')}</td>
                <td>
                    <select data-action="set-role" data-user="${esc(user.id)}" ${self ? 'disabled' : ''} style="padding:7px 9px;font-size:12px">
                        ${['member', 'media', 'moderator', 'owner'].map(role => `<option value="${role}" ${user.role === role ? 'selected' : ''}>${role}</option>`).join('')}
                    </select>
                </td>
                <td>${esc(sub)}</td>
                <td>${user.banned ? '<span class="badge badge-banned">Banned</span>' : '<span class="badge badge-active">OK</span>'}</td>
                <td style="white-space:nowrap">
                    <button type="button" class="btn btn-sm" data-action="grant-days" data-user="${esc(user.id)}">+ Days</button>
                    ${self ? '' : `<button type="button" class="btn btn-sm" data-action="set-password" data-user="${esc(user.id)}">Set PW</button>`}
                    ${user.role === 'owner' ? '' : `<button type="button" class="btn btn-sm ${user.banned ? '' : 'btn-danger'}" data-action="toggle-ban" data-user="${esc(user.id)}" data-banned="${user.banned}">${user.banned ? 'Unban' : 'Ban'}</button>`}
                </td>
            </tr>
        `;
    }).join('');
}

async function revokeKey(code) {
    if (!confirm(`Revoke key ${code}?`)) return;
    const { error } = await sb.rpc('admin_revoke_key', { p_code: code });
    if (error) {
        toast(error.message, 'error');
        return;
    }
    toast('Key revoked', 'success');
    await loadKeys();
}

async function grantDays(userId) {
    const raw = prompt('How many days to add?', '30');
    if (raw === null) return;
    const days = parseInt(raw, 10);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
        toast('Enter a number between 1 and 3650', 'error');
        return;
    }
    const { error } = await sb.rpc('admin_grant_subscription', { p_user: userId, p_days: days });
    if (error) {
        toast(error.message, 'error');
        return;
    }
    toast(`Added ${days} days`, 'success');
    await loadUsers();
}

async function setRole(userId, role) {
    const { error } = await sb.rpc('admin_set_role', { p_user: userId, p_role: role });
    if (error) {
        toast(error.message, 'error');
    } else {
        toast('Role updated', 'success');
    }
    await loadUsers();
}

async function setUserPassword(userId) {
    const password = prompt('Enter new password (8-128 characters):');
    if (password === null) return;
    if (password.length < 8 || password.length > 128) {
        toast('Password must be 8-128 characters', 'error');
        return;
    }
    const { error } = await sb.rpc('admin_set_user_password', { p_user: userId, p_password: password });
    if (error) {
        toast(error.message, 'error');
        return;
    }
    toast('Password updated', 'success');
}

async function toggleBan(userId, currentlyBanned) {
    if (!confirm(currentlyBanned ? 'Unban this user?' : 'Ban this user?')) return;
    const { error } = await sb.rpc('admin_set_banned', { p_user: userId, p_banned: !currentlyBanned });
    if (error) {
        toast(error.message, 'error');
        return;
    }
    toast(currentlyBanned ? 'User unbanned' : 'User banned', 'success');
    await loadUsers();
}

main();
