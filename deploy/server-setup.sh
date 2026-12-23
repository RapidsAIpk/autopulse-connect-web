#!/usr/bin/env bash
# ONE-TIME setup on the server (run as root). Safe to re-run. Touches only:
#   /opt/node-22, /opt/autopulse-connect-api, /opt/autopulse-connect-web.
# Does NOT change the global Node 18 or any other app. Connect runs only on AWS (connect.autopulse.ai).
# nginx + free SSL for the domain are added by the first deploy (deploy/ensure-domain.sh); open 80 and 443 in the
# instance's security group.
# Deploys reach the server through AWS Systems Manager (no SSH key): the instance needs an IAM role with
# AmazonSSMManagedInstanceCore. Create /opt/autopulse-connect-api/shared/.env (mode 600, owner ubuntu) by hand;
# GitHub keeps no copy of it. See the API repo's docs/DEPLOY-CI-CD.md.
#   usage: bash server-setup.sh
set -euo pipefail

NODE_VERSION=v22.21.1

echo "== 1. Private Node 22 in /opt/node-22 (global Node 18 untouched)"
if [ ! -x /opt/node-22/bin/node ]; then
  cd /tmp
  curl -fsSLO "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz"
  mkdir -p /opt/node-22 && tar -xJf "node-${NODE_VERSION}-linux-x64.tar.xz" -C /opt/node-22 --strip-components=1
  rm -f "node-${NODE_VERSION}-linux-x64.tar.xz"
fi
/opt/node-22/bin/node -v
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 /opt/node-22/bin/corepack yarn@1.22.22 --version

echo "== 2. App folders"
mkdir -p /opt/autopulse-connect-api/releases /opt/autopulse-connect-api/shared/data /opt/autopulse-connect-web/releases

echo "Done."
