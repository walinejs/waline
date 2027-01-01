const MySQL = require('./mysql.js');

module.exports = class extends MySQL {
  insert(instance, row) {
    // Numeric reply references must be positive. Admin remaps pid and rid
    // using the generated key when restoring comments.
    if (this.tableName === 'comment' && Number(row.id) <= 0) delete row.id;
    return super.insert(instance, row);
  }

  isSqlId(id) {
    // SQLite INTEGER PRIMARY KEY also permits zero and negative row IDs.
    const value = Number(id);
    return Number.isSafeInteger(value) && String(value) === String(id);
  }
};
