const BaseRest = require('./rest.js');

module.exports = class extends BaseRest {
  getAction() {
    return this.runCore((core, ctx) => core.thread.getCounters(this.get(), ctx), { json: true });
  }

  postAction() {
    return this.runCore((core, ctx) => core.thread.changeCounter(this.post(), ctx), { json: true });
  }
};
