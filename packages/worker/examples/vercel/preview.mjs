/* oxlint-disable import/no-nodejs-modules -- The preview HTTP listener runs on Node.js. */
import { createServer } from 'node:http';
import { buffer } from 'node:stream/consumers';

import { createLocalEdge } from './local-edge.mjs';

const edge = await createLocalEdge();
const runtime = edge.createRuntime(edge.mathjax ? 'mathjax' : 'katex');
const server = createServer(async (request, response) => {
  try {
    const { method, url, headers } = request;
    const body = method === 'GET' || method === 'HEAD' ? undefined : await buffer(request);
    const result = await edge.fetch(runtime, url, { method, headers, body });
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(new Uint8Array(await result.arrayBuffer()));
  } catch {
    response.writeHead(500).end('The local Edge preview could not process this request.');
  }
});

server.once('close', edge.close);
server.listen(3000, '127.0.0.1', () => {
  process.stdout.write('Waline Edge preview running at http://127.0.0.1:3000/\n');
});
