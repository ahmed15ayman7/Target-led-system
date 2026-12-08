// Local-only shim: supabase-js always calls <url>/rest/v1/..., and PostgREST
// serves from the root. This forwards /rest/v1/* to PostgREST so the app uses
// exactly the same client code it uses against the hosted project.
// Started by db/local/start.sh. Never deployed.
import http from 'node:http';

const LISTEN = Number(process.env.PROXY_PORT || 3001);
const TARGET = Number(process.env.POSTGREST_PORT || 3011);
const PREFIX = '/rest/v1';

http
  .createServer((req, res) => {
    const url = req.url || '/';
    if (!url.startsWith(PREFIX)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"message":"local proxy: only /rest/v1 is mapped"}');
      return;
    }
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: TARGET,
        method: req.method,
        path: url.slice(PREFIX.length) || '/',
        headers: { ...req.headers, host: `127.0.0.1:${TARGET}` },
      },
      (up) => {
        res.writeHead(up.statusCode || 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on('error', (e) => {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: 'postgrest unreachable: ' + e.message }));
    });
    req.pipe(upstream);
  })
  .listen(LISTEN, '127.0.0.1', () => console.log(`local proxy :${LISTEN}/rest/v1 -> postgrest :${TARGET}`));
