# syntax=docker/dockerfile:1
# 只在 CI 里构建一次，所有 pod、所有区域使用同一个镜像。详细流程见 docs/build.md

# ---------- 1. 安装依赖 ----------
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable
# pnpm-workspace.yaml 里有 allowBuilds 配置，不拷贝会报 ERR_PNPM_IGNORED_BUILDS
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---------- 2. 构建 ----------
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
ARG GIT_SHA
# 环境：test / pre / prod。构建时配置（SITE_URL、JAVA_API_BASE_URL、NEXT_PUBLIC_*）来自 env/<APP_ENV>.env
# 构建时会预渲染部分页面（首页、分类、sitemap…），需要能访问该环境的 Java API
ARG APP_ENV=prod
ARG USE_MOCK=false
ENV GIT_SHA=$GIT_SHA \
    APP_ENV=$APP_ENV \
    USE_MOCK=$USE_MOCK \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Server Actions 密钥用 BuildKit secret 传入，不会留在镜像层里：
#   docker build --secret id=next_sa_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ...
RUN --mount=type=secret,id=next_sa_key \
    if [ -f /run/secrets/next_sa_key ]; then export NEXT_SERVER_ACTIONS_ENCRYPTION_KEY="$(cat /run/secrets/next_sa_key)"; \
    else echo "⚠ 未传入 next_sa_key，Server Actions 密钥将随机生成（仅限本地试验）"; fi && \
    node scripts/build.mjs $APP_ENV

# ---------- 3. 运行 ----------
FROM node:22-alpine AS runner
WORKDIR /app
ARG GIT_SHA
ARG APP_ENV=prod
ENV NODE_ENV=production GIT_SHA=$GIT_SHA APP_ENV=$APP_ENV PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S app && adduser -S app -G app
# standalone 只包含运行需要的代码，不含 static 和 public，需要手动拷贝
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
CMD ["node", "server.js"]
