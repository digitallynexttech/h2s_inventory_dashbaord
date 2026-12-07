FROM node:24-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

ENV NODE_ENV=production PORT=5051 H2S_DATA_DIR=/app/var
VOLUME ["/app/var"]
EXPOSE 5051
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
