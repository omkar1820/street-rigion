FROM nginx:1.25-alpine
RUN rm /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/conf.d/game.conf
HEALTHCHECK --interval=30s CMD wget -qO- http://localhost/ || exit 1
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
