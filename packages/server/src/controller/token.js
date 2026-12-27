const BaseRest = require('./rest.js');

module.exports = class extends BaseRest {
  getAction() {
    const { userInfo } = this.ctx.state;

    if (userInfo?.type === 'administrator') {
      return this.success({ ...userInfo, storage: this.config('storage') });
    }

    return this.success(userInfo);
  }

  postAction() {
    return this.runCore(async (core, ctx) => ({
      ...(await core.auth.login(this.post(), ctx)),
      password: null,
    }));
  }

  deleteAction() {}
};
