const form = document.getElementById('login-form');
const errorEl = document.getElementById('error');
const submit = document.getElementById('submit');

const next = new URLSearchParams(location.search).get('next') || '/dashboard/';

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorEl.textContent = '';
  submit.disabled = true;
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: document.getElementById('username').value.trim(),
        password: document.getElementById('password').value
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Tidak bisa masuk.');
    location.href = next.startsWith('/') ? next : '/dashboard/';
  } catch (error) {
    errorEl.textContent = error.message;
    submit.disabled = false;
  }
});

// Already signed in? Go straight to the dashboard.
fetch('/api/auth/me')
  .then((r) => r.json())
  .then((me) => {
    if (me.loggedIn) location.href = next.startsWith('/') ? next : '/dashboard/';
  })
  .catch(() => {});
