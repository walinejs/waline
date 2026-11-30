---
title: Развёртывание на Cloudflare Workers
icon: deploy
---

Нажмите кнопку ниже, чтобы развернуть Waline на Cloudflare. Выполнять команды на своём компьютере не нужно.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Войдите в Cloudflare, подключите GitHub и следуйте подсказкам, чтобы создать репозиторий и Worker. Cloudflare создаст базу данных D1 и привяжет её к Worker.
2. На странице развёртывания задайте для `JWT_TOKEN` случайное секретное значение длиной не менее 32 символов. Оставьте команду по умолчанию и запустите развёртывание. Если поля для секрета нет, после развёртывания добавьте значение как **Secret** в разделе **Settings → Variables and Secrets** вашего Worker.
3. Откройте `/ui/` по адресу Worker и зарегистрируйте учётную запись администратора, прежде чем делиться адресом. Укажите базовый URL Worker без `/ui/` в параметре `serverURL` [клиента Waline](../get-started/client.md).
