FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
COPY config ./config
COPY jobs ./jobs
COPY examples ./examples
COPY private ./private
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8787
RUN addgroup -S hire && adduser -S hire -G hire
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY config ./config
COPY jobs ./jobs
COPY examples ./examples
COPY private ./private
RUN mkdir -p /app/data && chown -R hire:hire /app
USER hire
EXPOSE 8787
# Mount a volume at /app/data to persist the JSONL inbox across redeploys.
CMD ["node", "--env-file-if-exists=.env", "dist/index.js"]
