import { boot, sb } from './app.js?v=7';

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const state = await boot();
    if (state.session) location.href = 'account.html';
}

const form = document.getElementById('register-form');
const message = document.getElementById('form-message');
const submit = document.getElementById('register-submit');
const inviteHint = document.getElementById('invite-hint');
let inviteValid = null;
let inviteTimer = null;

function showMessage(text, ok = false) {
    message.textContent = text;
    message.className = `form-message show${ok ? ' ok' : ''}`;
}

function clearMessage() {
    message.className = 'form-message';
    message.textContent = '';
}

async function checkInvite(code) {
    const clean = code.trim().toUpperCase();
    if (!clean) {
        inviteValid = null;
        inviteHint.textContent = 'Codes are single-use and case-insensitive.';
        inviteHint.style.color = '';
        return false;
    }
    const { data, error } = await sb.rpc('validate_invite', { p_code: clean });
    if (error) {
        inviteValid = null;
        return false;
    }
    inviteValid = !!data;
    inviteHint.textContent = inviteValid ? 'Invite code is valid.' : 'Invite code is invalid or already used.';
    inviteHint.style.color = inviteValid ? '#9ff0c1' : '#ff9aa5';
    return inviteValid;
}

form.invite.addEventListener('input', () => {
    clearTimeout(inviteTimer);
    inviteValid = null;
    inviteHint.textContent = 'Checking invite…';
    inviteHint.style.color = '';
    inviteTimer = setTimeout(() => checkInvite(form.invite.value), 420);
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    clearMessage();

    const code = form.invite.value.trim().toUpperCase();
    const username = form.username.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const password2 = form.password2.value;

    if (!code) return showMessage('Enter your invite code.');
    if (username.length < 2 || username.length > 32) return showMessage('Username must be between 2 and 32 characters.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return showMessage('Enter a valid email address.');
    if (password.length < 8) return showMessage('Password must be at least 8 characters.');
    if (password !== password2) return showMessage('Passwords do not match.');

    submit.disabled = true;
    submit.textContent = 'Checking invite…';
    const okInvite = await checkInvite(code);
    if (!okInvite) {
        submit.disabled = false;
        submit.textContent = 'Create account';
        return showMessage('Invite code is invalid or already used.');
    }

    submit.textContent = 'Creating account…';
    const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
            data: { username, invite_code: code }
        }
    });

    if (error) {
        submit.disabled = false;
        submit.textContent = 'Create account';
        const text = String(error.message || '');
        if (/invalid or already used invite/i.test(text)) return showMessage('Invite code is invalid or already used.');
        if (/duplicate|unique|username/i.test(text)) return showMessage('That username or email is already registered.');
        return showMessage(text || 'Could not create account.');
    }

    if (data.session) {
        submit.textContent = 'Account created';
        location.href = 'account.html';
        return;
    }

    // Fallback when email confirmation is enabled in the Supabase project.
    const login = await sb.auth.signInWithPassword({ email, password });
    submit.disabled = false;
    submit.textContent = 'Create account';
    if (login.data?.session) {
        location.href = 'account.html';
        return;
    }
    showMessage('Account created. You can now sign in with your email and password.', true);
    form.reset();
});

main();
