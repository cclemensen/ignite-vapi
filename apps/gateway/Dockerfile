# syntax=docker/dockerfile:1
# Build from the monorepo root: docker build -f apps/gateway/Dockerfile .
FROM node:20-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
# Manifests first so dependency installs stay cached across source edits.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/contract/package.json packages/contract/
COPY packages/agent-sdk/package.json packages/agent-sdk/
COPY apps/gateway/package.json apps/gateway/
COPY examples/onboarding-demo/package.json examples/onboarding-demo/
COPY apps/rallio-web/package.json apps/rallio-web/
RUN pnpm install --frozen-lockfile --filter @ignite/agent-gateway... --filter onboarding-demo... --filter @ignite/rallio-web...
COPY packages/contract packages/contract
COPY packages/agent-sdk packages/agent-sdk
COPY apps/gateway apps/gateway
COPY examples/onboarding-demo examples/onboarding-demo
COPY apps/rallio-web apps/rallio-web
COPY knowledge knowledge
RUN pnpm --filter @ignite/agent-contract build \
 && pnpm --filter @ignite/agent-sdk build \
 && pnpm --filter @ignite/agent-gateway build \
 && VITE_GATEWAY_URL= VITE_AGENT_ONLY_DEMO=true pnpm --filter onboarding-demo build \
 && pnpm --filter @ignite/rallio-web build

FROM base AS runtime
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0
ENV DEMO_STATIC_DIR=/repo/examples/onboarding-demo/dist
ENV RALLIO_STATIC_DIR=/repo/apps/rallio-web/dist
# pnpm links workspace packages through the store at the repo root, so the tree is
# copied whole rather than per-package.
COPY --from=build --chown=node:node /repo /repo
WORKDIR /repo/apps/gateway
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
