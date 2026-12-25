FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning \
    DATENBANK_PFAD=/daten/wetter.db \
    FIREBASE_DATEI=/daten/firebase.json

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src

# Der Prozess läuft ohne Root-Rechte und darf nur /daten beschreiben.
RUN mkdir /daten && chown node:node /daten
USER node
VOLUME /daten
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO /dev/null http://127.0.0.1:3000/health || exit 1

CMD ["node", "src/server.ts"]
