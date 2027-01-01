const MySQL = require('./mysql.js');

module.exports = class extends MySQL {
  isSqlId(id) {
    // SQLite INTEGER PRIMARY KEY also permits zero and negative row IDs.
    const value = Number(id);
    return Number.isSafeInteger(value) && String(value) === String(id);
  }
};
