const model = require('think-model');
const mongo = require('think-mongo');

const { isNetlify, netlifyFunctionPrefix } = require('./netlify');

module.exports = [
  model(think.app),
  mongo(think.app),
  {
    context: {
      get serverURL() {
        const { SERVER_URL } = process.env;

        if (SERVER_URL) {
          return SERVER_URL.replace(/\/+$/u, '');
        }

        const { protocol, host } = this;

        if (isNetlify) {
          return `${protocol}://${host}${netlifyFunctionPrefix}`;
        }

        return `${protocol}://${host}`;
      },
      get dashboardPath() {
        return new URL(`${this.serverURL}/ui`).pathname.replace(/^\/+/u, '/');
      },
      async webhook(type, data) {
        const { WEBHOOK } = process.env;

        if (!WEBHOOK) {
          return;
        }

        return fetch(WEBHOOK, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ type, data }),
        }).then((resp) => resp.json());
      },
    },
  },
];
