FROM node:20
WORKDIR /app
COPY . .
RUN npm ci && \
    npm run build
# a comment is not an instruction
RUN --mount=type=cache,target=/root/.npm npm test
ENTRYPOINT ["node", "dist/server.js"]
CMD ./scripts/start.sh --port 8080
RUN addgroup app && \
    # a comment inside a continued RUN is Docker's to drop
    adduser -G app app
HEALTHCHECK --interval=30s CMD wget -q --spider http://127.0.0.1:8080/health || exit 1
