FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN mkdir /cli && cp package*.json /cli/ && cd /cli && node -e "let p=require('./package.json');p.dependencies={prisma:p.dependencies.prisma};require('fs').writeFileSync('package.json',JSON.stringify(p))" && npm ci --omit=dev

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /cli/node_modules /cli/node_modules
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/prisma ./prisma
COPY entrypoint.sh ./
USER node
EXPOSE 3000
ENTRYPOINT ["sh","entrypoint.sh"]
