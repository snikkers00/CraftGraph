import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppServer } from '../server.js';

function request(port, method, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: reqPath }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('server.js', () => {
  let tmpDir = '';
  let server;
  let port = 0;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftgraph-srv-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><h1>CraftGraph</h1>', 'utf8');
    server = createAppServer(tmpDir);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') port = addr.port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects null-byte request paths with 400 without crashing the server', async () => {
    const bad = await request(port, 'GET', '/%00');
    expect(bad.status).toBe(400);

    const alive = await request(port, 'GET', '/');
    expect(alive.status).toBe(200);
    expect(alive.body).toContain('CraftGraph');
  });

  it('omits response bodies on HEAD requests for directories and SPA fallback routes', async () => {
    const headRoot = await request(port, 'HEAD', '/');
    expect(headRoot.status).toBe(200);
    expect(headRoot.body).toBe('');

    const headSpa = await request(port, 'HEAD', '/some-spa-route');
    expect(headSpa.status).toBe(200);
    expect(headSpa.body).toBe('');
  });
});
