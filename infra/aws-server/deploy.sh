#!/bin/bash
# Deploys the latest release on the Superstar server. Runs as root through Session Manager.
set -euo pipefail
REGION=ap-southeast-2
BUCKET=superstar-media-569659729378
APP=/opt/superstar/app
ENVFILE=/opt/superstar/superstar.env
export HOME=/root PATH=/usr/local/bin:$PATH

# Settings from the encrypted parameter (readable only by the superstar user).
aws ssm get-parameter --region $REGION --name /superstar/env --with-decryption --query Parameter.Value --output text > $ENVFILE.new
install -m 600 -o superstar -g superstar $ENVFILE.new $ENVFILE && rm -f $ENVFILE.new
# Server-side defaults the stored settings may not carry (a stored value always wins).
for setting in 'REDIS_URL=redis://127.0.0.1:6379' 'API_PUBLIC_URL=https://superstar.xolnet.in/api' 'RSS_ALLOWED_FEEDS=*'; do
  key=${setting%%=*}
  if ! grep -q "^$key=." $ENVFILE; then sed -i "/^$key=/d" $ENVFILE; printf '\n%s\n' "$setting" >> $ENVFILE; fi
done
# Email settings that hold no secrets (for example SES_REGION and EMAIL_FROM for Amazon SES) live in their own
# plain parameter, so they can change without touching the encrypted one. Its values win over the encrypted ones.
EMAILENV=$(aws ssm get-parameter --region $REGION --name /superstar/email-env --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$EMAILENV" ]; then
  while IFS= read -r line; do
    key=${line%%=*}
    case "$key" in SES_REGION|EMAIL_FROM|EMAIL_REPLY_TO) sed -i "/^$key=/d" $ENVFILE; printf '%s\n' "$line" >> $ENVFILE;; esac
  done <<< "$EMAILENV"
