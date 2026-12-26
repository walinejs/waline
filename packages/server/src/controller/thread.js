const BaseRest = require('./rest.js');

module.exports = class ThreadController extends BaseRest {
  getAction() {
    const input = this.get();
    return this.runCore((core, ctx) =>
      input.type === undefined ? core.thread.get(input, ctx) : core.thread.getCounters(input, ctx),
    );
  }

  postAction() {
    const { path, action } = this.post();
    const type = this.get('type');
    return this.runCore((core, ctx) => core.thread.changeCounter({ path, type, action }, ctx));
  }

  putAction() {
    return this.runCore((core, ctx) => core.thread.update(this.post(), ctx));
  }
};
