# 🌐 Kubernetes Networking - Complete Guide

## ⚠️ CRITICAL ISSUES FOUND (Code Audit Results)

After auditing all service code, **3 major issues** were discovered:

### 🚨 Issue #1: Frontend Nginx Config is INCORRECT

**File**: `frontend/conf/nginx.conf`

❌ **Current (WRONG)**:

```nginx
location /api/login {
  proxy_pass http://users-service.default/login;
}
```

✅ **Should Be**:

```nginx
location /api/login {
  proxy_pass http://users-service/login;
}
```

**Why**: Kubernetes DNS in same namespace doesn't need `.default` suffix.

---

### 🚨 Issue #2: Users & Tasks Don't Need LoadBalancer

**Current**: Both exposed as LoadBalancer  
**Problem**: Waste of cloud resources + security risk  
**Reason**: Frontend proxies ALL traffic to them internally

✅ **Fix**: Change to `ClusterIP` in `kubernetes/users.yaml` and `kubernetes/tasks.yaml`

---

### 🚨 Issue #3: Docker Compose Missing Frontend

**File**: `docker-compose.yaml`

❌ **Current**: Only auth, users, tasks services  
✅ **Need**: Add frontend service for local development

---

## 📊 CORRECT Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        EXTERNAL USERS / INTERNET                         │
└──────────────────────────────────┬───────────────────────────────────────┘
                                   │
                                   │ HTTP/HTTPS
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        KUBERNETES CLUSTER                                │
│                                                                           │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │                     PUBLIC ENTRY POINT                              │ │
│  │                                                                      │ │
│  │    ┌───────────────────────────────────────────────────┐           │ │
│  │    │  frontend-service (LoadBalancer) ← ONLY PUBLIC    │           │ │
│  │    │  External IP: <assigned by cloud>                 │           │ │
│  │    │  Port: 80                                          │           │ │
│  │    └──────────────────────┬─────────────────────────────┘           │ │
│  └───────────────────────────┼──────────────────────────────────────────┘ │
│                              │                                            │
│                              ▼                                            │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │                     FRONTEND POD (Nginx + React)                    │ │
│  │                                                                      │ │
│  │    ┌──────────────────────────────────────────────────┐            │ │
│  │    │  Nginx Reverse Proxy:                            │            │ │
│  │    │  - /api/login  → users-service/login             │            │ │
│  │    │  - /api/signup → users-service/signup            │            │ │
│  │    │  - /api/tasks  → tasks-service/tasks             │            │ │
│  │    │  - /          → React App (static files)         │            │ │
│  │    └──────────────────────────────────────────────────┘            │ │
│  └──────────┬────────────────────────┬────────────────────────────────┘ │
│             │                        │                                   │
│             │ Internal               │ Internal                          │
│             │ ClusterIP              │ ClusterIP                         │
│             ▼                        ▼                                   │
│  ┌──────────────────────┐  ┌──────────────────────┐                    │
│  │  users-service       │  │  tasks-service       │                    │
│  │  Type: ClusterIP     │  │  Type: ClusterIP     │                    │
│  │  Port: 80:8080       │  │  Port: 80:8000       │                    │
│  │  ❌ No External IP   │  │  ❌ No External IP   │                    │
│  └──────────┬───────────┘  └──────────┬───────────┘                    │
│             │                          │                                 │
│             │ HTTP Auth                │ HTTP Auth                       │
│             │ Requests                 │ Requests                        │
│             │                          │                                 │
│             └──────────┬───────────────┘                                 │
│                        │                                                 │
│                        ▼                                                 │
│             ┌──────────────────────┐                                    │
│             │  auth-service        │                                    │
│             │  Type: ClusterIP     │                                    │
│             │  Port: 80:80         │                                    │
│             │  ❌ No External IP   │                                    │
│             └──────────────────────┘                                    │
│                                                                           │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │  SECRETS                                                            │ │
│  │  - mongodb-secret: MONGODB_CONNECTION_URI                          │ │
│  └────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │
                                    │ External MongoDB Connection
                                    ▼
                         ┌────────────────────────┐
                         │  MongoDB Atlas Cloud   │
                         │  (External Database)   │
                         └────────────────────────┘
