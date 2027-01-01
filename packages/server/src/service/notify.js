const crypto = require('node:crypto');

const { resolveCommentUrl } = require('@waline/core');
const nodemailer = require('nodemailer');
const nunjucks = require('nunjucks');

const SCX_KEY_REGEX = /^scx-(?<uid>[1-9][0-9]{0,19})-(?<secret>.+)$/u;
const SCTP_KEY_REGEX = /^sctp(?<uid>[0-9]+)t/u;

const resolveServerChanUrl = (sendKey) => {
  const key = sendKey.trim();

  if (!key) {
    throw new Error('ServerChan SendKey is required');
  }

  if (key.startsWith('scx-')) {
    const match = SCX_KEY_REGEX.exec(key);

    if (!match?.groups) {
      throw new Error('Invalid ServerChan Max SendKey format');
    }

    return `https://${match.groups.uid}.max.ft07.com/${encodeURIComponent(key)}.send`;
  }

  if (key.startsWith('sctp')) {
    const match = SCTP_KEY_REGEX.exec(key);

    if (!match?.groups) {
      throw new Error('Invalid ServerChan3 SendKey format');
    }

    return `https://${match.groups.uid}.push.ft07.com/send/${encodeURIComponent(key)}.send`;
  }

  return `https://sctapi.ftqq.com/${encodeURIComponent(key)}.send`;
};

const notificationData = (self, parent, site) => {
  const SITE_NAME = site?.name || process.env.SITE_NAME;
  const SITE_URL = site?.url || process.env.SITE_URL;
  const thread = self.thread || { path: self.identifier ?? self.url };

  return {
    self,
    parent,
    thread,
    postName: thread.title || thread.path,
    site: {
      site_id: site?.site_id ?? 'default',
      name: SITE_NAME || 'Waline',
      url: SITE_URL,
      postUrl: self.commentUrl || resolveCommentUrl(thread, self.id, SITE_URL) || '',
    },
  };
};

