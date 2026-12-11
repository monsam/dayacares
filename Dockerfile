FROM node:20-slim

WORKDIR /app

# Copy package.json files first (better build caching)
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/package.json
COPY services/vitals-api/package.json services/vitals-api/package.json

RUN npm install

# Now copy the rest of the source code
COPY . .

EXPOSE 3333

CMD ["npm", "run", "start"]