# 🏗️ Kubernetes Network Architecture Guide

> Complete network architecture documentation for the k8s_demo-networking microservices application deployed on AWS EKS with ALB Ingress and NGINX API Gateway.

---

## 📋 Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Network Topology](#network-topology)
3. [Traffic Flow](#traffic-flow)
4. [Service Communication](#service-communication)
5. [Load Balancing Strategy](#load-balancing-strategy)
6. [Security Model](#security-model)
7. [DNS and Service Discovery](#dns-and-service-discovery)
8. [Storage Architecture](#storage-architecture)
9. [Scalability Design](#scalability-design)
10. [Network Policies](#network-policies)

---

## 🎯 Architecture Overview

### System Components

This application follows a **microservices architecture** with the following components:

```
┌────────────────────────────────────────────────────────────────┐
│                         AWS Cloud                              │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │                    EKS Cluster                           │ │
│  │                                                          │ │
│  │  ┌─────────────┐      ┌──────────────┐                 │ │
│  │  │   Frontend  │      │  NGINX       │                 │ │
│  │  │   (React)   │◄─────┤  Gateway     │                 │ │
│  │  └─────────────┘      │  (API GW)    │                 │ │
│  │                       └──────┬───────┘                 │ │
│  │                              │                          │ │
│  │       ┌──────────────────────┼──────────────────┐      │ │
│  │       │                      │                  │      │ │
│  │  ┌────▼─────┐         ┌─────▼──────┐    ┌─────▼────┐ │ │
│  │  │  Auth    │         │   Users    │    │  Tasks   │ │ │
│  │  │  Service │         │   Service  │    │  Service │ │ │
│  │  └──────────┘         └────────────┘    └──────────┘ │ │
│  │                              │                  │      │ │
│  │                       ┌──────▼──────────────────▼──┐  │ │
│  │                       │      MongoDB              │  │ │
│  │                       │   (EBS Volume)            │  │ │
│  │                       └───────────────────────────┘  │ │
│  └──────────────────────────────────────────────────────┘ │
│                                                            │
│  ┌──────────────────────────────────────────────────────┐ │
│  │  Application Load Balancer (ALB)                     │ │
│  │  • External facing                                   │ │
│  │  • Routes /api → NGINX Gateway                      │ │
│  │  • Routes / → Frontend                              │ │
│  └──────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────┘
                            │
                            │ HTTPS
                            │
                    ┌───────▼────────┐
                    │   Internet     │
                    │   Users        │
                    └────────────────┘
```

### Architecture Principles

| Principle                  | Implementation                                          |
| -------------------------- | ------------------------------------------------------- |
| **Microservices**          | Loosely coupled services (auth, users, tasks, frontend) |
| **API Gateway Pattern**    | NGINX Gateway for centralized auth & routing            |
| **Service Mesh Lite**      | NGINX handles rate limiting, caching, auth              |
| **External Load Balancer** | AWS ALB for L7 routing                                  |
| **Service Discovery**      | Kubernetes ClusterIP services + DNS                     |
| **Horizontal Scaling**     | HPA for auto-scaling pods                               |
| **Stateless Design**       | All services stateless (except MongoDB)                 |

---

## 🌐 Network Topology

### AWS VPC Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         VPC (EKS)                               │
│                    CIDR: 192.168.0.0/16                         │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Availability Zone: ap-southeast-1a                      │  │
│  │                                                          │  │
│  │  ┌────────────────────────┐  ┌────────────────────────┐ │  │
│  │  │  Public Subnet         │  │  Private Subnet        │ │  │
│  │  │  192.168.0.0/24        │  │  192.168.64.0/19       │ │  │
│  │  │                        │  │                        │ │  │
│  │  │  ┌──────────────────┐  │  │  ┌──────────────────┐ │ │  │
│  │  │  │  ALB             │  │  │  │  EKS Worker      │ │ │  │
│  │  │  │  (Internet-      │  │  │  │  Nodes           │ │ │  │
│  │  │  │   facing)        │  │  │  │                  │ │ │  │
│  │  │  └──────────────────┘  │  │  └──────────────────┘ │ │  │
│  │  └────────────────────────┘  └────────────────────────┘ │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Availability Zone: ap-southeast-1b                      │  │
│  │                                                          │  │
│  │  ┌────────────────────────┐  ┌────────────────────────┐ │  │
│  │  │  Public Subnet         │  │  Private Subnet        │ │  │
│  │  │  192.168.1.0/24        │  │  192.168.96.0/19       │ │  │
│  │  │                        │  │                        │ │  │
│  │  │  ┌──────────────────┐  │  │  ┌──────────────────┐ │ │  │
│  │  │  │  ALB             │  │  │  │  EKS Worker      │ │ │  │
│  │  │  │  (for HA)        │  │  │  │  Nodes           │ │ │  │
│  │  │  └──────────────────┘  │  │  └──────────────────┘ │ │  │
│  │  └────────────────────────┘  └────────────────────────┘ │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Internet Gateway (IGW)                                  │  │
│  └──────────────────────────────────────────────────────────┘  │
│                              │                                  │
└──────────────────────────────┼──────────────────────────────────┘
                               │
                               ▼
                          Internet
```

### Network Segmentation

| Layer               | CIDR                             | Purpose                  | Access          |
| ------------------- | -------------------------------- | ------------------------ | --------------- |
| **Public Subnets**  | 192.168.0.0/24, 192.168.1.0/24   | ALB, NAT Gateway         | Internet-facing |
| **Private Subnets** | 192.168.64.0/19, 192.168.96.0/19 | EKS worker nodes, pods   | Private only    |
| **Pod Network**     | Dynamic (CNI)                    | Pod-to-pod communication | Internal        |

### CNI (Container Network Interface)

- **Plugin:** AWS VPC CNI
- **Pod IPs:** Allocated from VPC subnet CIDR
- **IP Address Management:** ENI-based (Elastic Network Interface)
- **Network Mode:** VPC-native (pods get real VPC IPs)

**Benefits:**

- ✅ Pods can communicate directly with other AWS services
- ✅ Security groups can be applied at pod level
- ✅ No overlay network overhead
- ✅ Native VPC routing

---

## 🚦 Traffic Flow

### External User Request Flow

```
1. User Request
   │
   ├─► https://alb-dns.amazonaws.com/
   │   (Frontend - React App)
   │
   └─► https://alb-dns.amazonaws.com/api/*
       (API Requests)

2. AWS Application Load Balancer (ALB)
   ├─ Listener: Port 80 (HTTP)
   ├─ SSL Termination (if configured)
   ├─ Path-based routing:
   │  ├─ / → frontend-service (ClusterIP)
   │  └─ /api/* → nginx-gateway-service (ClusterIP)

3. Ingress Rules (kubernetes.io/ingress.class: alb)
   ├─ Host: * (all)
   ├─ Path: / → frontend-service:3000
   └─ Path: /api → nginx-gateway-service:80

4. NGINX Gateway (API Gateway Layer)
   ├─ Health Check: /health
   ├─ Public Endpoints (no auth):
   │  ├─ POST /api/login → users-service:80
   │  └─ POST /api/signup → users-service:80
   ├─ Protected Endpoints (auth required):
   │  ├─ GET /api/logs → auth_request → users-service:80
   │  └─ GET/POST /api/tasks → auth_request → tasks-service:80
   └─ Internal Auth:
       └─ /auth (internal) → auth-service:80/verify-token/{token}

5. Backend Services (ClusterIP)
   ├─ auth-service:80 → auth-api pod (port 3000)
   ├─ users-service:80 → users-api pod (port 8080)
   └─ tasks-service:80 → tasks-api pod (port 8000)

6. Database Layer
   └─ mongo-service:27017 → mongodb pod (port 27017)
      └─ Persistent Volume: EBS (4Gi)
```

### Detailed Request Flow Example

**Scenario:** User creates a new task

```
┌─────────┐
│ Browser │ POST /api/tasks { "text": "Buy milk" }
└────┬────┘ Authorization: Bearer <token>
     │
     │ 1. HTTPS Request
     ▼
┌────────────────────────┐
│ ALB (Internet-facing)  │
│ Port 80                │
└────┬───────────────────┘
     │ 2. Route to /api → nginx-gateway-service
     ▼
┌────────────────────────┐
│ NGINX Gateway Pod      │
│ (nginx:1.25-alpine)    │
│                        │
│ Step 1: Rate Limiting  │
│  └─ Check: 50 req/s OK │
│                        │
│ Step 2: Auth Request   │
│  ├─ Extract Bearer     │
│  ├─ Call auth-service  │
│  │   /verify-token/... │
│  └─ Get X-User-Id,     │
│      X-User-Email      │
└────┬───────────────────┘
     │ 3. Forward with headers:
     │    X-User-Id: u123
     │    X-User-Email: user@example.com
     ▼
┌────────────────────────┐
│ tasks-service:80       │
│ (ClusterIP)            │
└────┬───────────────────┘
     │ 4. Route to tasks-api pod
     ▼
┌────────────────────────┐
│ tasks-api Pod          │
│ Port 8000              │
│                        │
│ 1. Read X-User-Id      │
│ 2. Create task:        │
│    {                   │
│      text: "Buy milk", │
│      userId: "u123",   │
│      createdBy: "user@"│
│    }                   │
└────┬───────────────────┘
     │ 5. Save to MongoDB
     ▼
┌────────────────────────┐
│ mongo-service:27017    │
│ (ClusterIP)            │
└────┬───────────────────┘
     │ 6. Route to mongodb pod
     ▼
┌────────────────────────┐
│ MongoDB Pod            │
│ Port 27017             │
│ Volume: EBS 4Gi        │
│                        │
│ db.tasks.insertOne()   │
└────┬───────────────────┘
     │ 7. Return success
     ▼
[Response flows back through the chain]
```

---

## 🔄 Service Communication

### Service Types & Purposes

| Service Name              | Type      | Port  | Target Port | Purpose                       |
| ------------------------- | --------- | ----- | ----------- | ----------------------------- |
| **nginx-gateway-service** | ClusterIP | 80    | 80          | API Gateway, auth enforcement |
| **auth-service**          | ClusterIP | 80    | 3000        | JWT token verification        |
| **users-service**         | ClusterIP | 80    | 8080        | User management, login/signup |
| **tasks-service**         | ClusterIP | 80    | 8000        | Task CRUD operations          |
| **frontend-service**      | ClusterIP | 3000  | 3000        | React SPA static files        |
| **mongo-service**         | ClusterIP | 27017 | 27017       | MongoDB database              |

### ClusterIP vs NodePort vs LoadBalancer

**Why ClusterIP for all services?**

```yaml
# All internal services use ClusterIP
spec:
  type: ClusterIP
  selector:
    app: service-name
```

**Rationale:**

- ✅ **Security:** Services not exposed outside cluster
- ✅ **Single Entry Point:** ALB is the only external access
- ✅ **Cost Effective:** No additional load balancers needed
- ✅ **Centralized Control:** All traffic goes through NGINX Gateway
- ✅ **Service Discovery:** Kubernetes DNS resolves service names

### Service Discovery via DNS

Kubernetes automatically creates DNS records for services:

```
<service-name>.<namespace>.svc.cluster.local
```

**Examples:**

```bash
# From any pod in the cluster:

# Full FQDN
curl http://auth-service.default.svc.cluster.local:80

# Short form (same namespace)
curl http://auth-service:80

# MongoDB connection string
mongodb://mongo-service:27017/mydb
```

**DNS Resolution Flow:**

```
1. Pod makes request: http://users-service:80
2. CoreDNS (kube-dns) resolves: users-service.default.svc.cluster.local
3. Returns ClusterIP: 10.100.123.45
4. Traffic routed via kube-proxy (iptables/IPVS)
5. Load balanced to one of the pods
```

### Inter-Service Communication Patterns

#### Pattern 1: Direct Service-to-Service

```
tasks-api → mongo-service → mongodb pod
```

**Configuration:**

```javascript
// tasks-api connection
mongoose.connect('mongodb://mongo-service:27017/tasksdb');
```

#### Pattern 2: Gateway-Mediated

```
NGINX Gateway → auth-service (auth_request)
              → users-service (proxy_pass)
              → tasks-service (proxy_pass)
```

**Configuration:**

```nginx
# NGINX auth subrequest
location = /auth {
    internal;
    proxy_pass http://auth-service:80/verify-token/$token;
}

location /api/tasks {
    auth_request /auth;
    proxy_pass http://tasks-service:80;
}
```

#### Pattern 3: User Authentication Flow

```
1. User → ALB → NGINX → users-service (login)
2. users-service → auth-service (get token)
3. auth-service creates JWT and returns
4. Client stores token
5. Subsequent requests include token in header
6. NGINX → auth-service (verify token)
7. If valid, NGINX adds X-User-Id, X-User-Email headers
8. Forward to backend service
```

---

## ⚖️ Load Balancing Strategy

### Layer 7 (Application) - AWS ALB

**Configuration:**

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: app-ingress
  annotations:
    kubernetes.io/ingress.class: alb
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
spec:
  rules:
    - http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: nginx-gateway-service
                port:
                  number: 80
          - path: /
            pathType: Prefix
            backend:
              service:
                name: frontend-service
                port:
                  number: 3000
```

**Features:**

- **Path-based routing:** `/` → frontend, `/api` → gateway
- **Health checks:** Monitors pod health
- **Cross-AZ load balancing:** Distributes across availability zones
- **Connection draining:** Gracefully removes unhealthy targets
- **Stickiness:** (Optional) Session affinity via cookies

### Layer 4 (Transport) - kube-proxy

**How it works:**

```
ClusterIP Service
       │
       ├─ kube-proxy creates iptables/IPVS rules
       │
       ├─ Pod 1 (192.168.1.10:8000)  ─┐
       ├─ Pod 2 (192.168.1.11:8000)  ├─ Round-robin
       └─ Pod 3 (192.168.1.12:8000)  ─┘
```

**Load Balancing Algorithm:** Round-robin (default)

### NGINX Upstream Load Balancing

**Configuration:**

```nginx
upstream auth_backend {
    server auth-service:80;
    keepalive 32;  # Connection pooling
}

upstream users_backend {
    server users-service:80;
    keepalive 32;
}

upstream tasks_backend {
    server tasks-service:80;
    keepalive 32;
}
```

**Features:**

- **Keepalive connections:** Reuses TCP connections
- **Upstream health checks:** Passive (based on response)
- **Failover:** Automatically retries failed upstreams
- **Load distribution:** Service-level (kube-proxy handles pod-level)

### Horizontal Pod Autoscaler (HPA)

**Auto-scaling based on metrics:**

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: nginx-gateway-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: nginx-gateway
  minReplicas: 3
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

**Scaling Decision Flow:**

```
1. Metrics Server collects CPU/Memory usage
2. HPA checks every 15 seconds (default)
3. If CPU > 70% for 3 minutes → Scale UP
4. If CPU < 35% for 5 minutes → Scale DOWN
5. New pods created/deleted
6. ALB and kube-proxy automatically discover new pods
7. Traffic distributed to new pods
```

---

## 🔒 Security Model

### Network Security Layers

```
┌─────────────────────────────────────────────────────────────┐
│ Layer 1: AWS Security Groups (Firewall)                    │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • ALB SG: Allow 80/443 from 0.0.0.0/0                  │ │
│ │ • Node SG: Allow traffic from ALB SG                   │ │
│ │ • Pod SG: Allow traffic within cluster                 │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 2: Kubernetes Network Policies (L3/L4)               │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • Namespace isolation                                   │ │
│ │ • Pod-to-pod communication rules                       │ │
│ │ • Ingress/Egress traffic control                       │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 3: NGINX API Gateway (L7 Application)                │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • JWT token verification (auth_request)                │ │
│ │ • Rate limiting (10-100 req/s)                         │ │
│ │ • Request validation                                    │ │
│ │ • Header injection (X-User-Id, X-User-Email)          │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 4: Application Security (Business Logic)             │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • JWT signing/verification                              │ │
│ │ • Password hashing (bcrypt)                            │ │
│ │ • Input validation                                      │ │
│ │ • Authorization checks                                  │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

### Authentication & Authorization Flow

```
┌──────────────────────────────────────────────────────────────┐
│                  Authentication Flow                         │
└──────────────────────────────────────────────────────────────┘

1. Login Request
   POST /api/login
   { email, password }

2. users-service validates credentials
   ├─ Check email exists in MongoDB
   ├─ bcrypt.compare(password, hashedPassword)
   └─ If valid, continue

3. users-service → auth-service
   POST /token
   { userId, email, hashedPassword }

4. auth-service creates JWT
   jwt.sign({ userId, email }, TOKEN_KEY, { expiresIn: '1h' })

5. Return token to client
   { token: "eyJhbGc..." }

┌──────────────────────────────────────────────────────────────┐
│                  Authorization Flow                          │
└──────────────────────────────────────────────────────────────┘

1. Protected Request
   GET /api/tasks
   Authorization: Bearer eyJhbGc...

2. NGINX Gateway
   ├─ Extract token from Authorization header
   ├─ Internal subrequest to auth-service
   │  GET /verify-token/{token}
   └─ Wait for response

3. auth-service verifies JWT
   ├─ jwt.verify(token, TOKEN_KEY)
   ├─ If valid: Return 200 + X-User-Id, X-User-Email headers
   └─ If invalid: Return 401

4. NGINX Gateway Decision
   ├─ If 200: Forward to backend with user headers
   └─ If 401: Return 401 to client

5. Backend Service (tasks-api)
   ├─ Read X-User-Id and X-User-Email from headers
   ├─ Perform business logic with user context
   └─ Return response
```

### Rate Limiting Strategy

**NGINX Configuration:**

```nginx
# Rate limiting zones
limit_req_zone $binary_remote_addr zone=general:10m rate=100r/s;
limit_req_zone $binary_remote_addr zone=auth:10m rate=10r/s;
limit_req_zone $binary_remote_addr zone=api:10m rate=50r/s;

# Apply to endpoints
location ~ ^/api/(login|signup)$ {
    limit_req zone=auth burst=5 nodelay;
    # Allow 10 req/s, burst up to 5 extra requests
}

location /api/tasks {
    limit_req zone=api burst=20 nodelay;
    # Allow 50 req/s, burst up to 20 extra requests
}
```

**Protection Against:**

- ✅ Brute force attacks (login)
- ✅ DDoS attacks
- ✅ API abuse
- ✅ Resource exhaustion

---

## 🔍 DNS and Service Discovery

### CoreDNS Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      CoreDNS Pods                           │
│                   (kube-system namespace)                   │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  Pod DNS Queries                                     │  │
│  │  ↓                                                   │  │
│  │  1. Service Name: http://users-service:80           │  │
│  │  2. CoreDNS resolves to ClusterIP: 10.100.123.45    │  │
│  │  3. kube-proxy routes to pod IP: 192.168.1.10      │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### DNS Records Created

**For each service:**

```
# Service FQDN
<service-name>.<namespace>.svc.cluster.local

# Examples:
auth-service.default.svc.cluster.local      → 10.100.1.1
users-service.default.svc.cluster.local     → 10.100.1.2
tasks-service.default.svc.cluster.local     → 10.100.1.3
mongo-service.default.svc.cluster.local     → 10.100.1.4
```

**Short forms (within same namespace):**

```
auth-service      → 10.100.1.1
users-service     → 10.100.1.2
tasks-service     → 10.100.1.3
mongo-service     → 10.100.1.4
```

---

## 💾 Storage Architecture

### EBS Volume Strategy

**MongoDB Persistent Storage:**

```yaml
# StorageClass
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: ebs-sc
provisioner: ebs.csi.aws.com
volumeBindingMode: WaitForFirstConsumer
parameters:
  type: gp3              # General Purpose SSD
  fsType: ext4
  encrypted: "true"
reclaimPolicy: Retain
allowVolumeExpansion: true

# PersistentVolumeClaim
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: mongo-pvc
spec:
  accessModes:
    - ReadWriteOnce      # Single node mount
  storageClassName: ebs-sc
  resources:
    requests:
      storage: 4Gi
```

### Volume Binding Flow

```
1. Pod requests PVC: mongo-pvc
   │
   ▼
2. PVC references StorageClass: ebs-sc
   │
   ▼
3. EBS CSI Driver creates EBS volume in AWS
   ├─ Size: 4Gi
   ├─ Type: gp3
   ├─ Encrypted: true
   └─ AZ: Same as node (WaitForFirstConsumer)
   │
   ▼
4. PersistentVolume (PV) created automatically
   │
   ▼
5. PVC bound to PV
   │
   ▼
6. Pod scheduled to node in same AZ
   │
   ▼
7. EBS volume attached to node
   │
   ▼
8. Volume mounted to pod at /data/db
```

### Storage Characteristics

| Feature            | Value           | Notes                               |
| ------------------ | --------------- | ----------------------------------- |
| **Access Mode**    | ReadWriteOnce   | Single node can mount               |
| **Volume Type**    | gp3             | Cost-effective SSD                  |
| **Size**           | 4Gi             | Expandable to larger sizes          |
| **Encryption**     | Enabled         | Data encrypted at rest              |
| **Reclaim Policy** | Retain          | Volume not deleted when PVC deleted |
| **Backup**         | Manual/Snapshot | Use AWS EBS snapshots               |

### Why EBS over EFS?

| Feature         | EBS                  | EFS            |
| --------------- | -------------------- | -------------- |
| **Performance** | Higher IOPS          | Lower IOPS     |
| **Latency**     | Lower                | Higher         |
| **Cost**        | Lower                | Higher         |
| **Access Mode** | RWO                  | RWX            |
| **Use Case**    | Single-pod databases | Shared storage |

**Decision:** EBS chosen for MongoDB because:

- ✅ Better performance for database workloads
- ✅ Lower cost
- ✅ MongoDB doesn't need multi-node access (RWX)
- ✅ Sufficient for single replica deployment

---

## 📈 Scalability Design

### Horizontal Scaling

**HPA Configuration:**

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: nginx-gateway-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: nginx-gateway
  minReplicas: 3
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

**Scaling Behavior:**

```
Low Traffic:  3 pods  (baseline)
              ↓
Medium:       5 pods  (CPU > 70%)
              ↓
High:         8 pods  (sustained high CPU)
              ↓
Peak:         10 pods (max limit)
              ↓
Cooldown:     7 pods  (scale down gradually)
              ↓
Normal:       3 pods  (return to baseline)
```

### Caching Strategy

**NGINX Proxy Cache:**

```nginx
# Cache configuration
proxy_cache_path /var/cache/nginx/api_cache
                 levels=1:2
                 keys_zone=api_cache:10m
                 max_size=100m
                 inactive=60m;

# Apply to GET /api/tasks
location /api/tasks {
    proxy_cache api_cache;
    proxy_cache_methods GET;
    proxy_cache_key "$scheme$request_method$host$request_uri$auth_user_id";
    proxy_cache_valid 200 1m;
    add_header X-Cache-Status $upstream_cache_status;
}
```

---

## 🛡️ Network Policies

### Recommended Network Policies

#### Policy 1: Deny All Ingress (Default Deny)

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-ingress
  namespace: default
spec:
  podSelector: {}
  policyTypes:
    - Ingress
```

#### Policy 2: Allow NGINX Gateway to Backend Services

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-nginx-to-backends
  namespace: default
spec:
  podSelector:
    matchLabels:
      tier: backend # auth, users, tasks
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: nginx-gateway
      ports:
        - protocol: TCP
          port: 80
```

#### Policy 3: Allow Backend to MongoDB

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-backend-to-mongo
  namespace: default
spec:
  podSelector:
    matchLabels:
      app: mongo
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              tier: backend
      ports:
        - protocol: TCP
          port: 27017
```

---

## 🎓 Summary

### Key Architectural Decisions

| Decision               | Rationale                                        |
| ---------------------- | ------------------------------------------------ |
| **Microservices**      | Independent scaling, deployment, development     |
| **NGINX API Gateway**  | Centralized auth, rate limiting, caching         |
| **ClusterIP Services** | Security, cost efficiency, single entry point    |
| **AWS ALB Ingress**    | L7 routing, SSL termination, health checks       |
| **EBS for MongoDB**    | Performance, cost, sufficient for single replica |
| **HPA for Scaling**    | Automatic response to load changes               |
| **JWT Authentication** | Stateless, scalable auth mechanism               |

### Network Flow Summary

```
Internet Users
      ↓
AWS Application Load Balancer (L7)
      ↓
[/] → Frontend Service → React App
[/api] → NGINX Gateway (API Gateway)
      ↓
┌─────┴─────┬─────────┬─────────┐
│           │         │         │
Auth    Users     Tasks     MongoDB
Service  Service   Service   (EBS)
```

### Best Practices Implemented

✅ **Zero Trust Network:** All traffic authenticated at gateway  
✅ **Defense in Depth:** Multiple security layers  
✅ **Horizontal Scaling:** HPA for auto-scaling  
✅ **Service Mesh Lite:** NGINX handles cross-cutting concerns  
✅ **Observability:** Logging, metrics, tracing ready  
✅ **High Availability:** Multi-AZ deployment  
✅ **Cost Optimization:** ClusterIP, EBS over EFS

---

**Document Version:** 1.0  
**Last Updated:** November 3, 2025  
**Architecture Type:** Microservices with API Gateway Pattern  
**Deployment Target:** AWS EKS (Kubernetes)
