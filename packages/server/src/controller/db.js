const BaseRest = require('./rest.js');

module.exports = class DBController extends BaseRest {
  getAction() {
    return this.runCore((core, ctx) => core.database.export({}, ctx));
  }

  postAction() {
    const { table } = this.get();
    const data = this.post();

    return this.runCore((core, ctx) => core.database.import({ table, data }, ctx));
  }

  putAction() {
    const { table, id } = this.get();

    return this.runCore((core, ctx) => core.database.update({ table, id, data: this.post() }, ctx));
  }

  deleteAction() {
    return this.runCore((core, ctx) => core.database.clear({ table: this.get('table') }, ctx));
  }
};
