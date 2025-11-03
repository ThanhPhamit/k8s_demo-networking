````markdown
# 🚀 Deployment Guide - k8s_demo-networking

## 📋 Setup

1. Create `.env` file from template:

```bash
cp .env.example .env
```

2. Edit `.env` with your credentials:

```bash
nano .env
```

---

## 🐳 Docker Compose (Local Testing)

Start all services with NGINX Gateway:

```bash
docker-compose --env-file .env up -d --build
```

Services will be available at:

- **NGINX Gateway (API Gateway)**: http://localhost:8888
- **Frontend**: http://localhost:3001
- **Direct Backend Access** (for debugging):
  - Auth API: http://localhost:3000
  - Users API: http://localhost:8080
  - Tasks API: http://localhost:8000
  - MongoDB: localhost:27017

Test NGINX Gateway:

```bash
# Health check
curl http://localhost:8888/health

# Signup
curl -X POST http://localhost:8888/api/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'

# Login
TOKEN=$(curl -s -X POST http://localhost:8888/api/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}' | jq -r .token)

# Get tasks (with auth)
curl http://localhost:8888/api/tasks \
  -H "Authorization: Bearer $TOKEN"

# Check cache
curl -I http://localhost:8888/api/tasks \
  -H "Authorization: Bearer $TOKEN" | grep X-Cache-Status
```

View logs:

```bash
# All services
docker-compose logs -f

# NGINX Gateway only
docker-compose logs -f nginx-gateway

# Check rate limiting logs
docker-compose logs nginx-gateway | grep "limiting"
```

Stop:

```bash
docker-compose down

# Remove volumes (clean slate)
docker-compose down -v
```

---

## ☸️ Kubernetes

### Deploy with Ingress and NGINX Gateway

**Step 1: Install AWS Load Balancer Controller**

```bash
# Prerequisites: Make sure you have IAM roles set up for AWS Load Balancer Controller
# Follow: https://kubernetes-sigs.github.io/aws-load-balancer-controller/latest/deploy/installation/

# Add EKS chart repository
helm repo add eks https://aws.github.io/eks-charts
helm repo update

# Install AWS Load Balancer Controller
helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
  -n kube-system \
  --set clusterName=<your-cluster-name> \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller

# Check AWS Load Balancer Controller status
kubectl get deployment -n kube-system aws-load-balancer-controller
kubectl get pods -n kube-system -l app.kubernetes.io/name=aws-load-balancer-controller
```

**Note:** If AWS Load Balancer Controller is already installed, skip Step 1.

**Step 2: Build and push backend images** (Optional - if you modified backend code)

```bash
# Tasks API (if you modified code to read X-User-Id headers)
cd tasks-api
docker build -t public.ecr.aws/phamvanthanh/kub-demo-tasks:latest .
docker push public.ecr.aws/phamvanthanh/kub-demo-tasks:latest

# Users API (if you modified getLogs function)
cd ../users-api
docker build -t public.ecr.aws/phamvanthanh/kub-demo-users:latest .
docker push public.ecr.aws/phamvanthanh/kub-demo-users:latest
```

**Note:** NGINX Gateway không cần build image vì dùng `nginx:1.25-alpine` official image. Tất cả config được mount từ ConfigMap.

**Step 3: Deploy all services**

```bash
# Export environment variables from .env file
export $(cat .env | grep -v '^#' | xargs)

# Deploy EBS StorageClass first (infrastructure layer)
kubectl apply -f kubernetes/storage-class.yaml

# Deploy MongoDB with EBS storage
# This will create PVC and MongoDB deployment
envsubst < kubernetes/mongo.yaml | kubectl apply -f -

# Wait for PVC to be bound and MongoDB to be ready
kubectl get pvc mongo-pvc -w
kubectl wait --for=condition=ready pod -l app=mongo --timeout=180s

# Deploy application services
envsubst < kubernetes/auth.yaml | kubectl apply -f -
envsubst < kubernetes/users.yaml | kubectl apply -f -
envsubst < kubernetes/tasks.yaml | kubectl apply -f -
envsubst < kubernetes/frontend.yaml | kubectl apply -f -

# Deploy NGINX Gateway (API Gateway layer)
kubectl apply -f kubernetes/nginx-gateway.yaml

# Wait for NGINX Gateway to be ready
kubectl wait --for=condition=ready pod -l app=nginx-gateway --timeout=120s

# Deploy Ingress (routes /api to NGINX Gateway, / to frontend)
kubectl apply -f kubernetes/ingress.yaml
```

**Step 4: Get Ingress URL**

```bash
# Wait for ALB to be provisioned (may take 2-3 minutes)
kubectl get ingress app-ingress -w

# Get ALB DNS name
kubectl get ingress app-ingress
```

**Step 5: Access application**

