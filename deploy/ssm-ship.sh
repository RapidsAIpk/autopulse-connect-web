#!/usr/bin/env bash
# Runs on the GitHub runner. Ships a release to the server WITHOUT SSH:
#   1. upload the release to the private S3 bucket,
#   2. make a download link that works for 15 minutes,
#   3. ask AWS Systems Manager (SSM) to run deploy/remote-deploy.sh on the server as `ubuntu`,
#   4. wait for it and show its output; the job fails if the deploy (or its health check) fails.
# AWS access comes from GitHub's short-lived OIDC sign-in (role connect-deploy); no key is stored anywhere.
#   usage: ssm-ship.sh <api|web> <release.tgz> <release-id> [KEY=VALUE ...]
#   env:   DEPLOY_BUCKET, DEPLOY_INSTANCE, AWS_REGION (set by the workflow)
#   KEY=VALUE pairs are passed to remote-deploy.sh as environment (plain host names / e-mails only).
set -euo pipefail

APP="$1"; TGZ="$2"; RID="$3"; shift 3
: "${DEPLOY_BUCKET:?DEPLOY_BUCKET is not set}" "${DEPLOY_INSTANCE:?DEPLOY_INSTANCE is not set}" "${AWS_REGION:?AWS_REGION is not set}"
[[ "$APP" =~ ^(api|web)$ ]] || { echo "app must be api or web"; exit 1; }
[[ "$RID" =~ ^[A-Za-z0-9-]+$ ]] || { echo "bad release id"; exit 1; }

ENVS=""
for kv in "$@"; do
  [[ "$kv" =~ ^[A-Z_][A-Z0-9_]*=[A-Za-z0-9._%+@-]*$ ]] || { echo "unsafe deploy setting: ${kv%%=*}"; exit 1; }
  ENVS="$ENVS $kv"
done

# The API archive stores deploy/remote-deploy.sh, the web archive ./deploy/remote-deploy.sh.
MEMBER=$(tar -tzf "$TGZ" | grep -m1 -E '^(\./)?deploy/remote-deploy\.sh$') || { echo "release has no deploy/remote-deploy.sh"; exit 1; }

OBJECT="$APP/$RID.tgz"
aws s3 cp --only-show-errors "$TGZ" "s3://$DEPLOY_BUCKET/$OBJECT"
URL=$(aws s3 presign "s3://$DEPLOY_BUCKET/$OBJECT" --expires-in 900)
[[ "$URL" == https://* && "$URL" != *"'"* ]] || { echo "unexpected download link"; exit 1; }

# Runs as root under SSM (POSIX sh); the deploy itself runs as ubuntu, who owns the app folders and pm2.
REMOTE=$(cat <<EOF
set -eu
D=\$(mktemp -d /tmp/connect-$APP.XXXXXX)
curl -fsS --retry 3 -o "\$D/release.tgz" '$URL'
tar -xzf "\$D/release.tgz" -C "\$D" $MEMBER
chown -R ubuntu:ubuntu "\$D"
s=0
runuser -u ubuntu -- env HOME=/home/ubuntu PM2_HOME=/home/ubuntu/.pm2$ENVS bash "\$D/deploy/remote-deploy.sh" "\$D/release.tgz" $RID > "\$D/deploy.log" 2>&1 || s=\$?
tail -c 20000 "\$D/deploy.log"
rm -rf "\$D"
exit \$s
EOF
)
PARAMS=$(mktemp)
jq -n --arg c "$REMOTE" '{commands: [$c], executionTimeout: ["1800"]}' > "$PARAMS"

CID=$(aws ssm send-command \
  --instance-ids "$DEPLOY_INSTANCE" \
  --document-name AWS-RunShellScript \
  --comment "connect $APP $RID" \
  --parameters "file://$PARAMS" \
  --timeout-seconds 600 \
  --query Command.CommandId --output text)
rm -f "$PARAMS"
echo "SSM command $CID sent to $DEPLOY_INSTANCE"

STATUS=Pending
for _ in $(seq 1 360); do   # up to 30 minutes
  sleep 5
  STATUS=$(aws ssm get-command-invocation --command-id "$CID" --instance-id "$DEPLOY_INSTANCE" \
    --query Status --output text 2>/dev/null || echo Pending)
  case "$STATUS" in Pending|InProgress|Delayed) continue ;; *) break ;; esac
done

echo "----- server output -----"
aws ssm get-command-invocation --command-id "$CID" --instance-id "$DEPLOY_INSTANCE" \
  --query StandardOutputContent --output text || true
ERR=$(aws ssm get-command-invocation --command-id "$CID" --instance-id "$DEPLOY_INSTANCE" \
  --query StandardErrorContent --output text 2>/dev/null || true)
[ -n "$ERR" ] && [ "$ERR" != "None" ] && { echo "----- server errors -----"; echo "$ERR"; }
echo "-------------------------"
echo "Deploy status: $STATUS"
[ "$STATUS" = "Success" ]
