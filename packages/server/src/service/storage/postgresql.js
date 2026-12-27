const MySQL = require('./mysql.js');
const { migrateSites } = require('./sql-sites.js');
const { toSqlOrder } = require('./order.js');

module.exports = class extends MySQL {
  migrate() {
    return migrateSites(this, 'postgresql');
  }

  quoteIdentifier(value) {
    return `"${value.replaceAll('"', '""')}"`;
  }

  getSqlOrder(order, instance) {
    return toSqlOrder(this.getQueryOrder(order, instance), { nulls: true });
  }

  async count(...args) {
    let result = await super.count(...args);

    try {
      if (Array.isArray(result)) {
        result.forEach((r) => {
          r.count = Math.trunc(Number(r.count));
        });
      } else {
        result = Math.trunc(Number(result));
      }
    } catch (err) {
      console.log(err);
    }

    return result;
  }
};
