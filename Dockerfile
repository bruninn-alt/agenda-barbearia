FROM node:24-slim AS compilar
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
# Valores só para compilar. As páginas são dinâmicas e leem os reais ao iniciar.
RUN APP_URL=http://localhost:3000 DATABASE_URL=postgresql://ninguem@127.0.0.1:1/nada AUTH_SECRET=valor-apenas-para-compilar-nao-usar-em-lugar-nenhum npx next build && npm prune --omit=dev --ignore-scripts && rm -rf .next/cache

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
RUN mkdir -p /dados/imagens /app/backups && chown -R node:node /dados /app
COPY --from=compilar --chown=node:node /app/package.json /app/next.config.mjs /app/tsconfig.json ./
COPY --from=compilar --chown=node:node /app/node_modules ./node_modules
COPY --from=compilar --chown=node:node /app/.next ./.next
COPY --from=compilar --chown=node:node /app/public ./public
COPY --from=compilar --chown=node:node /app/db ./db
COPY --from=compilar --chown=node:node /app/scripts ./scripts
COPY --from=compilar --chown=node:node /app/src ./src
COPY --from=compilar --chown=node:node /app/worker ./worker
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]