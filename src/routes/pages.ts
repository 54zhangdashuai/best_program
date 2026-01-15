import { Router, Request, Response } from 'express';
import crypto from 'crypto';

const router = Router();

const adminPassword = process.env.ADMIN_PASSWORD || '54zds';
const adminAuthSecret = process.env.ADMIN_AUTH_SECRET || crypto.createHash('sha256').update(adminPassword).digest('hex');
const adminCookieName = 'am_admin';

const base64UrlEncode = (input: Buffer | string) => {
  const b = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return b
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
};

const base64UrlDecodeToString = (input: string) => {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
};

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
};

const signToken = (payload: string) => {
  return base64UrlEncode(crypto.createHmac('sha256', adminAuthSecret).update(payload).digest());
};

const verifyAuthToken = (token: string | undefined) => {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [p, s] = parts;
  if (!p || !s) return false;
  const expected = signToken(p);
  if (!safeEqual(expected, s)) return false;
  try {
    const payloadStr = base64UrlDecodeToString(p);
    const payload = JSON.parse(payloadStr) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    if (payload.exp * 1000 <= Date.now()) return false;
    return true;
  } catch {
    return false;
  }
};

const parseCookies = (cookieHeader: string | undefined) => {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) return;
    out[k] = decodeURIComponent(v);
  });
  return out;
};

const isAdminAuthed = (req: Request) => {
  const cookies = parseCookies(req.headers.cookie as string | undefined);
  return verifyAuthToken(cookies[adminCookieName]);
};

const html = (title: string, body: string) => `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { font-family: -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial; margin: 0; background:#0b1020; color:#e8ecff; }
    .wrap { max-width: 960px; margin: 0 auto; padding: 24px; }
    .card { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 18px; }
    h1 { margin: 0 0 12px; font-size: 22px; }
    .muted { color:#aeb6e6; font-size: 13px; }
    button { background:#4f7cff; color:white; border:0; padding: 12px 14px; border-radius: 12px; font-weight: 600; cursor:pointer; }
    button:disabled { opacity:0.5; cursor:not-allowed; }
    .list { display:grid; gap:10px; margin-top: 14px; }
    .row { display:flex; align-items:center; gap:10px; padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.05); }
    .row input { width: 18px; height: 18px; }
    .rank { display:flex; justify-content:space-between; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.05); }
    .rank strong { font-size: 16px; }
    .grid { display:grid; gap: 12px; grid-template-columns: 1fr; }
    @media (min-width: 900px) { .grid { grid-template-columns: 1fr 1fr; } h1 { font-size: 28px; } }
  </style>
</head>
<body>
  <div class="wrap">${body}</div>
</body>
</html>`;

