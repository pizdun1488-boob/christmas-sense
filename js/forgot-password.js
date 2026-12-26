import { sb } from './app.js?v=7';

document.getElementById('year').textContent = new Date().getFullYear();

const form = document.getElementById('forgot-form');
const message = document.getElementById('form-message');
const submit = document.getElementById('forgot-submit');

function showMessage(text, kind = 'success') {
    message.textContent = text;
    message.className = `form-message show ${kind === 'error' ? '' : 'ok'}`;
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    message.className = 'form-message';
    const email = form.email.value.trim();
    if (!email) {
        showMessage('Enter your email address.', 'error');
        return;
    }
    submit.disabled = true;
    submit.textContent = 'Sending…';
    const redirectTo = new URL('reset-password.html', location.href).href;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    submit.disabled = false;
    submit.textContent = 'Send reset link';
    if (error) {
        showMessage(error.message || 'Could not send the reset email. Try again later.', 'error');
        return;
    }
    form.reset();
    showMessage('If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.');
});
