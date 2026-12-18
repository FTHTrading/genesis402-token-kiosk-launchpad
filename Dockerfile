FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY . .

ENV HOST=0.0.0.0
ENV PORT=4020
EXPOSE 4020

CMD ["node", "src/server.ts"]