router.get('/admin/login', (req: Request, res: Response) => {
  const nextUrl = (req.query.next as string | undefined) || '/admin';
  const body = `
  <div class="card">
    <h1>管理后台登录</h1>
    <div class="muted">请输入密码后进入管理后台</div>
    <div style="margin-top:14px; display:grid; gap:10px;">
      <input id="pwd" type="password" placeholder="密码" style="width:100%; padding:12px 14px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
      <button id="login">进入</button>
      <div id="msg" class="muted"></div>
    </div>
  </div>
  <script>
    const nextUrl = ${JSON.stringify(nextUrl)};
    const pwdEl = document.getElementById('pwd');
    const loginBtn = document.getElementById('login');
    const msgEl = document.getElementById('msg');
    function setMsg(t){ msgEl.textContent = t || ''; }
    async function login() {
      const password = (pwdEl.value || '').trim();
      if (!password) { setMsg('请输入密码'); return; }
      loginBtn.disabled = true;
      setMsg('验证中...');
      try {
        const r = await fetch('/api/v1/admin/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password })
        });
        const j = await r.json();
        if (j.success) {
          location.href = nextUrl || '/admin';
          return;
        }
        setMsg(j.error && j.error.message ? j.error.message : '密码错误');
      } catch (e) {
        setMsg('登录失败');
      } finally {
        loginBtn.disabled = false;
      }
    }
    loginBtn.addEventListener('click', login);
    pwdEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });
  </script>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html('管理后台登录', body));
});

router.get('/admin', (req: Request, res: Response) => {
  if (!isAdminAuthed(req)) {
    res.redirect(`/admin/login?next=${encodeURIComponent('/admin')}`);
    return;
  }

  const body = `
  <div class="card">
    <h1>会话管理</h1>
    <div class="muted">创建、查看并进入具体会话的管理页面</div>
    <div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
      <button id="refresh">刷新列表</button>
      <button id="logout">退出登录</button>
      <span id="msg" class="muted"></span>
    </div>
  </div>

  <div class="card" style="margin-top:14px;">
    <h1>创建会话</h1>
    <div class="row" style="align-items:flex-start;">
      <div style="flex:1; display:grid; gap:10px;">
        <div>
          <div class="muted">会话名称</div>
          <input id="newName" style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
        </div>
        <div>
          <div class="muted">描述（可选）</div>
          <input id="newDesc" style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
        </div>
      </div>
      <div style="display:flex; align-items:flex-end;">
        <button id="create" style="height:44px;">创建</button>
      </div>
    </div>
  </div>

  <div class="card" style="margin-top:14px;">
    <h1>会话列表</h1>
    <div id="list" class="list"></div>
  </div>

  <script>
    const msgEl = document.getElementById('msg');
    const listEl = document.getElementById('list');
    const refreshBtn = document.getElementById('refresh');
    const logoutBtn = document.getElementById('logout');
    const createBtn = document.getElementById('create');
    const newNameEl = document.getElementById('newName');
    const newDescEl = document.getElementById('newDesc');
    function setMsg(t){ msgEl.textContent = t || ''; }

    async function load() {
      setMsg('加载中...');
      try {
        const r = await fetch('/api/v1/admin/sessions');
        const j = await r.json();
        if (!j.success) throw new Error('加载失败');
        const rows = j.data || [];
        listEl.innerHTML = '';
        rows.forEach(s => {
          const row = document.createElement('div');
          row.className = 'row';
          row.style.alignItems = 'flex-start';
          const left = document.createElement('div');
          left.style.flex = '1';
          left.innerHTML =
            '<div><strong>' + (s.name || '-') + '</strong></div>' +
            (s.description ? '<div class="muted" style="margin-top:6px;">' + s.description + '</div>' : '') +
            '<div class="muted" style="margin-top:6px;">ID：' + s.id + '</div>' +
            '<div class="muted" style="margin-top:6px; display:flex; gap:10px; flex-wrap:wrap;">' +
              '<a href="/admin/' + s.id + '" style="color:#aeb6e6;">进入管理</a>' +
              '<a href="/vote/' + s.id + '" style="color:#aeb6e6;">投票页</a>' +
              '<a href="/results/' + s.id + '" style="color:#aeb6e6;">大屏页</a>' +
            '</div>';
          row.appendChild(left);
          listEl.appendChild(row);
        });
        setMsg('');
      } catch(e) {
        setMsg('加载失败');
      }
    }

    async function createSession() {
      const name = (newNameEl.value || '').trim();
      const description = (newDescEl.value || '').trim();
      if (!name) { setMsg('请输入会话名称'); return; }
      createBtn.disabled = true;
      setMsg('创建中...');
      try {
        const r = await fetch('/api/v1/admin/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, ...(description ? { description } : {}), config: { maxSelectionsPerUser: 2, allowRevoting: true, isActive: true } })
        });
        const j = await r.json();
        if (j.success) {
          newNameEl.value = '';
          newDescEl.value = '';
          setMsg('已创建');
          await load();
        } else {
          setMsg(j.error && j.error.message ? j.error.message : '创建失败');
        }
      } finally {
        createBtn.disabled = false;
      }
    }

    async function logout() {
      logoutBtn.disabled = true;
      setMsg('退出中...');
      try {
        await fetch('/api/v1/admin/auth/logout', { method: 'POST' });
      } finally {
        location.href = '/admin/login?next=' + encodeURIComponent('/admin');
      }
    }

    refreshBtn.addEventListener('click', load);
    createBtn.addEventListener('click', createSession);
    logoutBtn.addEventListener('click', logout);
    load();
  </script>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html('会话管理', body));
});

