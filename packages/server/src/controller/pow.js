const BaseRest = require('./rest.js');

module.exports = class PowController extends BaseRest {
  getAction() {
    this.ctx.set('Cache-Control', 'no-store');
    return this.runCore((core) => core.comment.issuePow());
  }
};
