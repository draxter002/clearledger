FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY db/schema.prisma db/schema.prisma
RUN npm ci
RUN DATABASE_URL=postgresql://clearledger:build-only@localhost:5432/clearledger npm run db:generate

COPY . .
RUN npm run build --workspace=@clearledger/shared

EXPOSE 3001
CMD ["npm", "run", "dev", "--workspace=@clearledger/api"]
