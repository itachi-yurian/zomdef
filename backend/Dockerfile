# Build from the repository root:  docker build -f backend/Dockerfile -t zombie-defense-server .
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev -w shared -w backend
COPY shared shared
COPY backend backend
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
HEALTHCHECK CMD wget -qO- http://localhost:3001/health || exit 1
CMD ["node", "backend/src/server.js"]
