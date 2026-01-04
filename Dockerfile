FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# Copy application files
COPY server.js ./
COPY public ./public/

# Cloud Run uses PORT env variable (defaults to 8080)
ENV PORT=8080

EXPOSE 8080

CMD ["node", "server.js"]
