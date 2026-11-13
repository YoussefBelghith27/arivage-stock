# Cloud Run image: builds the React app, then serves it and the API from one Node process (PORT is set by Cloud Run).
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production
CMD ["node", "server/index.js"]
