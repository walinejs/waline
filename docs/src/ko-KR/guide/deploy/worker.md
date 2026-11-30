---
title: Cloudflare Workers 배포
icon: deploy
---

아래 버튼으로 Waline을 Cloudflare에 배포할 수 있습니다. 로컬에서 명령을 실행할 필요는 없습니다.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Cloudflare에 로그인하고 GitHub를 연결한 뒤 화면의 안내에 따라 저장소와 Worker를 만드세요. Cloudflare가 D1 데이터베이스를 만들고 Worker에 연결합니다.
2. 배포 화면에서 `JWT_TOKEN`을 32자 이상의 무작위 비밀 값으로 설정하세요. 기본 배포 명령은 그대로 두고 배포를 시작하세요. 입력란이 없다면 배포 후 Worker의 **Settings → Variables and Secrets**에서 **Secret**으로 추가하세요.
3. Worker 주소의 `/ui/`를 열어 관리자 계정을 등록한 뒤 주소를 공유하세요. [Waline 클라이언트](../get-started/client.md)의 `serverURL`에는 `/ui/`를 제외한 Worker의 기본 URL을 입력하세요.
