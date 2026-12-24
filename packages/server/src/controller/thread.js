const BaseRest = require('./rest.js');

module.exports = class ThreadController extends BaseRest {
  getAction() {
    return this.runCore((core, ctx) => core.thread.get(this.get(), ctx));
  }

  putAction() {
    return this.runCore((core, ctx) => core.thread.update(this.post(), ctx));
  }
};
