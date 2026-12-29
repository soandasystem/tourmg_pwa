# Etapa 1: Construcción (Build)
FROM node:22-alpine AS build

WORKDIR /app

# Copiar archivos de dependencias e instalar de forma reproducible
COPY package*.json ./
RUN npm ci

# Copiar el código fuente del proyecto
COPY . .

# Variables de entorno recibidas en tiempo de build (ej. desde Render)
ARG VITE_API_BASE_URL
ARG VITE_RENDER
ARG VITE_DGOCEAN
ARG VITE_FRURL
ARG VITE_S3URL
ARG VITE_HASH_KEY
ARG VITE_SECRET_KEY

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_RENDER=$VITE_RENDER
ENV VITE_DGOCEAN=$VITE_DGOCEAN
ENV VITE_FRURL=$VITE_FRURL
ENV VITE_S3URL=$VITE_S3URL
ENV VITE_HASH_KEY=$VITE_HASH_KEY
ENV VITE_SECRET_KEY=$VITE_SECRET_KEY

# Construir la aplicación estática (SvelteKit adapter-static genera /app/dist)
RUN npm run build

# Etapa 2: Servidor web de producción (Nginx)
FROM nginx:alpine

# Copiar los archivos compilados a Nginx
COPY --from=build /app/dist /usr/share/nginx/html

# Configuración SPA (redirige rutas como /login o /campo a index.html)
COPY default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
