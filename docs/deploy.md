# Как запустить веб-игру на своём сервере

Понадобятся Ubuntu Server 24.04, доступ по SSH с правами `sudo` и свободный поддомен. На компьютере вы соберёте приложение. На VPS будут работать одна служба Node.js с базой SQLite и Nginx для HTTPS.

## 1. Проверьте игру на компьютере

В корне проекта с установленным [Node.js 22.22.1](https://nodejs.org/en/download/archive/v22.22.1) и npm выполните команды в Bash.

```bash
npm ci
npm run check
npm run build
node outputs/web/server.mjs
```

Откройте [локальную игру](http://127.0.0.1:4178/) и создайте пробную игру. Остановите сервер сочетанием Ctrl+C. Упакуйте только сборку и конфигурацию. Базу с пробными данными оставьте на компьютере.

```bash
tar -czf secret-santa-web.tar.gz \
  outputs/web/server.mjs outputs/web/index.html outputs/web/public outputs/web/drizzle \
  deploy/secret-santa-web.service deploy/secret-santa-web.nginx.conf
```

## 2. Подготовьте VPS

Вместо `santa.example.org` подставьте свой поддомен в команды подключения и значение `DOMAIN`. Создайте для него DNS-запись `A` с адресом VPS. Добавляйте `AAAA` только при рабочем IPv6. Разрешите входящие подключения на портах 80 и 443, сохранив доступ по SSH. Порт 29762 оставьте закрытым извне.

```bash
scp secret-santa-web.tar.gz santa.example.org:
ssh santa.example.org
```

Дальше выполняйте команды в одной сессии Bash на VPS. Пример рассчитан на первую установку. На общем сервере убедитесь, что поддомен, путь `/opt/secret-santa-web` и имя службы свободны. Оставьте конфигурацию остальных сайтов без изменений.

```bash
DOMAIN=santa.example.org
work=$(mktemp -d)
cd "$work"
tar -xzf "$HOME/secret-santa-web.tar.gz"
sudo apt-get update
sudo apt-get install -y ca-certificates curl xz-utils sqlite3 nginx certbot
sudo nginx -t
```

Установите отдельную копию Node.js для игры. Блок загрузит официальный архив для архитектуры VPS и сверит контрольную сумму. В примере указана проверенная версия. При обновлениях выбирайте выпуск 22.x с актуальными исправлениями и проверяйте на нём сборку.

```bash
(
  set -euo pipefail
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64) arch=arm64 ;;
    *) echo 'Выберите архив Node.js для своей архитектуры' >&2; exit 1 ;;
  esac
  version=v22.22.1
  folder="node-$version-linux-$arch"
  source_url="https://nodejs.org/dist/$version"
  curl -fsSLO "$source_url/$folder.tar.xz"
  curl -fsSLO "$source_url/SHASUMS256.txt"
  grep -F "  $folder.tar.xz" SHASUMS256.txt | sha256sum --check -
  tar -xJf "$folder.tar.xz" "$folder/bin/node"
  sudo install -d -m 0755 /opt/secret-santa-web/bin /opt/secret-santa-web/releases
  sudo install -m 0755 "$folder/bin/node" /opt/secret-santa-web/bin/node
  /opt/secret-santa-web/bin/node --version
)
```

## 3. Установите сборку и запустите службу

Каждый выпуск хранится в отдельном каталоге. Ссылка `current` указывает на активный выпуск. При ошибке остановитесь и проверьте её причину.

```bash
(
  set -eu
  base=/opt/secret-santa-web
  release="$base/releases/$(date -u +%Y%m%dT%H%M%SZ)"
  sudo mkdir -m 0755 "$release"
  sudo cp -R outputs/web/. "$release/"
  sudo chmod -R u=rwX,go=rX "$release"
  sudo ln -s "$release" "$base/current.new"
  sudo mv -Tf "$base/current.new" "$base/current"
)
```

[Служба systemd](../deploy/secret-santa-web.service) задаёт все четыре параметра запуска. Сервер слушает `127.0.0.1:29762` в режиме `production`. При старте он создаёт базу `/var/lib/secret-santa-web/game.sqlite` и применяет миграции из `drizzle/`.

```bash
sudo install -m 0644 deploy/secret-santa-web.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now secret-santa-web.service
curl --retry 5 --retry-connrefused -fsSI http://127.0.0.1:29762/
```

Ожидается ответ `200 OK`. При ошибке посмотрите `sudo journalctl -u secret-santa-web.service -n 30 --no-pager`.

## 4. Получите сертификат и включите HTTPS

Сначала подключите временный виртуальный хост только для выпуска сертификата. Если `/etc/nginx/conf.d/secret-santa-web.conf` уже существует, проверьте его назначение перед продолжением. Если в ядре отключён IPv6, пропустите строки `listen [::]` здесь и в шаблоне HTTPS.

```bash
sudo install -d -m 0755 /var/www/secret-santa-web-acme/.well-known/acme-challenge
sudo bash -C -c 'cat > /etc/nginx/conf.d/secret-santa-web.conf' <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    access_log off;
    error_log /dev/null crit;
    location ^~ /.well-known/acme-challenge/ { root /var/www/secret-santa-web-acme; }
    location / { return 404; }
}
EOF
sudo nginx -t && sudo systemctl reload nginx
```

Выпустите сертификат через [Certbot в режиме webroot](https://eff-certbot.readthedocs.io/en/stable/using.html#webroot). Ответьте на вопросы Certbot и дождитесь подтверждения, что сертификат сохранён в `/etc/letsencrypt/live/$DOMAIN/`.

```bash
sudo certbot certonly --webroot -w /var/www/secret-santa-web-acme \
  --cert-name "$DOMAIN" -d "$DOMAIN" \
  --deploy-hook '/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx'
```

Замените временный хост [готовым шаблоном](../deploy/secret-santa-web.nginx.conf). Адрес примера в исходном файле заменится автоматически. Для продления сертификата оставьте открытым порт 80.

```bash
sed "s/santa[.]example[.]org/$DOMAIN/g" deploy/secret-santa-web.nginx.conf >web.conf
sudo install -m 0644 web.conf /etc/nginx/conf.d/secret-santa-web.conf
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl enable --now certbot.timer
sudo certbot renew --dry-run --cert-name "$DOMAIN"
curl -fsSI "https://$DOMAIN/"
```

## 5. Проверьте вход с телефона

Ожидается ответ `200` с заголовком `Referrer-Policy: no-referrer`. Откройте сайт на телефоне, создайте игру и проверьте приглашение в другом браузере. **Личную ссылку передавайте только её владельцу.**

Шаблон отключает запись запросов и ошибок для этого виртуального хоста, чтобы URL не попадали в журналы. Заголовок [Referrer-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy) запрещает браузеру передавать адрес страницы при переходах. Для ограничения запросов к API [Nginx заменяет](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header) входящий `X-Forwarded-For` адресом непосредственного соединения. Схема предполагает прямой доступ к Nginx. При добавлении внешнего прокси отдельно проверьте его журналы и настройку доверенных адресов.

## 6. Резервная копия и обновление

Перед обновлением создайте [копию SQLite](https://www.sqlite.org/cli.html) и проверьте результат. Команда `.backup` учитывает изменения из журнала WAL. Храните копии отдельно от публичных файлов и регулярно переносите их в защищённое хранилище.

```bash
sudo install -d -m 0700 /var/backups/secret-santa-web
backup="/var/backups/secret-santa-web/$(date -u +%Y%m%dT%H%M%SZ).sqlite"
sudo sqlite3 -readonly /var/lib/secret-santa-web/game.sqlite ".backup '$backup'"
sudo chmod 0600 "$backup"
sudo sqlite3 -readonly "$backup" 'PRAGMA quick_check;'
```

После ответа `ok` повторите сборку и передачу архива. На VPS распакуйте его в новый временный каталог, выполните первый блок раздела 3 для переключения `current` и перезапустите службу. База остаётся за пределами каталогов релизов.

```bash
sudo systemctl restart secret-santa-web.service
sudo systemctl is-active secret-santa-web.service
curl --retry 5 --retry-connrefused -fsSI http://127.0.0.1:29762/
```
