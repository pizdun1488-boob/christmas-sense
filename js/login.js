import { boot, sb, safeNext } from './app.js?v=7';

const next = safeNext('account.html');

async function main() {
    document.getElementById('year').textContent = new Date().getFullYear();
    const state = await boot();
    if (state.session) {
        location.href = next;
        return;
    }
}

const form = document.getElementById('login-form');
const message = document.getElementById('form-message');
const submit = document.getElementById('login-submit');

function showError(text) {
    message.textContent = text;
    message.className = 'form-message show';
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    message.className = 'form-message';
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || !password) {
        showError('Enter your email and password.');
        return;
    }
    submit.disabled = true;
    submit.textContent = 'Signing in…';
    const { error } = await sb.auth.signInWithPassword({ email, password });
    submit.disabled = false;
    submit.textContent = 'Sign in';
    if (error) {
        showError(error.message || 'Invalid email or password.');
        return;
    }
    location.href = next;
});

main();