fi
# Discord bot: the token sits alone in its own encrypted parameter (pasted by the operator in the AWS console), and the
# workspace-to-channel allowlist (JSON, not secret) in a plain one. Single quotes keep the JSON intact for systemd.
# Customers add the bot to their own servers through Discord's authorization screen, which needs the app's ID (plain)
# and client secret (encrypted, pasted by the operator).
DISCORDTOKEN=$(aws ssm get-parameter --region $REGION --name /superstar/discord-token --with-decryption --query Parameter.Value --output text 2>/dev/null || true)
DISCORDCHANNELS=$(aws ssm get-parameter --region $REGION --name /superstar/discord-channels --query Parameter.Value --output text 2>/dev/null || true)
DISCORDSECRET=$(aws ssm get-parameter --region $REGION --name /superstar/discord-client-secret --with-decryption --query Parameter.Value --output text 2>/dev/null || true)
DISCORDCLIENT=$(aws ssm get-parameter --region $REGION --name /superstar/discord-client-id --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$DISCORDTOKEN" ]; then
  sed -i '/^DISCORD_BOT_TOKEN=/d' $ENVFILE
  printf 'DISCORD_BOT_TOKEN=%s\n' "$(printf '%s' "$DISCORDTOKEN" | tr -d '[:space:]')" >> $ENVFILE
fi
if [ -n "$DISCORDCHANNELS" ]; then
  sed -i '/^DISCORD_WORKSPACE_CHANNELS=/d' $ENVFILE
  printf "DISCORD_WORKSPACE_CHANNELS='%s'\n" "$(printf '%s' "$DISCORDCHANNELS" | tr -d "'\n")" >> $ENVFILE
fi
if [ -n "$DISCORDSECRET" ] && [ -n "$DISCORDCLIENT" ]; then
  sed -i '/^DISCORD_CLIENT_SECRET=/d; /^DISCORD_CLIENT_ID=/d' $ENVFILE
  printf 'DISCORD_CLIENT_ID=%s\nDISCORD_CLIENT_SECRET=%s\n' "$(printf '%s' "$DISCORDCLIENT" | tr -cd '0-9')" "$(printf '%s' "$DISCORDSECRET" | tr -d '[:space:]')" >> $ENVFILE
fi
unset DISCORDTOKEN DISCORDSECRET
# Slack, Pinterest, Reddit and Google Business apps: the ID is plain, the secret encrypted (pasted by the operator). Each pair loads only when both exist.
# WhatsApp reminders use the same shape: the sender number's ID in Meta (plain) and a system-user token (encrypted).
for pair in 'slack-client-id:SLACK_CLIENT_ID:slack-client-secret:SLACK_CLIENT_SECRET' \
  'pinterest-app-id:PINTEREST_APP_ID:pinterest-app-secret:PINTEREST_APP_SECRET' 'reddit-client-id:REDDIT_CLIENT_ID:reddit-client-secret:REDDIT_CLIENT_SECRET' \
  'google-business-client-id:GOOGLE_BUSINESS_CLIENT_ID:google-business-client-secret:GOOGLE_BUSINESS_CLIENT_SECRET' \n  'whatsapp-phone-number-id:WHATSAPP_PHONE_NUMBER_ID:whatsapp-token:WHATSAPP_TOKEN'; do
  IFS=: read -r idparam idkey secretparam secretkey <<< "$pair"
  IDVALUE=$(aws ssm get-parameter --region $REGION --name /superstar/$idparam --query Parameter.Value --output text 2>/dev/null || true)
  SECRETVALUE=$(aws ssm get-parameter --region $REGION --name /superstar/$secretparam --with-decryption --query Parameter.Value --output text 2>/dev/null || true)
  if [ -n "$IDVALUE" ] && [ -n "$SECRETVALUE" ]; then
    sed -i "/^$idkey=/d; /^$secretkey=/d" $ENVFILE
    printf '%s=%s\n%s=%s\n' "$idkey" "$(printf '%s' "$IDVALUE" | tr -d '[:space:]')" "$secretkey" "$(printf '%s' "$SECRETVALUE" | tr -d '[:space:]')" >> $ENVFILE
  fi
  unset IDVALUE SECRETVALUE
done
# Mobile app link verification (not secret): ANDROID_APP_CERT_SHA256 (Play Console → App integrity → App signing
# SHA-256, comma-separated) and APPLE_TEAM_ID, one KEY=value per line in /superstar/mobile-env.
MOBILEENV=$(aws ssm get-parameter --region $REGION --name /superstar/mobile-env --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$MOBILEENV" ]; then
  while IFS= read -r line; do
    key=${line%%=*}
    case "$key" in ANDROID_APP_CERT_SHA256|APPLE_TEAM_ID) sed -i "/^$key=/d" $ENVFILE; printf '%s\n' "$line" >> $ENVFILE;; esac
  done <<< "$MOBILEENV"
fi
# US dollar plans (IDs, not secret): RAZORPAY_PLAN_CREATOR_MONTHLY_USD, ..._TEAM_... and ..._AGENCY_..., one KEY=value per
# line in /superstar/razorpay-usd-env. The website shows dollar prices once all three are set.
USDENV=$(aws ssm get-parameter --region $REGION --name /superstar/razorpay-usd-env --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$USDENV" ]; then
  while IFS= read -r line; do
    line=${line%$'\r'}; key=${line%%=*}
    case "$key" in RAZORPAY_PLAN_CREATOR_MONTHLY_USD|RAZORPAY_PLAN_TEAM_MONTHLY_USD|RAZORPAY_PLAN_AGENCY_MONTHLY_USD) sed -i "/^$key=/d" $ENVFILE; printf '%s\n' "$line" >> $ENVFILE;; esac
  done <<< "$USDENV"
fi
# Push notifications to the mobile apps: the Firebase service account JSON (encrypted, uploaded by the operator) is
# stored base64-encoded in the settings file so it stays on one line.
FCMSA=$(aws ssm get-parameter --region $REGION --name /superstar/fcm-service-account --with-decryption --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$FCMSA" ]; then
  sed -i '/^FCM_SERVICE_ACCOUNT_B64=/d' $ENVFILE
  printf 'FCM_SERVICE_ACCOUNT_B64=%s\n' "$(printf '%s' "$FCMSA" | base64 -w0)" >> $ENVFILE
fi
unset FCMSA
# Google Business Profile shows only after Google approves API access: set /superstar/google-business-enabled to true.
GBP=$(aws ssm get-parameter --region $REGION --name /superstar/google-business-enabled --query Parameter.Value --output text 2>/dev/null || true)
if [ "$GBP" = "true" ]; then sed -i '/^GOOGLE_BUSINESS_ENABLED=/d' $ENVFILE; echo 'GOOGLE_BUSINESS_ENABLED=true' >> $ENVFILE; fi

# Redis for the public API's per-key rate limit. Listens on this machine only.
if ! systemctl is-active --quiet redis6 && ! systemctl is-active --quiet valkey; then
  if dnf install -y -q redis6; then systemctl enable --now redis6; else dnf install -y -q valkey && systemctl enable --now valkey; fi
fi

# Nightly backups to S3 (kept 14 days by an S3 lifecycle rule):
#  - the scheduler's database (Temporal dev server, SQLite)
#  - a full export of the app database (pg_dump). RDS itself keeps only 1 day on the AWS free plan.
# Restore the app database from a .dump file: pg_restore --clean --if-exists --no-owner -d "<database url>" <file>.
# Restore: stop superstar-temporal, gunzip the chosen backup over /opt/superstar/data/temporal.db, start it again;
# the worker's recovery check then re-queues any scheduled post whose workflow is missing.
command -v sqlite3 >/dev/null || dnf install -y -q sqlite
command -v pg_dump >/dev/null || dnf install -y -q postgresql18
cat > /usr/local/bin/superstar-backup-scheduler <<SCRIPT
#!/bin/bash
set -euo pipefail
umask 077
TMP=\$(mktemp /tmp/temporal-backup-XXXXXX)
trap 'rm -f "\$TMP" "\$TMP.gz" "\$TMP.dump"' EXIT
sqlite3 /opt/superstar/data/temporal.db ".backup '\$TMP'"
gzip -c "\$TMP" > "\$TMP.gz"
aws s3 cp --region $REGION "\$TMP.gz" "s3://$BUCKET/backups/temporal/temporal-\$(date -u +%Y-%m-%d).db.gz" --only-show-errors
echo "scheduler backup uploaded"
# App database: Prisma-only options are dropped from the URL; TLS is required by RDS.
DBURL=\$(grep '^DATABASE_URL=' $ENVFILE | cut -d= -f2- | sed 's/^"//; s/"\$//')
pg_dump --format=custom --no-owner --dbname="\${DBURL%%\?*}?sslmode=require" --file="\$TMP.dump"
aws s3 cp --region $REGION "\$TMP.dump" "s3://$BUCKET/backups/db/superstar-\$(date -u +%Y-%m-%d).dump" --only-show-errors
rm -f "\$TMP.dump"
echo "database backup uploaded"
SCRIPT
chmod 700 /usr/local/bin/superstar-backup-scheduler
cat > /etc/systemd/system/superstar-backup-scheduler.service <<'UNIT'
[Unit]
Description=Back up the Superstar scheduler and app databases to S3
[Service]
Type=oneshot
ExecStart=/usr/local/bin/superstar-backup-scheduler
UNIT
cat > /etc/systemd/system/superstar-backup-scheduler.timer <<'UNIT'
[Unit]
Description=Nightly Superstar backups
[Timer]
OnCalendar=*-*-* 21:30:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT

# Fresh copy of the code (keeps the previous build until the new one succeeds).
aws s3 cp --region $REGION s3://$BUCKET/deploy/superstar-release.tgz /tmp/superstar-release.tgz --only-show-errors
rm -rf $APP.next && mkdir -p $APP.next && tar -xzf /tmp/superstar-release.tgz -C $APP.next --no-same-owner --no-same-permissions
rm -f /tmp/superstar-release.tgz
# Packages made on Windows mark every file writable by all users: only the superstar user may change the code.
chmod -R go-w $APP.next
chown -R superstar:superstar $APP.next
cd $APP.next
sudo -u superstar -H bash -lc "cd $APP.next && export PATH=/usr/local/bin:\$PATH && pnpm install --frozen-lockfile --config.confirmModulesPurge=false"
# Sending email as a mailbox on our own domain (for example info@xolnet.in) instead of the stored SMTP account:
# /superstar/smtp-env (plain) holds SMTP_HOST, SMTP_PORT, SMTP_USER and EMAIL_FROM, one KEY=value per line, and
# /superstar/smtp-password (encrypted, pasted by the operator) holds the mailbox password. They are used only when the
# mail server accepts the sign-in, so a wrong password leaves the previous email settings working.
SMTPENV=$(aws ssm get-parameter --region $REGION --name /superstar/smtp-env --query Parameter.Value --output text 2>/dev/null || true)
SMTPPASS=$(aws ssm get-parameter --region $REGION --name /superstar/smtp-password --with-decryption --query Parameter.Value --output text 2>/dev/null || true)
if [ -n "$SMTPENV" ] && [ -n "$SMTPPASS" ]; then
  smtpvalue() { grep "^$1=" <<< "$SMTPENV" | head -1 | cut -d= -f2- | tr -d '\r'; }
  if (cd $APP.next/packages/data && SMTP_HOST="$(smtpvalue SMTP_HOST)" SMTP_PORT="$(smtpvalue SMTP_PORT)" SMTP_USER="$(smtpvalue SMTP_USER)" SMTP_PASSWORD="$SMTPPASS" \
      /usr/local/bin/node -e 'const p=Number(process.env.SMTP_PORT||465);require("nodemailer").createTransport({host:process.env.SMTP_HOST,port:p,secure:p===465,connectionTimeout:15000,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}}).verify().then(()=>process.exit(0),()=>process.exit(1))'); then
    while IFS= read -r line; do
      line=${line%$'\r'}; key=${line%%=*}
      case "$key" in SMTP_HOST|SMTP_PORT|SMTP_USER|EMAIL_FROM) sed -i "/^$key=/d" $ENVFILE; printf '%s\n' "$line" >> $ENVFILE;; esac
    done <<< "$SMTPENV"
    sed -i '/^SMTP_PASSWORD=/d' $ENVFILE; printf 'SMTP_PASSWORD=%s\n' "$SMTPPASS" >> $ENVFILE
    echo "email: sending as $(smtpvalue SMTP_USER)"
  else
    echo "email: the mail server refused the sign-in for $(smtpvalue SMTP_USER); keeping the previous email settings"
  fi
fi
unset SMTPPASS
# Only DATABASE_URL is needed to build and migrate; the full settings file is not shell-safe (it contains <, >, spaces).
DBURL=$(grep '^DATABASE_URL=' $ENVFILE | cut -d= -f2- | sed 's/^"//; s/"$//')
sudo -u superstar -H env DATABASE_URL="$DBURL" bash -lc "cd $APP.next && export PATH=/usr/local/bin:\$PATH NODE_OPTIONS=--max-old-space-size=1536 && pnpm db:generate && pnpm -r build"
sudo -u superstar -H env DATABASE_URL="$DBURL" bash -lc "cd $APP.next/packages/data && export PATH=/usr/local/bin:\$PATH && pnpm exec prisma migrate deploy"

# Swap in the new build.
systemctl stop superstar-web superstar-api superstar-worker 2>/dev/null || true
rm -rf $APP.old; [ -d $APP ] && mv $APP $APP.old; mv $APP.next $APP

# Services.
cat > /etc/systemd/system/superstar-temporal.service <<'UNIT'
[Unit]
Description=Superstar scheduler (Temporal dev server)
After=network-online.target
[Service]
User=superstar
ExecStart=/usr/local/bin/temporal server start-dev --ip 127.0.0.1 --port 7233 --ui-port 8233 --db-filename /opt/superstar/data/temporal.db --log-level warn
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
for svc in worker api web; do
  case $svc in
    worker) DIR=$APP/apps/worker; CMD="/usr/local/bin/node dist/main.js"; AFTER=superstar-temporal.service;;
    api)    DIR=$APP/apps/api;    CMD="/usr/local/bin/node dist/main.js"; AFTER=network-online.target;;
    web)    DIR=$APP/apps/web;    CMD="/usr/local/bin/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000"; AFTER=network-online.target;;
  esac
  cat > /etc/systemd/system/superstar-$svc.service <<UNIT
