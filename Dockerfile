# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Optional build-only CA bundle for an HTTPS proxy.
RUN --mount=type=secret,id=build_ca \
    if [ -s /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi && \
    npm ci --ignore-scripts --omit=dev --no-audit --no-fund
# .dockerignore limits the build context. Assemble the runtime tree in one
# pass so copy-based Docker storage drivers don't clone Node for each folder.
COPY . .
RUN npm run build && npm run verify:artifact && \
    mkdir /release && \
    cp -R --parents dist/server package.json LICENSE public/notices.txt server common drizzle \
        scripts/local.mjs scripts/orbit.mjs scripts/stdio.mjs /release/ && \
    chmod -R a+rX /release

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
ENV NODE_ENV=production ORBIT_HOST=0.0.0.0 ORBIT_PORT=4242 ORBIT_DATA=/data
RUN mkdir /data && chown node:node /data && chmod 700 /data
COPY --from=build /release/ ./
USER node
EXPOSE 4242
CMD ["node","server/start.mjs"]
