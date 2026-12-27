#!/usr/bin/env bash
#
# 把构建产物里的静态资源上传到 S3（CloudFront 的 /_next/static/* 指向这里）
#
# 用法：
#   S3_BUCKET=vevor-web-assets pnpm upload:static                 # 上传 .next/static
#   S3_BUCKET=vevor-web-assets pnpm upload:static ./static        # 上传指定目录（从镜像里拷出来的）
#   DRY_RUN=1 S3_BUCKET=vevor-web-assets pnpm upload:static       # 只打印要上传的文件，不真正上传
#
# 规则：
#   - 只增不删（不加 --delete）：旧版本页面还要用旧的 JS，旧文件由 S3 生命周期规则 30 天后清理
#   - 文件名带 hash，内容不会变 → 缓存 1 年 + immutable
#   - 必须在新 pod 接流量「之前」执行
#
set -euo pipefail

SRC="${1:-.next/static}"
BUCKET="${S3_BUCKET:?请设置 S3_BUCKET，例如 S3_BUCKET=vevor-web-assets}"
PREFIX="${S3_PREFIX:-_next/static}"
CACHE="public,max-age=31536000,immutable"
DRY=()
[ -n "${DRY_RUN:-}" ] && DRY=(--dryrun)

if [ ! -d "$SRC" ]; then
  echo "✗ 找不到目录 $SRC，请先执行 pnpm build（或从镜像里拷出 /app/.next/static）"
  exit 1
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "✗ 没有安装 aws cli：https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"
  exit 1
fi

COUNT=$(find "$SRC" -type f | wc -l | tr -d ' ')
echo "→ 上传 $SRC（$COUNT 个文件）到 s3://$BUCKET/$PREFIX"

# 1. 字体单独上传，显式指定 Content-Type（aws cli 对 woff2 的类型识别不稳定）
aws s3 cp "$SRC" "s3://$BUCKET/$PREFIX" --recursive ${DRY[@]+"${DRY[@]}"} --no-progress \
  --exclude "*" --include "*.woff2" --content-type "font/woff2" --cache-control "$CACHE"
aws s3 cp "$SRC" "s3://$BUCKET/$PREFIX" --recursive ${DRY[@]+"${DRY[@]}"} --no-progress \
  --exclude "*" --include "*.woff" --content-type "font/woff" --cache-control "$CACHE"

# 2. 其余文件（JS、CSS、图片、ttf…）
aws s3 sync "$SRC" "s3://$BUCKET/$PREFIX" ${DRY[@]+"${DRY[@]}"} --no-progress \
  --exclude "*.woff2" --exclude "*.woff" --cache-control "$CACHE"

echo "✓ 静态资源上传完成"
