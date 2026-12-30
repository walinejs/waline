/* oxlint-disable import/no-nodejs-modules -- Vercel Node.js function */
const { randomUUID } = require('node:crypto');
const { copyFileSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

// Preview builds may run incompatible migrations. Give each function instance
// its own writable copy of the release schema and an independent signing key.
const directory = mkdtempSync(path.join(tmpdir(), 'waline-preview-'));
copyFileSync(path.join(__dirname, 'waline.sqlite'), path.join(directory, 'waline.sqlite'));

delete process.env.MONGO_DB;
delete process.env.MONGO_URI;
delete process.env.PG_DB;
delete process.env.POSTGRES_DATABASE;
process.env.SQLITE_PATH = directory;
process.env.SQLITE_DB = 'waline';
process.env.SQLITE_PREFIX = 'wl_';
process.env.JWT_TOKEN = randomUUID();

const createApplication = require('@waline/server');

module.exports = createApplication();
