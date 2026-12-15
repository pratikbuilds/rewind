FROM oven/bun:1-alpine
WORKDIR /app/backend
COPY backend/package.json ./
RUN bun install --production
COPY backend/src ./src
COPY shared/rewind-model.ts /app/shared/rewind-model.ts
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
USER bun
CMD ["bun", "src/index.ts"]