/**
 * 简易投票页面：/vote/:sessionId
 * 说明：这是“无前端”的过渡实现，满足手机扫码打开投票页面的需求。
 */
router.get('/vote/:sessionId', (req: Request, res: Response) => {
  const { sessionId } = req.params;
  const body = `
  <div class="card">
    <h1>投票</h1>
    <div class="muted">会话ID：${sessionId}</div>
    <div class="muted" style="margin-top:6px;">请勾选两个你支持的节目后提交。</div>
    <div id="programs" class="list"></div>
    <div style="margin-top:14px; display:flex; gap:10px; align-items:center;">
      <button id="submit">提交投票</button>
      <span id="msg" class="muted"></span>
    </div>
  </div>
  <script>
    const sessionId = ${JSON.stringify(sessionId)};
    const programsEl = document.getElementById('programs');
    const submitBtn = document.getElementById('submit');
    const msgEl = document.getElementById('msg');
    let finished = false;

    async function loadPrograms() {
      if (finished) return;
      msgEl.textContent = '加载节目中...';
      const r = await fetch('/api/v1/voting/sessions/' + sessionId + '/programs');
      const j = await r.json();
      if (!j.success) { msgEl.textContent = '加载失败'; return; }
      programsEl.innerHTML = '';
      j.data.programs.forEach(p => {
        const row = document.createElement('label');
        row.className = 'row';
        row.innerHTML = '<input type=\"checkbox\" value=\"' + p.id + '\" />' +
          '<div><div><strong>' + p.order + '. ' + p.name + '</strong></div>' +
          (p.performer ? '<div class=\"muted\">表演者：' + p.performer + '</div>' : '') +
          (p.description ? '<div class=\"muted\">' + p.description + '</div>' : '') +
          '</div>';
        programsEl.appendChild(row);
      });
      msgEl.textContent = '';
    }

    async function submitVote() {
      if (finished) return;
      const checked = Array.from(document.querySelectorAll('input[type=checkbox]:checked')).map(x => x.value);
      if (checked.length !== 2) { msgEl.textContent = '必须选择两个节目'; return; }
      
      submitBtn.disabled = true;
      msgEl.textContent = '提交中...';
      
      try {
        const r = await fetch('/api/v1/voting/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, programIds: checked })
        });
        
        const j = await r.json();
        
        if (j.success) {
          finished = true;
          programsEl.innerHTML = '';
          submitBtn.style.display = 'none';
          msgEl.textContent = '投票成功，感谢参与！';
        } else {
          msgEl.textContent = j.message || (j.error && j.error.message) || '提交失败';
          submitBtn.disabled = false;
        }
      } catch (e) {
        console.error('Submission error:', e);
        msgEl.textContent = '网络请求失败，请稍后重试';
        submitBtn.disabled = false;
      }
    }

    submitBtn.addEventListener('click', submitVote);
    loadPrograms();
  </script>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html('投票', body));
});

/**
 * 大屏页面：/results/:sessionId
 * 自动轮询排名接口，适合投影/电视。
 */
router.get('/results/:sessionId', (req: Request, res: Response) => {
  const { sessionId } = req.params;
  const body = `
  <div class="card">
    <h1>实时排名（大屏）</h1>
    <div class="muted">会话ID：${sessionId} · 每2秒自动刷新</div>
    <div id="list" class="grid" style="margin-top:14px;"></div>
    <div id="err" class="muted" style="margin-top:10px;"></div>
  </div>
  <script>
    const sessionId = ${JSON.stringify(sessionId)};
    const listEl = document.getElementById('list');
    const errEl = document.getElementById('err');
    async function tick() {
      try {
        const r = await fetch('/api/v1/rankings/' + sessionId);
        const j = await r.json();
        if (!j.success) throw new Error('加载失败');
        const rows = j.data.rankings || [];
        listEl.innerHTML = rows.map(x => (
          '<div class=\"rank\">' +
            '<div><strong>#' + x.rank + '</strong> ' + x.name + (x.performer ? '<span class=\"muted\">（' + x.performer + '）</span>' : '') + '</div>' +
            '<div><strong>' + x.voteCount + '</strong></div>' +
          '</div>'
        )).join('');
        errEl.textContent = '';
      } catch (e) {
        errEl.textContent = '刷新失败，请检查服务是否可用';
      }
    }
    tick();
    setInterval(tick, 2000);
  </script>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html('实时排名', body));
});

