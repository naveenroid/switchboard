FROM node:20-alpine
WORKDIR /app
COPY seed.mjs simulate-traffic.mjs ./
ENV OUT_DIR=/runtime
CMD ["node", "seed.mjs"]