[Unit]
Description=Superstar $svc
After=$AFTER
Wants=$AFTER
[Service]
User=superstar
WorkingDirectory=$DIR
EnvironmentFile=$ENVFILE
Environment=NODE_ENV=production API_LISTEN_HOST=127.0.0.1 PORT=$( [ $svc = api ] && echo 3001 || ([ $svc = web ] && echo 3000) || echo 3002 )
ExecStart=$CMD
SuccessExitStatus=143
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
done

# HTTPS front door. Caddy gets and renews the certificate once DNS points here.
cat > /etc/caddy/Caddyfile <<'CADDY'
superstar.xolnet.in {
  encode zstd gzip
  # Public workspace API (base URL https://superstar.xolnet.in/api). Its routes are /v1/... on the API server.
  handle /api/docs* {
    reverse_proxy 127.0.0.1:3001
  }
  handle /api/v1/* {
    uri strip_prefix /api
    reverse_proxy 127.0.0.1:3001
  }
  handle {
    # X-Real-IP is the connecting address (the website uses it for rate limits); a visitor cannot set it.
    reverse_proxy 127.0.0.1:3000 {
      header_up X-Real-IP {remote_host}
    }
  }
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Content-Type-Options nosniff
    Referrer-Policy strict-origin-when-cross-origin
  }
}
CADDY
cat > /etc/systemd/system/caddy.service <<'UNIT'
[Unit]
Description=Caddy HTTPS
After=network-online.target
[Service]
User=superstar
Environment=XDG_DATA_HOME=/opt/superstar/data XDG_CONFIG_HOME=/opt/superstar/data
AmbientCapabilities=CAP_NET_BIND_SERVICE
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile
Restart=always
[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now superstar-temporal superstar-worker superstar-api superstar-web caddy
systemctl enable --now superstar-backup-scheduler.timer
systemctl restart superstar-worker superstar-api superstar-web
systemctl reload caddy || systemctl restart caddy
sleep 8
for s in superstar-temporal superstar-worker superstar-api superstar-web caddy; do echo "$s: $(systemctl is-active $s)"; done
curl -s -o /dev/null -w 'web local: %{http_code}\n' http://127.0.0.1:3000/login || true