module.exports = class NotifyService extends think.Service {
  constructor(controller, site) {
    super(controller);
    this.site = site;

    this.controller = controller;
    const { SMTP_USER, SMTP_PASS, SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_SERVICE } = process.env;

    if (SMTP_HOST || SMTP_SERVICE) {
      const config = {
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      };

      if (SMTP_SERVICE) {
        config.service = SMTP_SERVICE;
      } else {
        config.host = SMTP_HOST;
        config.port = Math.trunc(Number(SMTP_PORT));
        config.secure = SMTP_SECURE && SMTP_SECURE !== 'false';
      }
      this.transporter = nodemailer.createTransport(config);
    }
  }

  async sleep(second) {
    return new Promise((resolve) => {
      setTimeout(resolve, second * 1000);
    });
  }

  async mail({ to, title, content }, self, parent) {
    if (!this.transporter) {
      return;
    }

    const { SMTP_USER, SENDER_EMAIL, SENDER_NAME } = process.env;
    const data = notificationData(self, parent, this.site);

    title = this.controller.locale(title, data);
    content = this.controller.locale(content, data);

    return this.transporter.sendMail({
      from: SENDER_EMAIL && SENDER_NAME ? `"${SENDER_NAME}" <${SENDER_EMAIL}>` : SMTP_USER,
      to,
      subject: title,
      html: content,
    });
  }

  async wechat({ title, content }, self, parent) {
    const { SC_KEY } = process.env;
    const sendKey = SC_KEY?.trim();

    if (!sendKey) {
      return false;
    }

    const url = resolveServerChanUrl(sendKey);

    const data = notificationData(self, parent, this.site);

    const contentWechat =
      think.config('SCTemplate') ||
      `{{site.name|safe}} 有新评论啦
{% if thread.title %}【文章】：{{thread.title}}
{% endif %}【评论者昵称】：{{self.nick}}
【评论者邮箱】：{{self.mail}} 
【内容】：{{self.comment}}
{% if site.postUrl %}【地址】：{{site.postUrl | safe}}{% endif %}`;

    title = this.controller.locale(title, data);
    content = this.controller.locale(contentWechat, data);

    const form = new URLSearchParams();

    form.set('title', title);
    form.set('text', title);
    form.set('desp', content);

    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    }).then((resp) => resp.json());
  }

  async qywxAmWechat({ title, content }, self, parent) {
    const { QYWX_AM, QYWX_PROXY, QYWX_PROXY_PORT } = process.env;

    if (!QYWX_AM) {
      return false;
    }

    const QYWX_AM_AY = QYWX_AM.split(',');
    const comment = self.comment
      .replaceAll(/<a href="(?<url>.*?)">(?<text>.*?)<\/a>/gu, '\n[$2] $1\n')
      .replaceAll(/<[^>]+>/gu, '');

    const data = notificationData({ ...self, comment }, parent);

    const contentWechat =
      think.config('WXTemplate') ||
      `💬 {{site.name|safe}}的文章《{{postName}}》有新评论啦 
【评论者昵称】：{{self.nick}}
【评论者邮箱】：{{self.mail}} 
【内容】：{{self.comment}} 
{% if site.postUrl %}<a href='{{site.postUrl}}'>查看详情</a>{% endif %}`;

    title = this.controller.locale(title, data);
    const desp = this.controller.locale(contentWechat, data);

    content = desp.replaceAll('\n', '<br/>');

    const querystring = new URLSearchParams();

    querystring.set('corpid', `${QYWX_AM_AY[0]}`);
    querystring.set('corpsecret', `${QYWX_AM_AY[1]}`);

    let baseUrl = 'https://qyapi.weixin.qq.com';

    if (QYWX_PROXY) {
      baseUrl = `http://${QYWX_PROXY}${QYWX_PROXY_PORT ? `:${QYWX_PROXY_PORT}` : ''}`;
    }

    const { access_token } = await fetch(`${baseUrl}/cgi-bin/gettoken?${querystring.toString()}`, {
      headers: {
        'content-type': 'application/json',
      },
    }).then((resp) => resp.json());

    return fetch(`${baseUrl}/cgi-bin/message/send?access_token=${access_token}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        touser: `${QYWX_AM_AY[2]}`,
        agentid: `${QYWX_AM_AY[3]}`,
        msgtype: 'mpnews',
        mpnews: {
          articles: [
            {
              title,
              thumb_media_id: `${QYWX_AM_AY[4]}`,
              author: `Waline Comment`,
              content_source_url: `${data.site.postUrl}`,
              content: `${content}`,
              digest: `${desp}`,
            },
          ],
        },
      }),
    }).then((resp) => resp.json());
  }

  async qq(self, parent) {
    const { QMSG_KEY, QQ_ID, QMSG_HOST } = process.env;

    if (!QMSG_KEY) {
      return false;
    }

    const comment = self.comment
      .replaceAll(/<a href="(?:.*?)">(?:.*?)<\/a>/gu, '')
      .replaceAll(/<[^>]+>/gu, '');

    const data = notificationData({ ...self, comment }, parent);

    const contentQQ =
      think.config('QQTemplate') ||
      `💬 {{site.name|safe}} 有新评论啦
{% if thread.title %}《{{thread.title}}》
{% endif %}{{self.nick}} 评论道：
{{self.comment}}
{% if site.postUrl %}{{site.postUrl | safe}}{% endif %}`;

    const qmsgHost = QMSG_HOST ? QMSG_HOST.replace(/\/$/u, '') : 'https://qmsg.zendee.cn';

    const postBodyData = {
      qq: QQ_ID,
      msg: this.controller.locale(contentQQ, data),
    };
    const postBody = Object.keys(postBodyData)
      .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(postBodyData[key])}`)
      .join('&');

    return fetch(`${qmsgHost}/send/${QMSG_KEY}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: postBody,
    }).then((resp) =>
      resp.json().then((json) => {
        think.logger.debug(`qq notify response: ${JSON.stringify(json)}`);

        return json;
      }),
    );
  }

  async telegram(self, parent) {
    const { TG_BOT_TOKEN, TG_CHAT_ID } = process.env;

    if (!TG_BOT_TOKEN || !TG_CHAT_ID) {
      return false;
    }

    let commentLink = '';
    const href = self.comment.match(/<a href="(?:.*?)">(?:.*?)<\/a>/gu);

    if (href != null) {
      for (let i = 0; i < href.length; i++) {
        href[i] =
          `[Link: ${href[i].replaceAll(/<a href="(?<url>.*?)">(?<text>.*?)<\/a>/gu, '$2')}](${href[i].replaceAll(/<a href="(?<url>.*?)">(?<text>.*?)<\/a>/gu, '$1')})  `;
        commentLink += href[i];
      }
    }
    if (commentLink !== '') {
      commentLink = `\n${commentLink}\n`;
    }

    const comment = self.comment
      .replaceAll(/<a href="(?<url>.*?)">(?<text>.*?)<\/a>/gu, '[Link:$2]')
      .replaceAll(/<[^>]+>/gu, '');

    const contentTG =
      think.config('TGTemplate') ||
      `💬 *{% if site.url %}[{{site.name}}]({{site.url}}){% else %}{{site.name}}{% endif %} 有新评论啦*{% if thread.title %}
{{telegramTitle | safe}}{% endif %}

*{{self.nick}}* 回复说：

\`\`\`
{{self.comment-}}
\`\`\`
{{-self.commentLink}}
*邮箱：*\`{{self.mail}}\`
*审核：*{{self.status}}

{% if site.postUrl %}仅供评论预览，点击[查看完整內容]({{telegramUrl | safe}}){% endif %}`;

    const data = notificationData({ ...self, comment, commentLink }, parent);
    // MarkdownV2 escapes differ between ordinary text and a link destination.
    data.telegramTitle = data.thread.title?.replaceAll(
      /[_*[\]()~`>#+\-=|{}.!\\]/gu,
      String.raw`\$&`,
    );
    data.telegramUrl = data.site.postUrl.replaceAll(/[)\\]/gu, String.raw`\$&`);

    const resp = await fetch(`https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: TG_CHAT_ID,
        text: this.controller.locale(contentTG, data),
        parse_mode: 'MarkdownV2',
      }),
    }).then((resp) => resp.json());

    if (!resp.ok) {
      console.log(`Telegram Notification Failed:${JSON.stringify(resp)}`);
    }
  }

  async pushplus({ title, content }, self, parent) {
    const {
      PUSH_PLUS_KEY,
      PUSH_PLUS_TOPIC: topic,
      PUSH_PLUS_TEMPLATE: template,
      PUSH_PLUS_CHANNEL: channel,
      PUSH_PLUS_WEBHOOK: webhook,
      PUSH_PLUS_CALLBACKURL: callbackUrl,
    } = process.env;

    if (!PUSH_PLUS_KEY) {
      return false;
    }

    const data = notificationData(self, parent, this.site);

    title = this.controller.locale(title, data);
    content = this.controller.locale(content, data);

    const form = new URLSearchParams();

    if (topic) {
      form.set('topic', topic);
    }
    if (template) {
      form.set('template', template);
    }
    if (channel) {
      form.set('channel', channel);
    }
    if (webhook) {
      form.set('webhook', webhook);
    }
    if (callbackUrl) {
      form.set('callbackUrl', callbackUrl);
    }
    if (title) {
      form.set('title', title);
    }
    if (content) {
      form.set('content', content);
    }

    return fetch(`http://www.pushplus.plus/send/${PUSH_PLUS_KEY}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    }).then((resp) => resp.json());
  }

  async discord({ title, content }, self, parent) {
    const { DISCORD_WEBHOOK } = process.env;

    if (!DISCORD_WEBHOOK) {
      return false;
    }

    const data = notificationData(self, parent, this.site);

    title = this.controller.locale(title, data);
    content = this.controller.locale(
      think.config('DiscordTemplate') ||
        `💬 {{site.name|safe}} 有新评论啦
{% if thread.title %}【文章】：{{thread.title}}
{% endif %}【评论者昵称】：{{self.nick}}
【评论者邮箱】：{{self.mail}}
【内容】：{{self.comment}}
{% if site.postUrl %}【地址】：{{site.postUrl | safe}}{% endif %}`,
      data,
    );

    return fetch(DISCORD_WEBHOOK, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: `${title}\n${content}`,
        allowed_mentions: { parse: [] },
      }),
    }).then((resp) => resp.statusText);
    // Expected return value: No Content
    // Since Discord doesn't return any response body on success, we just return the status text.
  }

  async lark({ title, content }, self, parent) {
    const { LARK_WEBHOOK, LARK_SECRET } = process.env;

    if (!LARK_WEBHOOK) {
      return false;
    }

    const comment = self.comment.replaceAll(/(?:<[^>]+>)/giu, '');

    const data = notificationData({ ...self, comment }, parent);

    content = nunjucks.renderString(
      think.config('LarkTemplate') ||
        `【网站名称】：{{site.name|safe}}
{% if thread.title %}【文章】：{{thread.title}}
{% endif %}【评论者昵称】：{{self.nick}}
【评论者邮箱】：{{self.mail}}
【内容】：{{self.comment}}
{% if site.postUrl %}【地址】：{{site.postUrl | safe}}{% endif %}`,
      data,
    );

    const post = {
      en_us: {
        title: this.controller.locale(title, data),
        content: [
          [
            {
              tag: 'text',
              text: content,
            },
          ],
        ],
      },
    };

    let signData = {};
    const msg = {
      msg_type: 'post',
      content: {
        post,
      },
    };

    const sign = (timestamp, secret) => {
      const signStr = `${timestamp}\n${secret}`;

      return crypto.createHmac('sha256', signStr).update('').digest('base64');
    };

    if (LARK_SECRET) {
      const timestamp = Math.trunc(Number(Date.now() / 1000));

      signData = { timestamp, sign: sign(timestamp, LARK_SECRET) };
    }

    const resp = await fetch(LARK_WEBHOOK, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...signData,
        ...msg,
      }),
    }).then((resp) => resp.json());

    if (resp.status !== 200) {
      console.log(`Lark Notification Failed:${JSON.stringify(resp)}`);
    }

    console.log(`FeiShu Notification Success:${JSON.stringify(resp)}`);
  }

  async run(comment, parent, disableAuthorNotify = false) {
    const { AUTHOR_EMAIL } = process.env;
    const {
      mailSubject,
      mailTemplate,
      mailSubjectAdmin,
      mailTemplateAdmin,
      disableAuthorNotify: disableAuthorNotifyEnv,
    } = think.config();
    const mailList = [];
    const isAdminComment = comment.type === 'administrator';
    const isReplyAdmin = parent?.type === 'administrator';
    const authorId = String(comment.user_id ?? '');
    const parentId = String(parent?.user_id ?? '');
    const isCommentSelf =
      parent &&
      (parentId && authorId
        ? parentId === authorId
        : (parent.mail || '').toLowerCase() === (comment.mail || '').toLowerCase());

    const title = mailSubjectAdmin || 'MAIL_SUBJECT_ADMIN';
    const content = mailTemplateAdmin || 'MAIL_TEMPLATE_ADMIN';

    if (!disableAuthorNotifyEnv && !isAdminComment && !disableAuthorNotify) {
      const wechat = await this.wechat({ title, content }, comment, parent);
      const qywxAmWechat = await this.qywxAmWechat({ title, content }, comment, parent);
      const qq = await this.qq(comment, parent);
      const telegram = await this.telegram(comment, parent);
      const pushplus = await this.pushplus({ title, content }, comment, parent);
      const discord = await this.discord({ title, content }, comment, parent);
      const lark = await this.lark({ title, content }, comment, parent);

      if (
        [wechat, qq, telegram, qywxAmWechat, pushplus, discord, lark].every((item) =>
          think.isEmpty(item),
        )
      ) {
        mailList.push({ to: AUTHOR_EMAIL, title, content });
      }
    }

    const disallowList = this.controller.ctx.state.oauthServices.map(({ name }) => `mail.${name}`);
    const fakeMail = new RegExp(`@(${disallowList.join('|')})$`, 'iu');

    if (
      parent &&
      !fakeMail.test(parent.mail) &&
      !isCommentSelf &&
      !isReplyAdmin &&
      comment.status !== 'waiting'
    ) {
      mailList.push({
        to: parent.mail,
        title: mailSubject || 'MAIL_SUBJECT',
        content: mailTemplate || 'MAIL_TEMPLATE',
      });
    }

    for (const mail of mailList) {
      try {
        const response = await this.mail(mail, comment, parent);

        console.log('Notification mail send success: %s', response);
      } catch (err) {
        console.log('Mail send fail:', err);
      }
    }
  }
};
