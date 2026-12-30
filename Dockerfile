FROM node:24-bookworm-slim
WORKDIR /app
ENV TZ=America/Sao_Paulo
COPY --chown=node:node package.json serve.mjs ./
COPY --chown=node:node server ./server
COPY --chown=node:node dist ./dist
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node", "serve.mjs"]
