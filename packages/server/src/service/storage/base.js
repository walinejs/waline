/* eslint-disable typescript/no-unused-vars */

module.exports = class extends think.Service {
  constructor(tableName) {
    super();
    this.tableName = tableName;
  }

  // Callbacks may return a complete record. Its primary key is immutable.
  updateFields(data, current) {
    const { id, _id, objectId, ...patch } =
      typeof data === 'function' ? data({ ...current }) : data;
    return patch;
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
