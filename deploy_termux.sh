#!/bin/bash

# deploy_termux.sh
# Usage: bash deploy_termux.sh <REPO_URL> <TARGET_DIR>

REPO_URL=$1
TARGET_DIR=$2
PORT=3000

if [ -z "$REPO_URL" ] || [ -z "$TARGET_DIR" ]; then
    echo "Usage: bash deploy_termux.sh <REPO_URL> <TARGET_DIR>"
    exit 1
fi

echo -e "\n\e[1;36m--- Automated Tracker Deployment (Termux) OS v2.0 ---\e[0m"

# 1. Kill existing processes
echo -e "\e[1;33m[1/6] Cleaning up node and cloudflared processes...\e[0m"
pkill -f "node server.js" 2>/dev/null
pkill -f "cloudflared" 2>/dev/null
sleep 2

# 2. Delete previous directory
if [ -d "$TARGET_DIR" ]; then
    echo -e "\e[1;33m[2/6] Deleting existing directory: $TARGET_DIR\e[0m"
    rm -rf "$TARGET_DIR"
fi

# 3. Clone new repository
echo -e "\e[1;32m[3/6] Cloning repository: $REPO_URL\e[0m"
git clone "$REPO_URL" "$TARGET_DIR"
if [ $? -ne 0 ]; then echo -e "\e[1;31mClone failed!\e[0m"; exit 1; fi

# 4. Setup Dependencies
cd "$TARGET_DIR"
echo -e "\e[1;32m[4/6] Installing dependencies...\e[0m"
npm install --quiet
if [ $? -ne 0 ]; then echo -e "\e[1;31mnpm install failed!\e[0m"; exit 1; fi

# 5. Start Application (Background)
echo -e "\e[1;32m[5/6] Starting Tracker Server...\e[0m"
node server.js > /dev/null 2>&1 &
sleep 3

# 6. Expose via Cloudflare
echo -e "\e[1;32m[6/6] Launching Cloudflare Tunnel...\e[0m"
# Check if cloudflared is installed or present as a binary
if command -v cloudflared &> /dev/null; then
    CF_CMD="cloudflared"
elif [ -f "./cloudflared" ]; then
    CF_CMD="./cloudflared"
else
    echo -e "\e[1;33mNote: cloudflared not found. Downloading for Termux (arm64)...\e[0m"
    curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64 -o cloudflared
    chmod +x cloudflared
    CF_CMD="./cloudflared"
fi

echo -e "\e[1;36mTunneling http://localhost:$PORT ...\e[0m"
# Running cloudflared in a new background session or just backgrounding it
$CF_CMD tunnel --url http://localhost:$PORT 2>&1 | tee cf.log &

echo -e "\n\e[1;32m[SUCCESS] Deployment Complete!\e[0m"
echo -e "\e[1;34mLocal Dashboard: http://localhost:$PORT/dashboard\e[0m"
echo -e "\e[1;33mWaiting for Public URL (checking cf.log)...\e[0m"
sleep 5
grep -o 'https://[-a-zA-Z0-9.]*.trycloudflare.com' cf.log | tail -1
echo -e "\n\e[1;36mKeep Termux open to maintain the tunnel.\e[0m\n"
