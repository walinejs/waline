const { MongoClient } = require('mongodb');

const defaults = {
  maxPoolSize: 5,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
  waitQueueTimeoutMS: 5000,
};

// Unified topology handles reconnects, and the current driver always enables TCP keepalive.
const obsoleteOptions = new Set([
  'usenewurlparser',
  'useunifiedtopology',
  'autoreconnect',
  'reconnecttries',
  'reconnectinterval',
  'keepalive',
  'keepaliveinitialdelay',
]);

const encodeLegacyCredential = (value) => {
  // The previous driver decoded URI userinfo supplied through the legacy variables.
  try {
    return encodeURIComponent(decodeURIComponent(value));
  } catch {
    return encodeURIComponent(value);
  }
};

const buildMongoUri = (config) => {
  if (config.uri) {
    if (!config.database) {
      const database = /^mongodb(?:\+srv)?:\/\/[^/?#]+\/(?<name>[^/?#]+)(?:[?#]|$)/u.exec(
        config.uri,
      )?.groups.name;
      // The driver can strip raw whitespace and normalize dot segments to an empty path.
      if (!database || /[ \p{Cc}]/u.test(database) || /^(?:\.|%2e){1,2}$/iu.test(database)) {
        throw new Error('MONGO_URI must include a database name when MONGO_DB is unset.');
      }
    }
    return config.uri;
  }

  const hosts = Array.isArray(config.host) ? config.host : [config.host || '127.0.0.1'];
  const ports = Array.isArray(config.port) ? config.port : [config.port || 27017];
  if (!hosts.length) throw new Error('MONGO_HOST must contain at least one host');
  const seeds = hosts.map((host, i) => {
    const port = Number(ports[i] || ports[0] || 27017);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Invalid MongoDB port');
    }
    // Support bracketed and unbracketed IPv6 addresses.
    const name = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    return `${name}:${port}`;
  });
  const auth = config.user
    ? `${encodeLegacyCredential(config.user)}:${encodeLegacyCredential(config.password ?? '')}@`
    : '';
  const params = new URLSearchParams();
  const options = Object.entries(config.options || {});
  const optionNames = new Set(options.map(([key]) => key.toLowerCase()));
  for (const [key, value] of options) {
    const normalized = key.toLowerCase();
    if (value == null || obsoleteOptions.has(normalized)) continue;
    if (normalized === 'poolsize' && optionNames.has('maxpoolsize')) continue;
    if (normalized === 'sslvalidate') {
      const validate = String(value).toLowerCase();
      if (validate !== 'true' && validate !== 'false') {
        throw new Error('MONGO_OPT_SSL_VALIDATE must be true or false.');
      }
      if (
        validate === 'false' &&
        !optionNames.has('tlsallowinvalidcertificates') &&
        !optionNames.has('tlsinsecure')
      ) {
        params.set('tlsAllowInvalidCertificates', 'true');
      }
      continue;
    }
    const name = normalized === 'poolsize' ? 'maxPoolSize' : key;
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry != null) params.append(name, String(entry));
    }
  }
  const query = params.toString();
  return `mongodb://${auth}${seeds.join(',')}/${encodeURIComponent(config.database || '')}${query ? `?${query}` : ''}`;
};

const getClientOptions = (uri) => {
  // Only parse the query component; never pass a multi-host URI to URL.parse().
  const index = uri.indexOf('?');
  const params = new URLSearchParams(index === -1 ? '' : uri.slice(index + 1));
  const explicit = new Set([...params.keys()].map((key) => key.toLowerCase()));
  return Object.fromEntries(
    Object.entries(defaults).filter(([key]) => !explicit.has(key.toLowerCase())),
  );
};

const createMongoConnection = (config, Client = MongoClient) => {
  let client, pending;

  return {
    getDatabase() {
      if (!pending) {
        // The async callback also turns synchronous constructor failures into rejections.
        pending = Promise.resolve()
          .then(async () => {
            const uri = buildMongoUri(config);
            client = new Client(uri, getClientOptions(uri));
            await client.connect();
            return client.db(config.database || undefined);
          })
          .catch(async (err) => {
            if (client) await client.close().catch(() => {});
            client = undefined;
            pending = undefined;
            throw err;
          });
      }
      return pending;
    },
    async close() {
      if (pending) await pending.catch(() => {});
      if (client) await client.close();
      client = undefined;
      pending = undefined;
    },
  };
};

// ThinkJS shares its adapter config across requests. One client per config object.
const connections = new WeakMap();
const getMongoDatabase = (config) => {
  if (!connections.has(config)) connections.set(config, createMongoConnection(config));
  return connections.get(config).getDatabase();
};

module.exports = { buildMongoUri, getClientOptions, createMongoConnection, getMongoDatabase };
