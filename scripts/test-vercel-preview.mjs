import server from '../packages/server/package.json' with { type: 'json' };

const baseURL = process.env.VERCEL_PREVIEW_URL;

const path = `/vercel-preview-e2e-${process.env.GITHUB_SHA}`;
const headers = {};

if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
  headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
}

const response = await fetch(`${baseURL}/api/comment?path=${encodeURIComponent(path)}`, {
  headers,
});

if (response.status !== 200) {
  throw new Error(`Preview returned HTTP ${response.status}`);
}

const version = response.headers.get('x-waline-version');

if (version !== server.version) {
  throw new Error(`Expected ${server.name}@${server.version} in preview, received ${version}`);
}

const { errno, errmsg } = await response.json();

if (errno !== 0) {
  throw new Error(`Preview comment request failed (${errno}): ${errmsg}`);
}
