# ── Stage 1: Install dependencies ────────────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app

# Install libc compat for Alpine + native modules
RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json* ./
RUN npm ci


# ── Stage 2: Build ────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
# Force a fresh builder layer when the admin list payload changes.
ARG ADMIN_LIST_BUILD=admin-image-v2-20260809
RUN echo $ADMIN_LIST_BUILD
COPY . .

# Disable Next.js telemetry during build
ENV NEXT_TELEMETRY_DISABLED=1

# Public values are compiled into browser bundles. Never pass server secrets as ARG.
ARG NEXT_PUBLIC_SUPABASE_URL=https://iuqettindwhdhrxdfpip.supabase.co
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_gV0AiwezNsTcAGHXqIxwPg_7oKW_lQb
ARG NEXT_PUBLIC_APP_URL=https://xn--oi2bm5bw2c73c.com
ARG NEXT_PUBLIC_TOSS_CLIENT_KEY=
ARG NEXT_PUBLIC_ENABLE_TOSS_PAYMENTS=false
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_TOSS_CLIENT_KEY=$NEXT_PUBLIC_TOSS_CLIENT_KEY \
    NEXT_PUBLIC_ENABLE_TOSS_PAYMENTS=$NEXT_PUBLIC_ENABLE_TOSS_PAYMENTS

RUN npm run build


# ── Stage 3: Production runner ────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Non-root user for security
RUN addgroup --system --gid 1001 nodejs \
 && adduser  --system --uid 1001 nextjs

# Copy only the standalone bundle and the static assets it needs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/public/product-images ./public/product-images
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

# Cloud Run injects PORT (default 8080); Next.js standalone server reads it
EXPOSE 8080
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

CMD ["node", "server.js"]
