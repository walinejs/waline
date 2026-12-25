---
title: 소개
icon: intro
order: 1
---

::: info Waline

[Valine](https://valine.js.org)에서 파생된 백엔드를 갖춘 간단한 댓글 시스템입니다.

:::

<!-- more -->

## 특징

- 빠름
- **진정으로** 안전함
- Markdown 전체 구문 지원
- 간단하고 경량
- 무료로 배포 가능!
- 다양한 배포 및 스토리지 서비스 지원

|                                                 | Waline                                                              |                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| **클라이언트**                                  | **서버**                                                            | **데이터베이스**                                       |
| [@waline/client](https://waline.js.org)         | [Vercel](https://vercel.com)                                        | [MongoDB](https://mongodb.com)                         |
| [MiniValine](https://minivaline.js.org/)        | [CloudBase](https://cloudbase.net/)                                 | MySQL                                                  |
| [sodesu](https://github.com/BeiyanYunyi/sodesu) | [Railway](https://railway.app)                                      | SQLite                                                 |
|                                                 | [Render](https://render.com)                                        | PostgreSQL                                             |
|                                                 | [Netlify](https://netlify.com)                                      | [TiDB](https://tidbcloud.com/)                         |
|                                                 | [Alibaba Cloud ComputeNest](https://computenest.console.aliyun.com) | [CloudBase](https://cloudbase.net)                     |
|                                                 | Docker                                                              | [GitHub](https://github.com)                           |
|                                                 | 자체 호스팅                                                         |                                                        |
|                                                 | [Cloudflare Workers](../guide/deploy/worker.md)                     | [Cloudflare D1](https://developers.cloudflare.com/d1/) |

공식 `@waline/worker` 패키지는 Cloudflare Workers를 지원하며 Cloudflare D1 저장소 어댑터를 내장하고 있습니다. 다른 Web 런타임은 영구 저장소를 위해 사용자 지정 `models` 어댑터를 사용할 수 있습니다.

[Zeabur에서 이전하기](../guide/deploy/zeabur.md)

## 할 일

- [x] 이메일 알림
- [x] WeChat 알림
- [x] Telegram 알림
- [x] Akismet
- [x] 다국어 지원
- [x] 사용자 정의 언어
- [x] 페이지 조회수
- [x] 게시글 반응
- [x] 로그인 지원
- [x] 사용자 라벨
- [x] 댓글 관리
- [x] 댓글 삭제 지원
- [x] 더 많은 데이터베이스 지원
- [x] IP별 댓글 게시 빈도 제한
- [x] 댓글 키워드 제한
- [x] IP 차단 목록
- [x] 중복 콘텐츠 검사
- [x] CloudBase 배포 지원
- [x] 소셜 계정 로그인
- [x] 댓글 고정
- [x] 댓글 좋아요
- [ ] AWS, GCP, Azure 배포 지원

Waline에 기여해 주시는 것을 **진심으로** 환영합니다!