```bash
# Get the ALB DNS hostname
ALB_URL=$(kubectl get ingress app-ingress -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
echo "Application URL: http://$ALB_URL"

# Wait for ALB to be fully ready, then test endpoints
# Frontend (static files)
curl http://$ALB_URL/

# NGINX Gateway health check
curl http://$ALB_URL/api/health

# Test authentication flow
# Signup
curl -X POST http://$ALB_URL/api/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'

# Login (get token)
TOKEN=$(curl -s -X POST http://$ALB_URL/api/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}' | jq -r .token)

# Get tasks (requires authentication)
curl http://$ALB_URL/api/tasks \
  -H "Authorization: Bearer $TOKEN"

# Check cache status (should see X-Cache-Status header)
curl -I http://$ALB_URL/api/tasks \
  -H "Authorization: Bearer $TOKEN" | grep X-Cache-Status

# Create task (bypasses cache)
curl -X POST http://$ALB_URL/api/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Test Task","text":"Created via NGINX Gateway"}'

# View logs (requires authentication)
curl http://$ALB_URL/api/logs?limit=20 \
  -H "Authorization: Bearer $TOKEN"
```

---

## 🔧 Management Commands

Check status:

```bash
kubectl get pods
kubectl get svc
kubectl get ingress  # Only if using Ingress
```

View logs:

```bash
kubectl logs -l app=users -f
```

Delete all services:

```bash
kubectl delete -f kubernetes/ingress.yaml
kubectl delete -f kubernetes/nginx-gateway.yaml
kubectl delete -f kubernetes/frontend.yaml
kubectl delete -f kubernetes/tasks.yaml
kubectl delete -f kubernetes/users.yaml
kubectl delete -f kubernetes/auth.yaml
kubectl delete -f kubernetes/mongo.yaml
```

Delete AWS Load Balancer Controller (if needed):

```bash
helm uninstall aws-load-balancer-controller -n kube-system
```

Or delete by resource type:

```bash
kubectl delete ingress app-ingress  # If using Ingress
kubectl delete deployment nginx-gateway auth-deployment users-deployment tasks-deployment frontend-deployment mongo-deployment
kubectl delete service nginx-gateway-service auth-service users-service tasks-service frontend-service mongo-service
kubectl delete hpa nginx-gateway-hpa
kubectl delete configmap nginx-gateway-config
kubectl delete secret mongo-secret
kubectl delete pvc mongo-pvc
kubectl delete storageclass ebs-sc
```

Rollout deployment updates:

```bash
kubectl rollout restart deployment/nginx-gateway
kubectl rollout restart deployment/mongo-deployment
kubectl rollout restart deployment/auth-deployment
kubectl rollout restart deployment/users-deployment
kubectl rollout restart deployment/tasks-deployment
kubectl rollout restart deployment/frontend-deployment
```

Check rollout status:

```bash
kubectl rollout status deployment/nginx-gateway
kubectl rollout status deployment/mongo-deployment
kubectl rollout status deployment/auth-deployment
kubectl rollout status deployment/users-deployment
kubectl rollout status deployment/tasks-deployment
kubectl rollout status deployment/frontend-deployment
```

View rollout history:

```bash
kubectl rollout history deployment/users-deployment
kubectl rollout undo deployment/users-deployment
```

---

## 🐛 Troubleshooting

Check MongoDB connection:

```bash
# Check users-api logs
kubectl logs -l app=users --tail=50

# Check MongoDB logs
kubectl logs -l app=mongo --tail=50

# Check if MongoDB is running
kubectl get pods -l app=mongo

# Connect to MongoDB shell
kubectl exec -it deployment/mongo-deployment -- mongosh -u admin -p password123 --authenticationDatabase admin
```

View secret:

```bash
kubectl get secret mongodb-secret -o jsonpath='{.data.mongodb-uri}' | base64 -d
```

Test MongoDB connectivity:

```bash
# Port-forward MongoDB service
kubectl port-forward svc/mongo-service 27017:27017

# In another terminal, test connection
mongosh "mongodb://admin:password123@localhost:27017/usersdb?authSource=admin"
```

Check Ingress and NGINX Gateway status:

```bash
# View Ingress details
kubectl describe ingress app-ingress

# Check AWS Load Balancer Controller logs
kubectl logs -n kube-system deployment/aws-load-balancer-controller --tail=50

# Check if AWS Load Balancer Controller is running
kubectl get pods -n kube-system -l app.kubernetes.io/name=aws-load-balancer-controller

# Check NGINX Gateway pods and logs
kubectl get pods -l app=nginx-gateway
kubectl logs -l app=nginx-gateway --tail=50 -f

# Check NGINX Gateway HPA status
kubectl get hpa nginx-gateway-hpa

# Check NGINX Gateway ConfigMap
kubectl get configmap nginx-gateway-config

# Test individual services (port-forward)
kubectl port-forward svc/nginx-gateway-service 8080:80
kubectl port-forward svc/frontend-service 8081:80
kubectl port-forward svc/users-service 8082:80
kubectl port-forward svc/tasks-service 8083:80
```

