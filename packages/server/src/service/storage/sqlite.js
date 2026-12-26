const MySQL = require('./mysql.js');
const { migrateSites } = require('./sql-sites.js');

module.exports = class extends MySQL {
  migrate() {
    return migrateSites(this, 'sqlite');
  }
};
