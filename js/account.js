import {
    sb,
    boot,
    state,
    refreshProfile,
    esc,
    toast,
    formatDate,
    daysLeft,
    hasActiveSubscription,
    roleBadge,
    avatarMarkup,
    imageFileToAvatar
} from './app.js?v=7';
import { LOADER_PATH } from './config.js?v=13';

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const s = await boot({ requireAuth: true });
    if (!s.session) return;

    if (!s.profile) {
        document.getElementById('denied').hidden = false;
        document.getElementById('account-grid').hidden = true;
        return;
    }
    render();
    bindAvatarEditor();
    bindPasswordEditor();
    bindCloudLibrary();
    loadRedemptions();
    loadCloudFiles();
}

function render() {
    const profile = state.profile;
    const active = hasActiveSubscription(profile);
    const statusEl = document.getElementById('sub-status');
    const downloadArea = document.getElementById('download-area');

    let title;
    let text;
    if (profile.banned) {
        title = 'Account banned';
        text = 'This account has been banned. Contact the owner for more information.';
    } else if (profile.role === 'owner') {
        title = 'Owner access';
        text = 'Your owner account always has loader access.';
    } else if (active) {
        const days = daysLeft(profile.subscription_expires_at);
        title = `Active — ${days} day${days === 1 ? '' : 's'} left`;
        text = `Subscription expires ${formatDate(profile.subscription_expires_at)}.`;
    } else if (profile.subscription_expires_at) {
        title = 'Subscription expired';
        text = `Expired ${formatDate(profile.subscription_expires_at)}. Redeem a new key below to continue.`;
    } else {
        title = 'No active subscription';
        text = 'Redeem a subscription key below to unlock the loader.';
    }

    statusEl.className = `status-box ${active ? 'active' : 'inactive'}`;
    statusEl.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p>`;

    if (active) {
        downloadArea.innerHTML = `
            <a class="btn btn-primary btn-block" href="${LOADER_PATH}" download>Download ChristmasSense loader</a>
            <p class="form-hint" style="text-align:center">Sign in inside the loader with <strong>${esc(state.user.email)}</strong> and your site password.</p>
        `;
    } else {
        downloadArea.innerHTML = `
            <button class="btn btn-primary btn-block" type="button" disabled>Download loader — subscription required</button>
            <p class="form-hint" style="text-align:center">The loader checks your subscription when you sign in.</p>
        `;
    }

    document.getElementById('profile-lines').innerHTML = `
        <div class="profile-line"><span>Username</span><strong>${esc(profile.username)}</strong></div>
        <div class="profile-line"><span>Email</span><strong>${esc(state.user.email || '—')}</strong></div>
        <div class="profile-line"><span>Role</span><span>${roleBadge(profile.role)}</span></div>
        <div class="profile-line"><span>Member since</span><strong>${esc(formatDate(profile.created_at))}</strong></div>
        <div class="profile-line"><span>Subscription expires</span><strong>${esc(profile.role === 'owner' ? 'Lifetime' : formatDate(profile.subscription_expires_at))}</strong></div>
    `;
    renderAvatarPreview();
}

function renderAvatarPreview() {
    const preview = document.getElementById('avatar-preview');
    if (!preview) return;
    preview.innerHTML = avatarMarkup(state.profile || { username: '?' }, '', 'avatar-xl');
}

function bindAvatarEditor() {
    const fileInput = document.getElementById('avatar-file');
    const choose = document.getElementById('avatar-choose');
    const remove = document.getElementById('avatar-remove');
    if (!fileInput || !choose || !remove) return;
    renderAvatarPreview();

    choose.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        choose.disabled = true;
        choose.textContent = 'Uploading…';
        try {
            const dataUrl = await imageFileToAvatar(file, 192);
            const { error } = await sb.rpc('update_my_avatar', { p_avatar: dataUrl });
            if (error) throw new Error(error.message || 'Could not save avatar');
            await refreshProfile();
            renderAvatarPreview();
            toast('Avatar updated', 'success');
        } catch (error) {
            toast(error.message || 'Could not update avatar', 'error');
        } finally {
            fileInput.value = '';
            choose.disabled = false;
            choose.textContent = 'Upload avatar';
        }
    });

    remove.addEventListener('click', async () => {
        if (!state.profile?.avatar_url) {
            toast('No custom avatar to remove', 'info');
            return;
        }
        if (!confirm('Remove your avatar and use the default one?')) return;
        remove.disabled = true;
        try {
            const { error } = await sb.rpc('update_my_avatar', { p_avatar: null });
            if (error) throw new Error(error.message || 'Could not remove avatar');
            await refreshProfile();
            renderAvatarPreview();
            toast('Avatar removed', 'success');
        } catch (error) {
            toast(error.message || 'Could not remove avatar', 'error');
        } finally {
            remove.disabled = false;
        }
    });
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

function cloudMessage(text, kind = 'error') {
    const message = document.getElementById('cloud-message');
    if (!message) return;
    message.textContent = text;
    message.className = `form-message show ${kind === 'ok' ? 'ok' : ''}`;
}

function bindCloudLibrary() {
    const form = document.getElementById('cloud-form');
    const submit = document.getElementById('cloud-submit');
    const list = document.getElementById('cloud-list');
    if (!form) return;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const message = document.getElementById('cloud-message');
        message.className = 'form-message';
        const input = document.getElementById('cloud-file');
        const file = input.files && input.files[0];
        if (!file) {
            cloudMessage('Choose a .lua or .cfg file first.');
            return;
        }
        if (file.size <= 0 || file.size > 1024 * 1024) {
            cloudMessage('File must be between 1 byte and 1 MB.');
            return;
        }
        const lower = file.name.toLowerCase();
        let kind;
        if (lower.endsWith('.lua')) kind = 'lua';
        else if (lower.endsWith('.cfg') || lower.endsWith('.bin')) kind = 'config';
        else {
            cloudMessage('Only .lua scripts and .cfg/.bin preset files are supported.');
            return;
        }
        if (kind === 'lua' && (lower === 'christmas_sense.lua' || lower === 'skybox.lua')) {
            cloudMessage('Those bundled scripts are protected. Use another file name.');
            return;
        }
        if (lower === '__cs_hwid__') {
            cloudMessage('That file name is reserved. Use another file name.');
            return;
        }
        submit.disabled = true;
        submit.textContent = 'Uploading…';
        try {
            const payload = {
                user_id: state.user.id,
                kind,
                name: file.name,
                content_base64: arrayBufferToBase64(await file.arrayBuffer())
            };
            const { error } = await sb.from('cloud_files').upsert(payload, { onConflict: 'user_id,kind,name' });
            if (error) throw new Error(error.message);
            input.value = '';
            cloudMessage('Uploaded. It will be added to ChristmasSense automatically in the loader.', 'ok');
            toast('Cloud file uploaded', 'success');
            await loadCloudFiles();
        } catch (error) {
            cloudMessage(error.message || 'Could not upload the file.');
        } finally {
            submit.disabled = false;
            submit.textContent = 'Upload to ChristmasSense';
        }
    });
    list.addEventListener('click', async event => {
        const button = event.target.closest('[data-action="delete-cloud"]');
        if (!button) return;
        const id = button.getAttribute('data-id');
        if (!confirm('Delete this cloud file?')) return;
        button.disabled = true;
        const { error } = await sb.from('cloud_files').delete().eq('id', id);
        if (error) {
            toast(error.message || 'Could not delete file', 'error');
            button.disabled = false;
            return;
        }
        toast('Cloud file deleted', 'success');
        await loadCloudFiles();
    });
}

async function loadCloudFiles() {
    const target = document.getElementById('cloud-list');
    if (!target) return;
    const { data, error } = await sb
        .from('cloud_files')
        .select('id,kind,name,content_base64,created_at')
        .order('created_at', { ascending: false });
    if (error) {
        target.innerHTML = '<div class="alert alert-danger">Could not load cloud files.</div>';
        return;
    }
    const visible = (data || []).filter(row => row.name !== '__cs_hwid__');
    if (!visible.length) {
        target.innerHTML = '<p class="card-desc">No cloud files yet.</p>';
        return;
    }
    target.innerHTML = visible.map(row => {
        const size = Math.max(1, Math.round((row.content_base64 || '').length * 0.75 / 1024));
        const label = row.kind === 'lua' ? 'Lua' : 'Config';
        return `<div class="profile-line" style="padding:9px 0;gap:12px">
            <span><strong>${esc(row.name)}</strong><br><small>${esc(formatDate(row.created_at))} · ${size} KB</small></span>
            <span style="display:flex;align-items:center;gap:8px">
                <span class="badge badge-${row.kind === 'lua' ? 'media' : 'moderator'}">${label}</span>
                <button type="button" class="btn btn-sm btn-ghost" data-action="delete-cloud" data-id="${esc(row.id)}">Delete</button>
            </span>
        </div>`;
    }).join('');
}

function bindPasswordEditor() {
    const form = document.getElementById('password-form');
    const message = document.getElementById('password-message');
    const submit = document.getElementById('password-submit');
    if (!form) return;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        message.className = 'form-message';
        const password = form.password.value;
        const password2 = form.password2.value;
        if (password.length < 8) {
            message.textContent = 'Password must be at least 8 characters.';
            message.className = 'form-message show';
            return;
        }
        if (password !== password2) {
            message.textContent = 'Passwords do not match.';
            message.className = 'form-message show';
            return;
        }
        submit.disabled = true;
        submit.textContent = 'Saving…';
        const { error } = await sb.auth.updateUser({ password });
        submit.disabled = false;
        submit.textContent = 'Change password';
        if (error) {
            message.textContent = error.message || 'Could not change password.';
            message.className = 'form-message show';
            return;
        }
        form.reset();
        message.textContent = 'Password changed successfully.';
        message.className = 'form-message show ok';
        toast('Password changed', 'success');
    });
}

async function loadRedemptions() {
    const target = document.getElementById('redemptions');
    const { data, error } = await sb
        .from('key_redemptions')
        .select('key_code,duration_days,expires_at,created_at')
        .eq('user_id', state.user.id)
        .order('created_at', { ascending: false })
        .limit(8);
    if (error) {
        target.innerHTML = `<div class="alert alert-danger">Could not load redemptions.</div>`;
        return;
    }
    if (!data || !data.length) {
        target.innerHTML = `<p class="card-desc">No keys redeemed yet.</p>`;
        return;
    }
    target.innerHTML = `<div class="thread-list">${data.map(row => `
        <div class="profile-line" style="padding:9px 0">
            <span><span class="mono">${esc(row.key_code)}</span><br><small>${esc(formatDate(row.created_at))}</small></span>
            <span class="badge badge-active">+${Number(row.duration_days)}d</span>
        </div>
    `).join('')}</div>`;
}

const form = document.getElementById('redeem-form');
const submit = document.getElementById('redeem-submit');
form.addEventListener('submit', async event => {
    event.preventDefault();
    const code = form.key.value.trim().toUpperCase();
    if (!code) {
        toast('Enter a subscription key', 'error');
        return;
    }
    submit.disabled = true;
    submit.textContent = 'Redeeming…';
    const { data, error } = await sb.rpc('redeem_subscription_key', { p_code: code });
    submit.disabled = false;
    submit.textContent = 'Redeem key';
    if (error) {
        toast(error.message || 'Could not redeem key', 'error');
        return;
    }
    toast(`Key redeemed — +${data.days_added} days added`, 'success');
    form.reset();
    await refreshProfile();
    render();
    loadRedemptions();
});

main();
