#!/usr/bin/env bash
# ============================================================
# 一行命令把整个站点同步到云服务器
#
#   1) 先改下面两处占位（或命令行传入）：
#   2) 运行：  ./deploy/upload.sh 用户@服务器IP /var/www/portfolio
#
# 说明：
#   - 用 rsync 增量同步，不删除服务器上的其他文件（安全）
#   - deploy/ 目录本身不会上传
#   - 传完自动 nginx -t 校验并 reload
# ============================================================
set -euo pipefail

TARGET="${1:-root@YOUR_SERVER_IP}"     # ← 用户@服务器IP
DEST="${2:-/var/www/portfolio}"        # ← 服务器上的站点目录

SRC="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "$TARGET" == *YOUR_SERVER_IP* ]]; then
  echo "请先把 TARGET 改成 用户@服务器IP，例如："
  echo "  ./deploy/upload.sh ubuntu@1.2.3.4 /var/www/portfolio"
  exit 1
fi

echo "→ 同步 $SRC 到 $TARGET:$DEST"
ssh "$TARGET" "sudo mkdir -p '$DEST' && sudo chown -R \$USER '$DEST'"

rsync -avz --human-readable \
  --exclude '.git' \
  --exclude '.DS_Store' \
  --exclude '_*' \
  --exclude 'deploy' \
  "$SRC/" "$TARGET:$DEST/"

echo "→ 校验并重载 Nginx"
ssh "$TARGET" "sudo nginx -t && sudo systemctl reload nginx"

echo "✓ 完成：https://$DEST 已更新（域名解析生效后即可访问）"