router.get('/admin/:sessionId', (req: Request, res: Response) => {
  const { sessionId } = req.params;
  if (!isAdminAuthed(req)) {
    res.redirect(`/admin/login?next=${encodeURIComponent(`/admin/${sessionId}`)}`);
    return;
  }
  const body = `
  <div class="card">
    <h1>管理后台</h1>
    <div class="muted">会话ID：${sessionId}</div>
    <div class="muted" style="margin-top:6px;">管理节目名单与投票情况，支持一键清零重新开始。</div>
    <div id="summary" class="muted" style="margin-top:10px;"></div>
    <div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap;">
      <a href="/admin" style="color:#aeb6e6; align-self:center;">返回会话列表</a>
      <a href="/vote/${sessionId}" style="color:#aeb6e6; align-self:center;">投票页</a>
      <a href="/results/${sessionId}" style="color:#aeb6e6; align-self:center;">大屏页</a>
      <button id="refresh">刷新</button>
      <button id="reset">一键清零</button>
      <button id="logout">退出登录</button>
      <span id="msg" class="muted"></span>
    </div>
  </div>

  <div class="card" style="margin-top:14px;">
    <h1>节目列表</h1>
    <div id="list" class="list"></div>
  </div>

  <div class="card" style="margin-top:14px;">
    <h1>新增节目</h1>
    <div class="row" style="align-items:flex-start;">
      <div style="flex:1; display:grid; gap:10px;">
        <div>
          <div class="muted">节目名</div>
          <input id="newName" style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
        </div>
        <div>
          <div class="muted">表演者（可选）</div>
          <input id="newPerformer" style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
        </div>
        <div>
          <div class="muted">描述（可选）</div>
          <input id="newDesc" style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;" />
        </div>
      </div>
      <div style="display:flex; align-items:flex-end;">
        <button id="add" style="height:44px;">添加</button>
      </div>
    </div>
  </div>

  <script>
    const sessionId = ${JSON.stringify(sessionId)};
    const listEl = document.getElementById('list');
    const msgEl = document.getElementById('msg');
    const summaryEl = document.getElementById('summary');
    const refreshBtn = document.getElementById('refresh');
    const resetBtn = document.getElementById('reset');
    const logoutBtn = document.getElementById('logout');
    const addBtn = document.getElementById('add');
    const newNameEl = document.getElementById('newName');
    const newPerformerEl = document.getElementById('newPerformer');
    const newDescEl = document.getElementById('newDesc');

    function setMsg(text) {
      msgEl.textContent = text || '';
    }

    async function load() {
      setMsg('加载中...');
      try {
        const r = await fetch('/api/v1/admin/sessions/' + sessionId + '/stats');
        const j = await r.json();
        if (!j.success) throw new Error(j.message || (j.error && j.error.message) || '加载失败');

        const stats = j.data.stats || {};
        const rankings = j.data.rankings || [];

        summaryEl.textContent = '总投票数：' + stats.totalVotes + ' · 节目数：' + stats.totalPrograms + ' · 活跃用户：' + stats.activeUsers;

        listEl.innerHTML = '';
        rankings.forEach(item => {
          const row = document.createElement('div');
          row.className = 'row';
          row.style.alignItems = 'flex-start';

          const left = document.createElement('div');
          left.style.flex = '1';
          left.innerHTML =
            '<div><strong>#' + item.rank + '</strong> <span class=\"muted\">票数：</span><strong>' + item.voteCount + '</strong></div>' +
            '<div style=\"margin-top:8px;\"><div class=\"muted\">节目名</div>' +
              '<input data-k=\"name\" value=\"' + (item.name || '') + '\" style=\"width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;\" />' +
            '</div>' +
            '<div style=\"margin-top:8px;\"><div class=\"muted\">表演者</div>' +
              '<input data-k=\"performer\" value=\"' + (item.performer || '') + '\" style=\"width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;\" />' +
            '</div>' +
            '<div style=\"margin-top:8px;\"><div class=\"muted\">描述</div>' +
              '<input data-k=\"description\" value=\"' + (item.description || '') + '\" style=\"width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.06); color:#e8ecff;\" />' +
            '</div>';

          const right = document.createElement('div');
          right.style.display = 'flex';
          right.style.gap = '10px';

          const saveBtn = document.createElement('button');
          saveBtn.textContent = '保存';
          saveBtn.addEventListener('click', async () => {
            setMsg('保存中...');
            const name = left.querySelector('input[data-k=\"name\"]').value;
            const performer = left.querySelector('input[data-k=\"performer\"]').value;
            const description = left.querySelector('input[data-k=\"description\"]').value;
            const rr = await fetch('/api/v1/admin/programs/' + item.programId, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name, performer, description })
            });
            const jj = await rr.json();
            if (jj.success) {
              setMsg('已保存');
              await load();
            } else {
              setMsg(jj.message || (jj.error && jj.error.message) || '保存失败');
            }
          });

          const delBtn = document.createElement('button');
          delBtn.textContent = '删除';
          delBtn.addEventListener('click', async () => {
            if (!confirm('确定删除该节目吗？')) return;
            setMsg('删除中...');
            const rr = await fetch('/api/v1/admin/programs/' + item.programId, { method: 'DELETE' });
            const jj = await rr.json();
            if (jj.success) {
              setMsg('已删除');
              await load();
            } else {
              setMsg(jj.message || (jj.error && jj.error.message) || '删除失败');
            }
          });

          right.appendChild(saveBtn);
          right.appendChild(delBtn);
          row.appendChild(left);
          row.appendChild(right);
          listEl.appendChild(row);
        });

        setMsg('');
      } catch (e) {
        setMsg('加载失败');
      }
    }

    async function addProgram() {
      const name = (newNameEl.value || '').trim();
      const performer = (newPerformerEl.value || '').trim();
      const description = (newDescEl.value || '').trim();
      if (!name) { setMsg('请输入节目名'); return; }

      addBtn.disabled = true;
      setMsg('添加中...');
      try {
        const r = await fetch('/api/v1/admin/sessions/' + sessionId + '/programs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            ...(performer ? { performer } : {}),
            ...(description ? { description } : {})
          })
        });
        const j = await r.json();
        if (j.success) {
          newNameEl.value = '';
          newPerformerEl.value = '';
          newDescEl.value = '';
          setMsg('已添加');
          await load();
        } else {
          setMsg(j.message || (j.error && j.error.message) || '添加失败');
        }
      } finally {
        addBtn.disabled = false;
      }
    }

    async function resetSession() {
      const key = prompt('此操作将清空该会话所有投票记录且不可恢复。请输入“清零”确认');
      if (key !== '清零') return;
      resetBtn.disabled = true;
      setMsg('清零中...');
      try {
        const r = await fetch('/api/v1/admin/sessions/' + sessionId + '/reset', { method: 'POST' });
        const j = await r.json();
        if (j.success) {
          setMsg('已清零');
          await load();
        } else {
          setMsg(j.message || (j.error && j.error.message) || '清零失败');
        }
      } finally {
        resetBtn.disabled = false;
      }
    }

    async function logout() {
      logoutBtn.disabled = true;
      setMsg('退出中...');
      try {
        await fetch('/api/v1/admin/auth/logout', { method: 'POST' });
      } finally {
        location.href = '/admin/login?next=' + encodeURIComponent('/admin/' + sessionId);
      }
    }

    refreshBtn.addEventListener('click', load);
    addBtn.addEventListener('click', addProgram);
    resetBtn.addEventListener('click', resetSession);
    logoutBtn.addEventListener('click', logout);
    load();
  </script>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html('管理后台', body));
});

export default router;


