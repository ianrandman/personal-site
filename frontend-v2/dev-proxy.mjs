import http from 'node:http';
import net from 'node:net';

const PROXY_PORT = 3000;
const CRA_PORT = 3001;
const VITE_PORT = 5173;

function getTargetPort(url = '/') {
  return url === '/v2' || url.startsWith('/v2/') || url.startsWith('/v2?') ? VITE_PORT : CRA_PORT;
}

const server = http.createServer((req, res) => {
  const targetPort = getTargetPort(req.url);
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: targetPort,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${targetPort}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    },
  );

  proxyReq.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end(`Proxy error (target port ${targetPort}): ${err.message}`);
  });

  req.pipe(proxyReq, { end: true });
});

server.on('upgrade', (req, socket, head) => {
  const targetPort = getTargetPort(req.url);
  const proxySocket = net.connect(targetPort, '127.0.0.1', () => {
    const headerLines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const val = name.toLowerCase() === 'host' ? `127.0.0.1:${targetPort}` : req.rawHeaders[i + 1];
      headerLines.push(`${name}: ${val}`);
    }
    proxySocket.write(`${headerLines.join('\r\n')}\r\n\r\n`);
    if (head.length > 0) proxySocket.write(head);
    socket.pipe(proxySocket).pipe(socket);
  });

  proxySocket.on('error', () => socket.destroy());
  socket.on('error', () => proxySocket.destroy());
});

server.listen(PROXY_PORT, '127.0.0.1', () => {
  console.log(
    `Side-by-side proxy listening on http://localhost:${PROXY_PORT} (/* -> :${CRA_PORT}, /v2/* -> :${VITE_PORT})`,
  );
});
