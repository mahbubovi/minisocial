const $ = id => document.getElementById(id);
let auth = JSON.parse(localStorage.getItem('social') || 'null');
let view = { tab: 'all' };
let latest = 0;

// Builds an element. Strings become text nodes, so user input is never run as HTML.
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter(Boolean));
  return el;
}

async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth?.token}` }
  });
  const data = await res.json();
  if (res.status === 401 && !path.startsWith('/auth')) logout();
  if (!res.ok) throw new Error(data.error);
  return data;
}

async function act(path, method, body) {
  try {
    await api(path, method, body);
    await render();
    return true;
  } catch (e) {
    $('error').textContent = e.message;
    return false;
  }
}

function box(label, maxLength, send) {
  const input = h('input', { placeholder: label, ariaLabel: label, maxLength, required: true });
  const form = h('form', { className: 'row' }, input, h('button', {}, 'Send'));
  form.onsubmit = async e => {
    e.preventDefault();
    const text = input.value;
    input.value = ''; // clear first so the redraw does not copy it back
    if (!(await send(text))) input.value = text;
  };
  return form;
}

const button = (text, onclick) => h('button', { type: 'button', onclick }, text);
const go = next => { view = next; $('view').replaceChildren(h('p', {}, 'Loading…')); render(); };

function postCard(p) {
  const like = button(`${p.liked ? 'Unlike' : 'Like'} (${p.likes})`,
    () => act(`/posts/${p._id}/like`, 'PUT', { on: !p.liked }));
  like.setAttribute('aria-pressed', p.liked);
  const author = button(`@${p.author.username}`, () => go({ user: p.author.username }));
  author.className = 'link';

  return h('article', {},
    author,
    h('small', {}, ` ${new Date(p.createdAt).toLocaleString()}`),
    h('p', {}, p.text),
    like,
    p.mine && button('Delete', () => confirm('Delete this post?') && act(`/posts/${p._id}`, 'DELETE')),
    ...p.comments.map(c => h('p', { className: 'comment' }, h('b', {}, `@${c.author.username} `), c.text)),
    box('Write a comment', 300, text => act(`/posts/${p._id}/comments`, 'POST', { text }))
  );
}

function profile(u) {
  return h('header', {},
    h('h2', {}, `@${u.username}`),
    h('p', {}, u.bio || 'No bio yet.'),
    h('p', {}, `${u.followers} followers · ${u.following} following`),
    u.me
      ? box('Update your bio', 160, bio => act('/me', 'PUT', { bio }))
      : button(u.followed ? 'Unfollow' : 'Follow', () => act(`/users/${u.username}/follow`, 'PUT', { on: !u.followed }))
  );
}

async function render() {
  $('auth').hidden = !!auth;
  $('app').hidden = !auth;
  if (!auth) return;
  const id = ++latest, current = view;
  try {
    const data = await api(current.user ? `/users/${current.user}` : `/posts?tab=${current.tab}`);
    if (id !== latest) return; // a newer request replaced this one
    const posts = current.user ? data.posts : data;
    // keep half-typed text when the page redraws
    const drafts = new Map([...$('view').querySelectorAll('input')].map(i => [i.dataset.key, i.value]));
    const top = current.user ? profile(data) : box('What’s new?', 500, text => act('/posts', 'POST', { text }));
    top.dataset.key = current.user || current.tab;
    $('view').replaceChildren(top,
      ...(posts.length ? posts.map(p => Object.assign(postCard(p), { id: p._id })) : [h('p', {}, 'No posts here yet.')]));
    $('view').querySelectorAll('input').forEach(i => {
      i.dataset.key = `${i.closest('article')?.id || top.dataset.key}`;
      i.value = drafts.get(i.dataset.key) || '';
    });
    $('error').textContent = '';
  } catch (e) {
    $('error').textContent = e.message;
  }
}

function logout() {
  localStorage.removeItem('social');
  auth = null;
  view = { tab: 'all' };
  $('view').replaceChildren();
  render();
}

$('auth-form').onsubmit = async e => {
  e.preventDefault();
  const form = e.target;
  try {
    auth = await api(`/auth/${e.submitter.value}`, 'POST', Object.fromEntries(new FormData(form)));
    localStorage.setItem('social', JSON.stringify(auth));
    form.reset();
    $('error').textContent = '';
    render();
  } catch (err) {
    $('error').textContent = err.message;
  }
};
$('logout').onclick = logout;
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () =>
  go(b.dataset.go === 'me' ? { user: auth.username } : { tab: b.dataset.go }));
render();
