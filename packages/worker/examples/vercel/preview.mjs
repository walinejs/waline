/* oxlint-disable import/no-nodejs-modules -- The preview HTTP listener runs on Node.js. */
import { createServer } from 'node:http';
import { buffer } from 'node:stream/consumers';

import { createLocalEdge } from './local-edge.mjs';

const port = Number(process.env.WALINE_PREVIEW_PORT ?? '3000');
const origin = `http://127.0.0.1:${port}`;
const edge = await createLocalEdge();
const runtime = edge.createRuntime(edge.mathjax ? 'mathjax' : 'katex');
const server = createServer(async (request, response) => {
  try {
    const { method, url, headers } = request;
    const body = method === 'GET' || method === 'HEAD' ? undefined : await buffer(request);
    const path = new URL(url, origin);
    const init = { method, headers, body };
    const result = await edge.fetch(runtime, path.href, init);
    if (
      result.status === 404 &&
      method === 'GET' &&
      headers.accept?.includes('text/html') &&
      !path.pathname.startsWith('/api/')
    ) {
      const target = new URL('/', origin);
      target.search = path.search;
      target.searchParams.set('path', path.pathname);
      response.writeHead(302, { location: target.pathname + target.search }).end();
      return;
    }
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(new Uint8Array(await result.arrayBuffer()));
  } catch {
    response.writeHead(500).end('The local Edge preview could not process this request.');
  }
});

server.once('close', edge.close);
server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`Waline Edge preview running at ${origin}/\n`);
});
