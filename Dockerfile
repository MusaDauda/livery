# Multi-stage production Dockerfile for @livery/api (Railway / Render / Fly.io)
FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --ignore-scripts

COPY packages/shared ./packages/shared
COPY contracts ./contracts
COPY deployments ./deployments
COPY apps/api ./apps/api

ENV NODE_ENV=production
ENV PORT=4020
ENV HOST=0.0.0.0

EXPOSE 4020

CMD ["./node_modules/.bin/tsx", "apps/api/src/index.ts"]
