FROM nginx:1.25-alpine

# Install curl for healthcheck
RUN apk add --no-cache curl

# Create cache directory
RUN mkdir -p /var/cache/nginx/api_cache && \
    chown -R nginx:nginx /var/cache/nginx

# Copy nginx configuration
COPY nginx.conf /etc/nginx/nginx.conf
COPY conf.d/ /etc/nginx/conf.d/

# Expose port
EXPOSE 80

# Healthcheck
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost/health || exit 1

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
