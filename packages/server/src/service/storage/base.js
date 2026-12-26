/* eslint-disable typescript/no-unused-vars */

// ThinkJS creates a new model for each request. Share the upgrade across
// requests in this deployment, but allow retries after transient failures.
const upgrades = new WeakMap();

module.exports = class extends think.Service {
  constructor(tableName) {
    super();
    this.tableName = tableName;
  }

  prepare() {
    if (!upgrades.has(this.constructor)) {
      const pending = this.migrate().catch((err) => {
        upgrades.delete(this.constructor);
        throw err;
      });

      upgrades.set(this.constructor, pending);
    }

    return upgrades.get(this.constructor);
  }

  async select(where, { desc, field, limit, offset, order } = {}) {
    //to be implemented
  }

  async count(where = {}, options = {}) {
    //to be implemented
  }

  async add(data, { access: { read = true, write = true } = { read: true, write: true } } = {}) {
    //to be implemented
  }

  async update(data, where) {
    //to be implemented
  }

  async delete(where) {
    //to be implemented
  }
};