```

---

## 🔗 Service Communication Details

### 1. Frontend Service (LoadBalancer) - PUBLIC

```yaml
Name: frontend-service
Type: LoadBalancer  # ← ONLY public service
Port: 80 → TargetPort: 80
Selector: app=frontend
```

- **Purpose**: Acts as API Gateway - single entry point for all traffic
- **Access**: External IP from cloud provider
- **Routes**: Proxies `/api/*` to backend services internally
- **Benefits**:
  - ✅ Single public IP (cheaper)
  - ✅ Backend services hidden (more secure)
  - ✅ Centralized routing (easier management)

### 2. Users Service (ClusterIP) - INTERNAL ONLY

```yaml
Name: users-service
Type: ClusterIP  # ← Changed from LoadBalancer!
Port: 80 → TargetPort: 8080
Selector: app=users
```

- **Purpose**: User authentication & management
- **Access**: **Internal only** - accessed via frontend proxy
- **Dependencies**:
  - Auth Service (token generation/validation)
  - MongoDB (user storage)
- **Consumed by**: Frontend Nginx

### 3. Tasks Service (ClusterIP) - INTERNAL ONLY

```yaml
Name: tasks-service
Type: ClusterIP  # ← Changed from LoadBalancer!
Port: 80 → TargetPort: 8000
Selector: app=tasks
```

- **Purpose**: Task CRUD operations
- **Access**: **Internal only** - accessed via frontend proxy
- **Dependencies**: Auth Service (token validation)
- **Consumed by**: Frontend Nginx

### 4. Auth Service (ClusterIP) - INTERNAL ONLY

```yaml
Name: auth-service
Type: ClusterIP
Port: 80 → TargetPort: 80
Selector: app=auth
```

- **Purpose**: JWT token generation & validation
- **Access**: **Internal only**
- **Consumed by**: Users pods, Tasks pods
- **DNS**: `auth-service.default` or `auth-service`

---

## 🔐 Network Security Model

| Service      | Type         | External Access | Internal Access | Why?                                |
| ------------ | ------------ | --------------- | --------------- | ----------------------------------- |
| **Frontend** | LoadBalancer | ✅ Yes          | ✅ Yes          | API Gateway - public entry point    |
| **Users**    | ClusterIP    | ❌ No           | ✅ Yes          | Backend API - accessed via frontend |
| **Tasks**    | ClusterIP    | ❌ No           | ✅ Yes          | Backend API - accessed via frontend |
| **Auth**     | ClusterIP    | ❌ No           | ✅ Yes          | Internal service - never public     |

### 🛡️ Security Benefits:

```
Traditional Approach (❌ Less Secure):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
User → Frontend LoadBalancer
User → Users LoadBalancer (direct access)
User → Tasks LoadBalancer (direct access)

Result: 3 attack surfaces, 3 IPs to manage

Current Approach (✅ More Secure):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
User → Frontend LoadBalancer → Users (internal)
                             → Tasks (internal)

Result: 1 attack surface, 1 IP, backend hidden
```

---

## 🌊 Request Flow Examples

### Example 1: User Login

```
1. User Browser
   ↓ POST http://<FRONTEND_IP>/api/login
   ↓ { email, password }

2. Frontend Service (LoadBalancer)
   ↓ Routes to Frontend Pod

3. Frontend Pod (Nginx)
   ↓ proxy_pass http://users-service/login
   ↓ (Kubernetes DNS resolves to ClusterIP)

4. Users Service → Users Pod
   ↓ Receives { email, password }
   ↓ Checks MongoDB for user

5. Users Pod → Auth Service
   ↓ POST http://auth-service.default/token
   ↓ { password, hashedPassword }

6. Auth Service → Auth Pod
   ↓ Validates password
   ↓ Generates JWT token
   ↓ Returns { token }

7. Users Pod
   ↓ Returns { token, userId } to Frontend

8. Frontend → User Browser
   ↓ { token, userId }
   ✅ User logged in!
```

### Example 2: Create Task

```
1. User Browser
   ↓ POST http://<FRONTEND_IP>/api/tasks
   ↓ Headers: { Authorization: "Bearer <token>" }
   ↓ Body: { title, text }

2. Frontend Service → Frontend Pod (Nginx)
   ↓ proxy_pass http://tasks-service/tasks

3. Tasks Service → Tasks Pod
   ↓ Receives request with token

4. Tasks Pod → Auth Service
   ↓ GET http://auth-service.default/verify-token/<token>

5. Auth Service → Auth Pod
   ↓ Validates JWT token
   ↓ Returns { uid, valid: true }

6. Tasks Pod
   ↓ Creates task in file system
   ↓ Returns { message: "Task stored", createdTask }

7. Frontend → User Browser
   ✅ Task created successfully!
```

---

## 📡 DNS Resolution in Kubernetes

### How Services Find Each Other:

```bash
# Full FQDN format:
<service-name>.<namespace>.svc.cluster.local

# Examples:
auth-service.default.svc.cluster.local
users-service.default.svc.cluster.local

# Short forms (within same namespace):
auth-service.default
auth-service  # ← Most common

# What happens:
# 1. Pod makes request to "auth-service"
# 2. Kubernetes DNS resolves to ClusterIP (e.g., 10.96.45.67)
# 3. Request routed to one of the healthy auth pods
# 4. Service load balances across pods
```

### Code Examples:

**Users Pod calling Auth:**

```javascript
// users-api/controllers/user-actions.js
const AUTH_ADDRESS = process.env.AUTH_ADDRESS; // "auth-service.default"
const response = await axios.get(
  `http://${AUTH_ADDRESS}/hashed-pw/${password}`,
);
```

**Tasks Pod calling Auth:**

```javascript
// tasks-api/tasks-app.js
const AUTH_ADDRESS = process.env.AUTH_ADDRESS; // "auth-service.default"
const response = await axios.get(
  `http://${AUTH_ADDRESS}/verify-token/${token}`,
);
```

**Frontend Nginx proxying to backend:**

```nginx
# frontend/conf/nginx.conf
location /api/login {
  proxy_pass http://users-service/login;  # ← Resolves via DNS
}
```

---

## 🛠️ FIXES NEEDED

### Fix #1: Update Frontend Nginx Config

**File**: `frontend/conf/nginx.conf`

**Current (WRONG)**:

```nginx
server {
  listen 80;

  location /api/login {
    proxy_pass http://users-service.default/login;  # ❌ Wrong!
  }

  location /api/signup {
    proxy_pass http://users-service.default/signup;  # ❌ Wrong!
  }

  location /api/tasks {
    proxy_pass http://tasks-service.default/tasks;  # ❌ Wrong!
  }

  location / {
    root /usr/share/nginx/html;
    index index.html index.htm;
    try_files $uri $uri/ /index.html =404;
  }

  include /etc/nginx/extra-conf.d/*.conf;
}
```

**Corrected**:

```nginx
server {
  listen 80;

  location /api/login {
    proxy_pass http://users-service/login;  # ✅ Correct!
  }

  location /api/signup {
    proxy_pass http://users-service/signup;  # ✅ Correct!
  }

  location /api/tasks {
    proxy_pass http://tasks-service/tasks;  # ✅ Correct!
  }

  location / {
    root /usr/share/nginx/html;
    index index.html index.htm;
    try_files $uri $uri/ /index.html =404;
  }

  include /etc/nginx/extra-conf.d/*.conf;
}
```

---

### Fix #2: Change Users Service to ClusterIP (Optional but Recommended)

**File**: `kubernetes/users.yaml`

**Current**:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: users-service
spec:
  selector:
    app: users
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8080
  type: LoadBalancer # ❌ Expensive & unnecessary
```

**Optimized**:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: users-service
spec:
  selector:
    app: users
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8080
  type: ClusterIP # ✅ Internal only
```

**Benefits**:

- 💰 Save cloud costs (no LoadBalancer needed)
- 🔒 Better security (not exposed to internet)
- 📦 Simpler architecture (fewer IPs to manage)

---

### Fix #3: Change Tasks Service to ClusterIP (Optional but Recommended)

**File**: `kubernetes/tasks.yaml`

**Current**:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: tasks-service
spec:
  selector:
    app: tasks
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8000
  type: LoadBalancer # ❌ Expensive & unnecessary
```

**Optimized**:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: tasks-service
spec:
  selector:
    app: tasks
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8000
  type: ClusterIP # ✅ Internal only
```

---

### Fix #4: Add Frontend to Docker Compose

**File**: `docker-compose.yaml`

**Add this service**:

```yaml
frontend:
  build: ./frontend
  container_name: frontend-service
  ports:
    - '80:80'
  depends_on:
    - users
    - tasks
  networks:
    - app-network
```

---

## 📊 Port Mapping Summary

| Component | Container Port | Service Port | Service Type | External Access  |
| --------- | -------------- | ------------ | ------------ | ---------------- |
| Frontend  | 80             | 80           | LoadBalancer | ✅ Yes (Public)  |
| Users API | 8080           | 80           | ClusterIP    | ❌ No (Internal) |
| Tasks API | 8000           | 80           | ClusterIP    | ❌ No (Internal) |
| Auth API  | 80             | 80           | ClusterIP    | ❌ No (Internal) |

---

## 🧪 Testing Commands

### Test Deployment

```bash
# Get all services
kubectl get svc

# Expected output (after fixes):
# NAME               TYPE           EXTERNAL-IP     PORT(S)
# frontend-service   LoadBalancer   <EXTERNAL-IP>   80:xxxxx/TCP
# users-service      ClusterIP      <CLUSTER-IP>    80/TCP
# tasks-service      ClusterIP      <CLUSTER-IP>    80/TCP
# auth-service       ClusterIP      <CLUSTER-IP>    80/TCP
```

### Test External Access (Only Frontend)

```bash
# Get frontend IP
FRONTEND_IP=$(kubectl get svc frontend-service -o jsonpath='{.status.loadBalancer.ingress[0].ip}')

# Test React app
curl http://$FRONTEND_IP

# Test API endpoints (through frontend)
curl -X POST http://$FRONTEND_IP/api/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test1234"}'
```

### Test Internal DNS Resolution

```bash
# From any pod, test DNS
kubectl exec -it $(kubectl get pod -l app=users -o jsonpath='{.items[0].metadata.name}') -- sh

# Inside pod:
nslookup auth-service
nslookup users-service
nslookup tasks-service

# Test connectivity
curl http://auth-service/
curl http://users-service/
curl http://tasks-service/
```

### Test Service Endpoints

```bash
# Verify all services have healthy pods
kubectl get endpoints

# Should show:
# NAME             ENDPOINTS
# auth-service     10.x.x.x:80
# users-service    10.x.x.x:8080
# tasks-service    10.x.x.x:8000
# frontend-service 10.x.x.x:80
```

---

## 🔧 Troubleshooting

### Frontend can't reach backend services

```bash
# Check if services exist
kubectl get svc users-service tasks-service

# Check DNS from frontend pod
kubectl exec -it $(kubectl get pod -l app=frontend -o jsonpath='{.items[0].metadata.name}') -- sh
nslookup users-service
nslookup tasks-service

# Check nginx logs
kubectl logs -l app=frontend -f
```

### Users/Tasks can't reach auth service

```bash
# Check auth service exists
kubectl get svc auth-service
kubectl get endpoints auth-service

# Check from users pod
kubectl exec -it $(kubectl get pod -l app=users -o jsonpath='{.items[0].metadata.name}') -- sh
nslookup auth-service.default
curl http://auth-service.default/

# Check environment variable
kubectl exec -it $(kubectl get pod -l app=users -o jsonpath='{.items[0].metadata.name}') -- env | grep AUTH_ADDRESS
```

### MongoDB connection issues

```bash
# Check secret exists
kubectl get secret mongodb-secret

# View secret value
kubectl get secret mongodb-secret -o jsonpath='{.data.mongodb-uri}' | base64 -d

# Check users pod logs
kubectl logs -l app=users -f
```

---

## 📚 Key Concepts

### 1. ClusterIP vs LoadBalancer

| Feature         | ClusterIP         | LoadBalancer    |
| --------------- | ----------------- | --------------- |
| External IP     | ❌ No             | ✅ Yes          |
| Internal Access | ✅ Yes            | ✅ Yes          |
| Cost            | Free              | 💰 Costs money  |
| Use Case        | Internal services | Public services |

### 2. Service Discovery

Kubernetes automatically creates DNS records for all services:

- Format: `<service-name>.<namespace>.svc.cluster.local`
- Works automatically - no configuration needed
- Load balances across healthy pods

### 3. API Gateway Pattern

```
Frontend = API Gateway
├── Routes external traffic
├── Proxies to internal services
├── Single point of entry
└── Hides backend complexity
```

### 4. Network Policies (Optional Enhancement)

```yaml
# Restrict who can access auth service
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: auth-policy
spec:
  podSelector:
    matchLabels:
      app: auth
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: users
        - podSelector:
            matchLabels:
              app: tasks
      ports:
        - protocol: TCP
          port: 80
```

---

## 🎯 Summary

### Current State (With Issues):

- ❌ Frontend nginx has wrong DNS format
- ❌ Users/Tasks exposed as LoadBalancer (unnecessary)
- ❌ Missing frontend in docker-compose

### After Fixes:

- ✅ Frontend is the only public service (LoadBalancer)
- ✅ All backend services are internal (ClusterIP)
- ✅ Better security (backend hidden from internet)
- ✅ Lower costs (fewer LoadBalancers)
- ✅ Proper service discovery via Kubernetes DNS

### Action Items:

1. Fix `frontend/conf/nginx.conf` (Critical)
2. Change users/tasks to ClusterIP in `kubernetes/*.yaml` (Recommended)
3. Add frontend to `docker-compose.yaml` (For local dev)
4. Rebuild and redeploy

---

## 📖 Related Documentation

- See `DEPLOYMENT.md` for deployment commands
- See `QUICK_START.md` for quick setup
- See `BUILD_AND_PUSH.md` for container builds
