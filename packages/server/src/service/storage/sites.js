const duplicateCounter = () =>
  new Error('Duplicate Counter URLs within a site. Resolve duplicates before upgrading Waline.');

const checkCounters = (rows) => {
  const keys = new Set();

  for (const row of rows) {
    const key = JSON.stringify([row.site_id || 'default', row.url]);

    if (keys.has(key)) throw duplicateCounter();
    keys.add(key);
  }
};

// These hosted SDKs can migrate documents, but their indexes are managed
// through the provider console. Single-site deployments need no extra setting.
const requireSiteIndexes = () => {
  if (process.env.WALINE_SITE_INDEXES_READY !== 'true') {
    throw new Error(
      'Create the Site and Counter unique indexes before setting WALINE_SITE_INDEXES_READY=true',
    );
  }
};

module.exports = { checkCounters, duplicateCounter, requireSiteIndexes };