Common Issues:

**1. Ingress not getting ALB DNS:**

```bash
# Check ALB provisioning (may take 2-3 minutes)
kubectl get ingress app-ingress -w

# Check events
kubectl describe ingress app-ingress

# Check AWS Load Balancer Controller logs
kubectl logs -n kube-system deployment/aws-load-balancer-controller
```

**2. 404 errors on API calls:**

```bash
# Check Ingress rules
kubectl get ingress app-ingress -o yaml

# Verify service endpoints
kubectl get endpoints
```

**3. Backend services not reachable:**

```bash
# Check if pods are running
kubectl get pods

# Check service selectors match pod labels
kubectl get svc users-service -o yaml
kubectl get pods -l app=users
```

**4. NGINX Gateway issues:**

```bash
# Check NGINX Gateway pods status
kubectl get pods -l app=nginx-gateway

# View NGINX Gateway logs for errors
kubectl logs -l app=nginx-gateway --tail=100

# Check if NGINX Gateway can reach backend services
kubectl exec -it deployment/nginx-gateway -- curl http://auth-service/verify
kubectl exec -it deployment/nginx-gateway -- curl http://users-service/api/logs
kubectl exec -it deployment/nginx-gateway -- curl http://tasks-service/api/tasks

# Check NGINX configuration
kubectl exec -it deployment/nginx-gateway -- nginx -t

# Verify ConfigMap is mounted correctly
kubectl describe pod -l app=nginx-gateway | grep -A 5 Mounts

# Check HPA scaling
kubectl describe hpa nginx-gateway-hpa
```

**5. Rate limiting too aggressive:**

```bash
# Check NGINX Gateway logs for rate limit messages
kubectl logs -l app=nginx-gateway | grep "limiting requests"

# Test rate limits
for i in {1..15}; do
  curl -X POST http://$ALB_URL/api/login \
    -H "Content-Type: application/json" \
    -d '{"email":"test@test.com","password":"test123"}' &
done
wait
# Some requests should return 503 (rate limited)
```

**6. Cache not working:**

```bash
# Check if cache directory exists
kubectl exec -it deployment/nginx-gateway -- ls -la /var/cache/nginx/api_cache

# Check cache hits/misses in logs
kubectl logs -l app=nginx-gateway | grep "X-Cache-Status"

# Test cache with multiple requests
for i in {1..3}; do
  curl -I http://$ALB_URL/api/tasks \
    -H "Authorization: Bearer $TOKEN" | grep X-Cache-Status
  sleep 1
done
# First should be MISS, subsequent should be HIT
```

---

## 📊 NGINX Gateway Features

The NGINX Gateway acts as an API Gateway layer providing:

### 🔐 Centralized Authentication

- All `/api` requests go through NGINX Gateway
- NGINX calls `auth-service` to verify tokens
- Sets `X-User-Id` and `X-User-Email` headers for backend services
- Backend services no longer need to verify tokens

### ⚡ Rate Limiting

- **Auth endpoints** (`/api/login`, `/api/signup`): 10 requests/second
- **API endpoints** (`/api/tasks`, `/api/logs`): 50 requests/second
- **General**: 100 requests/second
- Burst buffer allows temporary traffic spikes

### 💾 Response Caching

- **GET** requests cached for 1 minute
- Cache key includes user ID (per-user cache isolation)
- **POST/PUT/DELETE** requests bypass cache
- Stale cache served on backend errors

### 📝 Detailed Logging

- Request timing metrics:
  - `rt`: Total request time
  - `uct`: Upstream connect time
  - `uht`: Upstream header time
  - `urt`: Upstream response time
- `X-Cache-Status` header in responses

### 🔄 High Availability

- 3 replicas by default
- Horizontal Pod Autoscaler: scales 3-10 pods based on CPU (70% threshold)
- Keepalive connections to backend services
- Health checks on `/health` endpoint

### 📈 Monitoring Commands

```bash
# View real-time logs with timing
kubectl logs -l app=nginx-gateway --tail=100 -f

# Check performance metrics
kubectl logs -l app=nginx-gateway | grep "rt=" | tail -20

# Monitor HPA scaling
kubectl get hpa nginx-gateway-hpa -w

# Check resource usage
kubectl top pods -l app=nginx-gateway

# View cache statistics
kubectl exec -it deployment/nginx-gateway -- find /var/cache/nginx/api_cache -type f | wc -l
```

For detailed NGINX Gateway documentation, see `NGINX_GATEWAY_GUIDE.md`.

---

## � Files Structure

- `.env.example` - Template (commit to git)
- `.env` - Your credentials (DO NOT commit)
- `kubernetes/*.yaml` - With `${VARIABLES}` (commit to git)
- `docker-compose.yaml` - With `${VARIABLES}` (commit to git)
````
