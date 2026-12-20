import http from 'node:http';

const hoere = (server) => new Promise((res) => server.listen(0, '127.0.0.1', () => res(server.address().port)));

// Ziel-Server: Pfad -> { status, location }. Zaehlt Aufrufe je Pfad.
export async function starteZiel() {
  const st = { routen: {}, aufrufe: {} };
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0]; st.aufrufe[p] = (st.aufrufe[p] || 0) + 1;
    const r = typeof st.routen[p] === 'function' ? st.routen[p](st.aufrufe[p]) : st.routen[p] || { status: 404 };
    res.writeHead(r.status, r.location ? { location: r.location } : {}); res.end('Antwortinhalt wird nie gelesen');
  });
  const port = await hoere(server);
  return { st, port, basis: `http://127.0.0.1:${port}`, stop: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

// Attrappe der GitHub-Schnittstelle (nur die vom Waechter genutzten Aufrufe), in-memory.
export async function starteGithub() {
  const st = { blobs: {}, trees: {}, commits: [], refs: {}, issues: [], anfragen: [], fehler: null, n: 0 };
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const url = new URL(req.url, 'http://x'); const pfad = url.pathname.replace('/repos/o/r', '');
    st.anfragen.push({ methode: req.method, pfad, auth: req.headers.authorization || null, body });
    const sende = (code, o) => { const t = typeof o === 'string' ? o : JSON.stringify(o ?? {}); res.writeHead(code, { 'content-type': 'application/json' }); res.end(t); };
    const f = st.fehler && st.fehler(req.method, pfad); if (f) return sende(f, { message: 'Attrappe: eingespritzter Fehler' });
    const j = body ? JSON.parse(body) : {};
    if (req.method === 'GET' && pfad === '/contents/status.json') {
      const sha = st.refs.status; if (!sha) return sende(404, { message: 'Not Found' });
      return sende(200, st.blobs[st.trees[st.commits.find((c) => c.sha === sha).tree]]);
    }
    if (req.method === 'POST' && pfad === '/git/blobs') { const sha = `blob${++st.n}`; st.blobs[sha] = j.content; return sende(201, { sha }); }
    if (req.method === 'POST' && pfad === '/git/trees') { const sha = `tree${++st.n}`; st.trees[sha] = j.tree[0].sha; return sende(201, { sha }); }
    if (req.method === 'POST' && pfad === '/git/commits') { const sha = `commit${++st.n}`; st.commits.push({ sha, tree: j.tree, parents: j.parents }); return sende(201, { sha }); }
    if (req.method === 'GET' && pfad === '/git/ref/heads/status') return st.refs.status ? sende(200, { object: { sha: st.refs.status } }) : sende(404, {});
    if (req.method === 'POST' && pfad === '/git/refs') { st.refs.status = j.sha; return sende(201, {}); }
    if (req.method === 'PATCH' && pfad === '/git/refs/heads/status') { st.refs.status = j.sha; return sende(200, {}); }
    if (req.method === 'POST' && pfad === '/issues') { const nr = st.issues.length + 1; st.issues.push({ number: nr, title: j.title, body: j.body, labels: j.labels, state: 'open' }); return sende(201, { number: nr }); }
    const m = /^\/issues\/(\d+)$/.exec(pfad);
    if (req.method === 'PATCH' && m) { const i = st.issues[Number(m[1]) - 1]; if (!i) return sende(404, {}); i.state = j.state; return sende(200, {}); }
    return sende(404, { message: 'unbekannt' });
  });
  const port = await hoere(server);
  const status = () => (st.refs.status ? JSON.parse(st.blobs[st.trees[st.commits.find((c) => c.sha === st.refs.status).tree]]) : null);
  return { st, port, url: `http://127.0.0.1:${port}`, status, stop: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

export const TOKEN = 'ghs_FAKE_TOKEN_0123456789abcdefABCDEF';
export const umgebung = (gh, extra = {}) => ({ GITHUB_TOKEN: TOKEN, GITHUB_REPOSITORY: 'o/r', GITHUB_API_URL: gh.url, EVENT_NAME: 'schedule', ...extra });
export const keinWarten = async () => {};
