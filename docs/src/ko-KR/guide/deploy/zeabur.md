---
title: Zeabur에서 이전하기
icon: zeabur
---

::: warning 가능한 한 빨리 백업하고 이전하세요

[Zeabur 공식 공지](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims)에 따르면 호스팅 플랫폼은 2026년 12월 31일에 운영을 종료하며 서비스 데이터도 삭제됩니다. 임대한 전용 서버는 만료 시 더 일찍 삭제될 수 있습니다. 공유 클러스터 서비스는 12월 1일부터 중지되었으며, 이용 가능한 동안 백업을 위해 수동으로 재개할 수 있습니다. 신규 배포 대신 지금 이전하세요.

:::

<!-- more -->

## 기존 Waline 인스턴스 이전

1. 서비스와 데이터베이스 상태, 만료일, Waline 버전을 확인합니다. Zeabur 외부에 데이터베이스를 백업합니다(MongoDB는 [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/)와 [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/) 참고). 외부 데이터베이스는 연결을 확인합니다.
2. 다른 [배포 플랫폼](./) 또는 [자체 서버](./vps.md)에 동일한 Waline 버전을 배포합니다. 기존 데이터베이스에 연결하거나 백업을 복원하고 환경 변수와 내부 연결 주소를 다시 설정합니다. 백업을 안전하게 보관하고 [보안 사고 보고서](https://zeabur.com/blogs/october-2026-security-incident/)에 따라 Zeabur에 저장했던 인증 정보를 교체합니다. JWT 서명 키를 바꾸면 다시 로그인해야 합니다.
3. 기존 댓글, 답글 관계, 사용자, 카운터를 확인합니다. 관리자 로그인, 댓글 작성, 알림을 테스트합니다. 전환 전에 기존 인스턴스의 쓰기를 중단하고 마지막 변경 사항을 동기화합니다.
4. 자체 도메인을 새 서비스로 연결합니다. `*.zeabur.app`을 사용한다면 클라이언트의 `serverURL`과 OAuth 콜백 설정을 변경합니다. 새 서비스를 검증한 후에만 기존 서비스를 제거합니다.

자세한 내용은 [Zeabur 이전 가이드](https://zeabur.com/en-US/blogs/migrate-from-zeabur)를 참고하세요.
