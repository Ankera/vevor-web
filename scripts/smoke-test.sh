#!/usr/bin/env bash
#
# 发布后冒烟测试（docs/build.md 第 10 节）
#   BASE=https://www.vevor.com GIT_SHA=abc123 bash scripts/smoke-test.sh
#   BASE=http://localhost:3000 bash scripts/smoke-test.sh           # 本地（不校验版本）
#
set -uo pipefail
BASE="${BASE:?请设置 BASE，例如 BASE=https://www.vevor.com}"
IPHONE="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"
FAILED=0
pass() { echo "✓ $1"; }
fail() { echo "✗ $1"; FAILED=1; }
code() { curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$@"; }

# 1. 版本
if [ -n "${GIT_SHA:-}" ]; then
  curl -s --max-time 10 "$BASE/api/health" | grep -q "\"$GIT_SHA\"" && pass "版本 $GIT_SHA" || fail "版本不是 $GIT_SHA：$(curl -s "$BASE/api/health")"
else
  [ "$(code "$BASE/api/health")" = 200 ] && pass "健康检查" || fail "健康检查失败"
fi

# 2. 关键页面
for p in / /category /diesel-heater-c_10321 /login /register /s/heater; do
  c=$(code "$BASE$p"); [ "$c" = 200 ] && pass "PC $p" || fail "PC $p → $c"
  c=$(code -A "$IPHONE" "$BASE$p"); [ "$c" = 200 ] && pass "M  $p" || fail "M  $p → $c"
done

# 3. PC / M 分流
curl -sI --max-time 10 "$BASE/" | grep -qi "x-platform: pc" && pass "桌面 UA → pc" || fail "桌面 UA 没有渲染 pc"
curl -sI --max-time 10 -A "$IPHONE" "$BASE/" | grep -qi "x-platform: m" && pass "iPhone UA → m" || fail "iPhone UA 没有渲染 m"

# 4. 404
[ "$(code "$BASE/goods/1")" = 404 ] && pass "内部路径 404" || fail "内部路径没有返回 404"
[ "$(code -A "$IPHONE" "$BASE/compare")" = 404 ] && pass "M 访问仅 PC 页面 → 404" || fail "M 访问 /compare 没有 404"

# 5. 页面引用的 JS 能加载
js=$(curl -s --max-time 10 "$BASE/" | grep -oE '/_next/static/[^"]+\.js' | head -1)
if [ -z "$js" ]; then fail "首页没有找到 /_next/static 的 JS"
else c=$(code "$BASE$js"); [ "$c" = 200 ] && pass "静态资源 $js" || fail "静态资源 $js → $c"; fi

# 6. CDN 缓存头（按 src/config/routes.ts 的 cdn 字段）
curl -sI --max-time 10 "$BASE/" | grep -qi "s-maxage=300" && pass "首页 CDN 5 分钟" || fail "首页 Cache-Control 不是 s-maxage=300"
curl -sI --max-time 10 "$BASE/login" | grep -qi "s-maxage=1800" && pass "登录页 CDN 30 分钟" || fail "登录页 Cache-Control 不是 s-maxage=1800"

# 7. robots / sitemap
[ "$(code "$BASE/robots.txt")" = 200 ] && pass "robots.txt" || fail "robots.txt"
[ "$(code "$BASE/sitemap.xml")" = 200 ] && pass "sitemap.xml" || fail "sitemap.xml"

[ $FAILED = 0 ] && echo "✓ 冒烟测试通过" || { echo "✗ 冒烟测试失败"; exit 1; }
