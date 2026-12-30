const BaseRest = require('./rest.js');

module.exports = class extends BaseRest {
  getAction() {
    return this.runCore((core, ctx) => core.site.list({}, ctx));
  }

  postAction() {
    return this.runCore((core, ctx) => core.site.create(this.post(), ctx));
  }

  deleteAction() {
    return this.runCore((core, ctx) => core.site.delete({}, ctx));
  }

  putAction() {
    return this.runCore((core, ctx) => core.site.update(this.post(), ctx));
  }
};
