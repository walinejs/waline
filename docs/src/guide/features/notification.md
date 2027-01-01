---
title: 评论通知
icon: notice
order: 10
---

当网站有用户发布评论或者用户回复评论时，Waline 支持对博主和回复评论作者进行通知。

- 博主通知支持多种方式，包括 QQ、微信、邮件等。
- 当访客的评论收到回复时，我们会对访客进行邮件通知。

<!-- more -->

## 邮件通知

邮件通知需要配置以下环境变量:

- `SMTP_SERVICE`: SMTP 邮件发送服务提供商。

  ::: tip

  你可以在 [这里](https://github.com/nodemailer/nodemailer/blob/master/src/well-known/services.json) 查看所有支持的运营商。

  如果你的运营商不受支持，你必须填写 `SMTP_HOST` 和 `SMTP_PORT`。

  - `SMTP_HOST`: SMTP 服务器地址，一般可以在邮箱的设置中找到。
  - `SMTP_PORT`: SMTP 服务器端口，一般可以在邮箱的设置中找到。

  :::

- `SMTP_USER`: SMTP 邮件发送服务的用户名，一般为登录邮箱。
- `SMTP_PASS`: SMTP 邮件发送服务的密码，一般为邮箱登录密码，部分邮箱(例如 163)是单独的 SMTP 密码。
- `SMTP_SECURE`: 是否使用 SSL 连接 SMTP。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。
- `AUTHOR_EMAIL`: 博主邮箱，用来接收新评论通知。如果是博主发布的评论则不进行提醒通知。

以下是选填的环境变量:

- `SENDER_NAME`: 自定义发送邮件的发件人
- `SENDER_EMAIL`: 自定义发送邮件的发件地址
- `MAIL_SUBJECT`: 自定义评论回复邮件标题
- `MAIL_TEMPLATE`: 自定义评论回复邮件内容
- `MAIL_SUBJECT_ADMIN`: 自定义新评论通知邮件标题
- `MAIL_TEMPLATE_ADMIN`: 自定义新评论通知邮件内容

## 微信通知

微信通知使用了 [Server 酱](http://sc.ftqq.com/3.version) 提供的服务，需要在环境变量中配置在 Server 酱中申请的 `SC_KEY`。

- `SC_KEY`: Server 酱提供的 Token，必填。
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。
- `SC_TEMPLATE`: Server酱 使用的通知模板，变量与具体格式可参见下文的通知模板。未配置则使用默认模板。

## 企业微信应用通知

由于 [Server 酱](http://sc.ftqq.com/3.version) 提供的推送服务对发送消息数量有限制，如果消息数量较多时，建议使用企业微信应用通知。

要使用企业微信应用通知，需要配置环境变量 `QYWX_AM` 。

第一个值是企业 id，第二个值是应用 secret，第三个值@all(或者成员 id)，第四个值是 AgentID，第五个值是图片 id，中间以逗号隔开。最终格式例：

```
ww479cadfqfe8c151f,MPKN9gX97w4e4b4h4u7u4i4i4i4iO6mN_dDedBFzqC5c,@all,1000002,2S8H-JWEdsadFDSFSDDijbrtkldfhjslafhs5zEU1GyUkU
```

[参考文档 1](https://note.youdao.com/ynoteshare/index.html?id=351e08a72378206f9dd64d2281e9b83b&type=note&_time=1642141216026) | [参考文档 2](https://note.youdao.com/ynoteshare1/index.html?id=1a0c8aff284ad28cbd011b29b3ad0191&type=note)

- `QYWX_AM`: 用于发送企业应用消息的变量，必填。
- `QYWX_PROXY`: 指定企业微信接口的反向代理服务器地址（可信IP），未配置则不使用代理。
- `QYWX_PROXY_PORT`: 指定企业微信接口的反向代理服务器端口（默认 80）
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。
- `WX_TEMPLATE`: QYWX_AM 使用的通知模板，变量与具体格式可参见下文 QQ 的通知模板。未配置则使用默认模板。

## QQ 通知

QQ 通知使用了 [Qmsg 酱](https://qmsg.zendee.cn) 提供的服务，需要在环境变量中配置在 Qmsg 酱中申请的 `QMSG_KEY`。

- `QMSG_KEY`: Qmsg 酱提供的 KEY，必填。
- `QMSG_HOST`: Qmsg 酱提供的私有化 HOST，选填。默认为 `https://qmsg.zendee.cn`。
- `QQ_ID`: 接收消息的 QQ 号 (不支持 QQ 群)，可以添加多个，以半角逗号分割，如: `1244453393,2952937634` (必须均在您的 Qmsg 酱 QQ 号列表中)。
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。
- `QQ_TEMPLATE`: QQ 使用的通知模板，变量与具体格式可参见下文的通知模板。未配置则使用默认模板。

## Telegram 通知

Telegram 通知通过 Telegram bot 机器人实现，需要配置以下几个环境变量:

- `TG_BOT_TOKEN`: Telegram 机器人用于访问 HTTP API 的 token，通过 [@BotFather](https://t.me/BotFather) 创建机器人获取，必填。
- `TG_CHAT_ID`: 接收消息对象的 `chat_id`，可以是单一用户、频道、群组，通过 [@userinfobot](https://t.me/userinfobot) 获取，必填。
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。
- `TG_TEMPLATE`: Telegram 使用的通知模板，变量与具体格式可参见下文的通知模板。未配置则使用默认模板。

## PushPlus 通知

[pushplus](http://www.pushplus.plus/) 集成了微信、企业微信、钉钉、短信、邮件等渠道的信息推送平台。需要配置以下几个环境变量，具体的参数格式见 [pushplus 文档](http://www.pushplus.plus/doc/guide/api.html#%E4%B8%80%E3%80%81%E5%8F%91%E9%80%81%E6%B6%88%E6%81%AF%E6%8E%A5%E5%8F%A3)：

- `PUSH_PLUS_KEY`： 用户令牌，即 `token`，必填。
- `PUSH_PLUS_TOPIC`：群组编码，不填仅发送给自己；channel 为 webhook 时无效
- `PUSH_PLUS_TEMPLATE`：发送模板
- `PUSH_PLUS_CHANNEL`：发送渠道
- `PUSH_PLUS_WEBHOOK`：webhook 编码，仅在 channel 使用 webhook 渠道和 CP 渠道时需要填写
- `PUSH_PLUS_CALLBACKURL`：发送结果回调地址
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。

## Discord 通知

Discord 通知通过 Discord Webhook 实现，需要配置以下几个环境变量：

- `DISCORD_WEBHOOK`：Discord Webhook 地址，[如何创建 Discord Webhook](https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks)？
- `DISCORD_TEMPLATE`：发送模板
- `AUTHOR_EMAIL`: 博主邮箱，用来区分发布的评论是否是博主本身发布的。如果是博主发布的则不进行提醒通知。
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。

## 飞书通知

飞书群聊机器人支持通过 Webhook 发送消息，需配置以下几个环境变量。

- `LARK_WEBHOOK`: 飞书群聊机器人 [使用指南](https://open.feishu.cn/document/ukTMukTMukTM/ucTM5YjL3ETO24yNxkjN?lang=zh-CN)
- `LARK_SECRET`: 请参考上面的飞书文档，该密钥用于请求签名以避免接口被滥用（可选）
- `LARK_TEMPLATE`: 消息模板
- `SITE_NAME`: 网站名称，用于在消息中显示。
- `SITE_URL`: 网站地址，用于在消息中显示。

## 讨论链接

在客户端设置 [`page.url` 和 `page.title`](../../reference/client/props.md#page) 后，提交评论时可以补齐缺失的页面信息。服务端只接受符合 `SECURE_DOMAINS` 的 HTTP(S) 地址。未配置该项时，公开提交的地址必须与 `SITE_URL` 同源。两项都未配置时，服务端会忽略公开提交的地址，仍然保存评论。

已有讨论可以由管理员通过 `PUT /api/thread` 补录或迁址，只传要修改的字段。下面的命令使用管理员的 Bearer 令牌。配置了 `SECURE_DOMAINS` 时，新域名也要加入允许列表，请从允许的来源发起请求。

```sh
curl -X PUT 'https://comments.example.com/api/thread' \
  -H "Authorization: Bearer $WALINE_TOKEN" \
  -H 'Origin: https://example.com' \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"post:123","url":"https://example.com/posts/hello","title":"Hello World"}'
```

用 `GET /api/thread?identifier=post%3A123` 查询已保存的信息。普通页面的评论链接使用 `#评论ID`，哈希路由页面使用 `?waline-comment=评论ID` 保留路由。已登记的地址不依赖 `SITE_URL`。历史讨论只有在标识为站内路径且配置了 `SITE_URL` 时才生成后备链接。

## 通知模板

Waline 支持为每个平台分别配置您自定义的通知模板，从而实现更强大的自定义能力与多语言兼容性。

### 支持的变量

模板可以读取 `self`、`parent`、`thread` 和 `site`。其中 `thread.path` 是讨论标识，`thread.url` 和 `thread.title` 分别是登记的页面地址和标题。自定义模板请考虑页面信息或 `site.postUrl` 为空的情况。

- `self`: 该条评论本身

  | 变量            | 备注         |
  | --------------- | ------------ |
  | nick            | 评论者名     |
  | mail            | 评论者邮箱   |
  | link            | 评论者网址   |
  | url             | 讨论标识     |
  | comment         | 评论内容     |
  | browser         | 浏览器       |
  | os              | 操作系统     |
  | addr            | 归属地       |
  | avatar          | 头像地址     |
  | _commentLink_\* | 评论中的链接 |

  \*: commentLink 仅在 Telegram 通知中提供，会自动封装成 Markdown 的格式

- `parent`: 该条评论的回复对象(父评论)

  | 变量    | 备注       |
  | ------- | ---------- |
  | nick    | 评论者名   |
  | mail    | 评论者邮箱 |
  | link    | 评论者网址 |
  | browser | 浏览器     |
  | os      | 操作系统   |
  | addr    | 归属地     |
  | avatar  | 头像地址   |
  | comment | 评论内容   |

- site: 网站配置

  | 变量    | 备注         |
  | ------- | ------------ |
  | name    | 站点名       |
  | url     | 站点网址     |
  | postUrl | 评论完整地址 |

### 默认模板

此处附上默认的模板，方便您参考:

- QQ_TEMPLATE:

  ```plain
  💬 {{site.name|safe}} 有新评论啦
  {{self.nick}} 评论道:
  {{self.comment}}
  邮箱: {{self.mail}}
  状态: {{self.status}}
  仅供评论预览，查看完整內容:
  {{site.postUrl}}
  ```

- TG_TEMPLATE:

  ````md
  💬 _[{{site.name}}]({{site.url}}) 有新评论啦_

  _{{self.nick}}_ 回复说:

  ```
  {{self.comment-}}
  ```

  {{-self.commentLink}}
  _邮箱_: `{{self.mail}}`
  _审核_: {{self.status}}

  仅供评论预览，点击 [查看完整內容]({{site.postUrl}})
  ````

- SC_TEMPLATE:

  ```plain
  {{site.name|safe}} 有新评论啦
  【评论者昵称】：{{self.nick}}
  【评论者邮箱】：{{self.mail}}
  【内容】：{{self.comment}}
  【地址】：{{site.postUrl}}
  ```

### 附加说明

1. 配置 `DISABLE_AUTHOR_NOTIFY` 环境变量可以关闭博主的新评论通知功能；
1. Vercel 的环境变量大小限制为 `4KB` ，所以如果您的模板很长，请使用代码配置，参见 [issue#106](https://github.com/walinejs/waline/issues/106) ；
1. 变量具体信息在开发过程中可能会发生变化，此处的变量说明仅供参考，具体的内容请以具体的代码示例为准。
