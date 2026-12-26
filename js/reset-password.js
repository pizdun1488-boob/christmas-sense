import { sb } from './app.js?v=7';

document.getElementById('year').textContent = new Date().getFullYear();

const form = document.getElementById('reset-form');
const message = document.getElementById('form-message');
const submit = document.getElementById('reset-submit');
const expired = document.getElementById('reset-expired');
const back = document.getElementById('reset-back');
const subtitle = document.getElementById('reset-subtitle');

function showMessage(text, kind = 'success') {
    message.textContent = text;
    message.className = `form-message show ${kind === 'error' ? '' : 'ok'}`;
}

async function waitForSession() {
    const { data } = await sb.auth.getSession();
    if (data.session) return data.session;
    return await new Promise(resolve => {
        let subscription = null;
        let timeout = null;
        let done = false;
        const finish = session => {
            if (done) return;
            done = true;
            if (timeout) clearTimeout(timeout);
            if (subscription) subscription.unsubscribe();
            resolve(session);
        };
        timeout = setTimeout(() => finish(null), 3000);
        const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
            if (session && (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY' || event === 'INITIAL_SESSION')) {
                finish(session);
            }
        });
        subscription = listener.subscription;
        if (subscription && subscription.closed) finish(null);
    });
}

async function main() {
    subtitle.textContent = 'Checking your reset link…';
    const session = await waitForSession();
    if (!session) {
        expired.hidden = false;
        back.hidden = false;
        return;
    }
    subtitle.textContent = 'Enter a new password for your ChristmasSense account.';
    form.hidden = false;
    back.hidden = false;
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    message.className = 'form-message';
    const password = form.password.value;
    const password2 = form.password2.value;
    if (password.length < 8) {
        showMessage('Password must be at least 8 characters.', 'error');
        return;
    }
    if (password !== password2) {
        showMessage('Passwords do not match.', 'error');
        return;
    }
    submit.disabled = true;
    submit.textContent = 'Saving…';
    const { error } = await sb.auth.updateUser({ password });
    submit.disabled = false;
    submit.textContent = 'Save new password';
    if (error) {
        showMessage(error.message || 'Could not update the password. Request a new reset link.', 'error');
        return;
    }
    form.reset();
    if (location.hash) {
        history.replaceState(null, '', location.pathname);
    }
    showMessage('Password updated. Redirecting to your account…');
    setTimeout(() => {
        location.href = 'account.html';
    }, 1400);
});

main();
