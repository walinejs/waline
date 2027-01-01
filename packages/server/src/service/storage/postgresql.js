const MySQL = require('./mysql.js');
const { toSqlOrder } = require('./order.js');

module.exports = class extends MySQL {
  static maxId = 2_147_483_647;

  insert(instance, row) {
    if (!row.id || row.id === '0') {
      delete row.id;
      return instance.add(row);
    }

    // PostgreSQL does not advance sequences on an explicit ID. Follow the
    // column default to handle both serial and older unowned NEXTVAL sequences.
    return instance.transaction(async () => {
      await instance.execute('LOCK TABLE __TABLE__ IN SHARE ROW EXCLUSIVE MODE');
      const id = await instance.add(row);
      await instance.query(`
        SELECT setval(seq.oid, newest.id)
        FROM (SELECT tableoid, id FROM __TABLE__ ORDER BY id DESC LIMIT 1) newest
        JOIN pg_attribute a ON a.attrelid = newest.tableoid AND a.attname = 'id'
        JOIN pg_attrdef def ON def.adrelid = a.attrelid AND def.adnum = a.attnum
        JOIN pg_depend d ON d.classid = 'pg_attrdef'::regclass AND d.objid = def.oid
        JOIN pg_class seq ON d.refclassid = 'pg_class'::regclass AND d.refobjid = seq.oid
        WHERE seq.relkind = 'S' AND newest.id > COALESCE(pg_sequence_last_value(seq.oid), 0)
      `);
      return id;
    });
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
