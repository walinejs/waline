const BaseRest = require('./rest.js');

module.exports = class extends BaseRest {
  getAction() {
    return this.runCore(
      (core, ctx) => core.verification.verifyEmail(this.get(), ctx),
      () => this.redirect(`${this.ctx.dashboardPath}/login`),
    );
  }
};
