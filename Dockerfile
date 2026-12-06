# Imagen de la web: instala las dependencias con pnpm, compila la web y el servidor, y los ejecuta con Node. Los datos
# (base de datos, archivos subidos, certificado y .env) van en el volumen local_data.
FROM node:26-slim
WORKDIR /app
RUN npm install -g pnpm
COPY package.json pnpm-workspace.yaml ./
RUN pnpm install
COPY . .
RUN pnpm run build
ENV NODE_ENV=production
VOLUME /app/local_data
EXPOSE 80 443
CMD ["node", "--enable-source-maps", "dist/backend/main.server.mjs"]
