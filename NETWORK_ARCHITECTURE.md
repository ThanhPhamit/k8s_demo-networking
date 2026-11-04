# 🏗️ Kubernetes Network Architecture Guide

> Complete network architecture documentation for the k8s_demo-networking microservices application deployed on AWS EKS with an ALB (provisioned by the AWS Load Balancer Controller, targeting Pod IPs) and an NGINX API Gateway.

---

## 📋 Table of Contents

1. [Architecture Overview](#-architecture-overview)
2. [Network Topology](#-network-topology)
3. [Traffic Flow](#-traffic-flow)
4. [Service Communication](#-service-communication)
5. [Load Balancing Strategy](#%EF%B8%8F-load-balancing-strategy)
6. [Security Model](#-security-model)
7. [DNS and Service Discovery](#-dns-and-service-discovery)
8. [Storage Architecture](#-storage-architecture)
9. [Scalability Design](#-scalability-design)
10. [Network Policies](#%EF%B8%8F-network-policies)

---

## 🎯 Architecture Overview

### System Components

This application follows a **microservices architecture** with the following components:

```
                       ┌────────────────┐
                       │ Internet Users │
                       └───────┬────────┘
                               │ HTTP :80
┌──────────────────────────────┼─────────────────────────────────┐
│ AWS Cloud                    ▼                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Application Load Balancer (ALB), internet-facing        │  │
│  │  Built by the AWS Load Balancer Controller from the      │  │
│  │  Ingress; targets are Pod IPs (target-type: ip)          │  │
│  └────────────┬─────────────────────────────┬───────────────┘  │
│               │ /                           │ /api             │
│  ┌────────────┼─────────────────────────────┼───────────────┐  │
│  │ EKS        ▼                             ▼               │  │
│  │  ┌──────────────────┐         ┌──────────────────┐       │  │
│  │  │  Frontend        │         │  NGINX Gateway   │       │  │
│  │  │  (React build,   │         │  (API Gateway)   │       │  │
│  │  │   nginx-served)  │         └────────┬─────────┘       │  │
│  │  └──────────────────┘                  │                 │  │
│  │              ┌─────────────────────────┼──────────┐      │  │
│  │              │                         │          │      │  │
│  │        ┌─────▼────┐  /hashed-pw  ┌─────▼────┐ ┌───▼────┐ │  │
│  │        │  Auth    │◄─── /token ──┤  Users   │ │ Tasks  │ │  │
│  │        │  Service │              │  Service │ │ Service│ │  │
│  │        └──────────┘              └──┬────┬──┘ └───┬────┘ │  │
│  │                                     │    │        │      │  │
│  │                      ┌──────────────▼┐  ┌▼────────▼────┐ │  │
│  │                      │  MongoDB      │  │  EFS (RWX)   │ │  │
│  │                      │  (EBS gp3)    │  │  users.log   │ │  │
│  │                      └───────────────┘  │  tasks.txt   │ │  │
│  │                                         └──────────────┘ │  │
│  └──────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

Only the **users** service talks to MongoDB (user accounts). The **tasks** service keeps its data in a flat file (`tasks.txt`) on a shared EFS volume, and the users service writes its activity log (`users.log`) to the same volume. The users service also calls the auth service directly (not through the gateway) to hash passwords and issue tokens.

### Architecture Principles

| Principle                  | Implementation                                          |
| -------------------------- | ------------------------------------------------------- |
| **Microservices**          | Loosely coupled services (auth, users, tasks, frontend) |
| **API Gateway Pattern**    | NGINX Gateway for centralized auth & routing            |
| **Service Mesh Lite**      | NGINX handles rate limiting, caching, auth              |
| **External Load Balancer** | AWS ALB for L7 routing, sending traffic straight to Pod IPs |
| **Service Discovery**      | Kubernetes ClusterIP services + DNS                     |
| **Horizontal Scaling**     | HPA on the NGINX Gateway (1–10 replicas)                |
| **Stateless Pods**         | No state in Pods: data lives in MongoDB (EBS) and on a shared EFS volume |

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
- ✅ The ALB can register Pod IPs as targets directly (`target-type: ip`), because a Pod IP is a real VPC address the ALB can route to. On an overlay CNI, Pod IPs exist only inside the cluster, so the ALB could only target node NodePorts.

---

## 🚦 Traffic Flow

### External User Request Flow

This is the path a packet actually takes. Every numbered step is a real network hop.

```
1. User Request (plain HTTP: no certificate is configured on the ALB)
   │
   ├─► http://<alb-dns>.elb.amazonaws.com/
   │   (Frontend - React App)
   │
   └─► http://<alb-dns>.elb.amazonaws.com/api/*
       (API Requests)

2. AWS Application Load Balancer (ALB)
   ├─ Listener: HTTP :80
   ├─ Listener rules (evaluated in order):
   │  ├─ path /api*  → Target Group "nginx-gateway"
   │  │                └─ targets: nginx-gateway Pod IPs, port 80
   │  └─ path /*     → Target Group "frontend"
   │                   └─ targets: frontend Pod IPs, port 80
   └─ Health check: GET / on every registered Pod IP
   The ALB opens the connection straight to the chosen Pod IP.
   No NodePort, no ClusterIP, no kube-proxy on this hop.

3. NGINX Gateway Pod (API Gateway Layer)
   ├─ Health Check: /health (liveness/readiness probes)
   ├─ Public Endpoints (no auth):
   │  ├─ POST /api/login  → users-service:80
   │  └─ POST /api/signup → users-service:80
   ├─ Protected Endpoints (auth required):
   │  ├─ GET /api/logs       → auth_request → users-service:80
   │  └─ GET/POST /api/tasks → auth_request → tasks-service:80
   └─ Internal Auth:
       └─ /auth (internal) → auth-service:80/verify-token/{token}

4. Backend Services (ClusterIP; first hop that goes through kube-proxy)
   ├─ auth-service:80  → auth pod  (port 80)
   ├─ users-service:80 → users pod (port 8080)
   └─ tasks-service:80 → tasks pod (port 8000)

5. Service-to-Service and Data Layer
   ├─ users pod → auth-service:80   (GET /hashed-pw on signup, POST /token on login)
   ├─ users pod → mongo-service:27017 → mongo pod (port 27017)
   │                                    └─ EBS gp3 volume (4Gi)
   └─ users pod, tasks pod → EFS shared volume (RWX, 10Gi)
                             ├─ users/users.log
                             └─ tasks/tasks.txt
```

### How the ALB Gets Its Rules (Control Plane, Not a Hop)

The listener rules in step 2 look the same as the Ingress rules because they *are* the Ingress rules, translated into AWS form. The Ingress object never sits on the packet path. It is configuration that the **AWS Load Balancer Controller** (a Pod in `kube-system` that never handles user traffic) watches and turns into ALB resources through the AWS API:

```
kubernetes/ingress.yaml  (Ingress, ingressClassName: alb)
        │ watched by
        ▼
AWS Load Balancer Controller  (kube-system; never sees user traffic)
        │ calls the AWS API
        ├─► ALB + Listener HTTP:80
        ├─► Listener rules: /api → TG nginx-gateway,  / → TG frontend
        └─► Target Groups (type ip), one per backend Service in the Ingress
                  ▲
                  │ registers / deregisters Pod IPs
                  │
   nginx-gateway-service ─► EndpointSlice ─► 192.168.70.12:80, 192.168.101.7:80 ...
   frontend-service      ─► EndpointSlice ─► 192.168.98.5:80 ...
```

No Ingress Controller Pod sits on the packet path. In the familiar ingress-nginx setup, a load balancer forwards to the NodePort of the controller's own Service, and the nginx controller Pods do the host/path routing. Here the **ALB itself does the routing**: it is the Ingress data plane, and the AWS Load Balancer Controller only programs it. So there is no controller Service, and no NodePort, for the ALB to point at.

### Why a ClusterIP Service Is Enough

`frontend-service` and `nginx-gateway-service` are both plain `type: ClusterIP`. The ALB still reaches their Pods directly because three things work together:

1. **VPC CNI Pod IPs.** Every Pod gets a secondary IP from the private subnet, on an ENI of its node. The ALB lives in the same VPC, so it can route to that IP the same way it routes to an EC2 instance.
2. **`target-type: ip`.** This annotation tells the controller to register Pod IPs in the Target Group instead of `node:NodePort`.
3. **The Service as a lookup key.** The `backend.service` named in the Ingress only tells the controller which Pods to target. The controller reads that Service's EndpointSlices to learn the Pod IPs and `targetPort`, and records the link in a `TargetGroupBinding` object. That is why the Ingress says `/api → nginx-gateway-service:80` while the packets go to Pod IPs. When a Pod is added, deleted or fails its readiness probe, the EndpointSlice changes and the controller updates the Target Group to match.

The ALB never uses the Service's own ClusterIP (`10.100.x.x`). That address is virtual: it exists only as iptables rules on each node, so nothing outside the cluster can route to it. The controller also opens the path at the security-group level. It adds an inbound rule to the node security group (which the Pods share) allowing the ALB's backend security group on the Pod port.

|                         | `target-type: ip` (this app)                          | `target-type: instance` (controller default)                  |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| Targets                 | Pod IP:80                                             | every worker node's IP:NodePort                               |
| Service type required   | `ClusterIP` is enough                                 | `NodePort` (or `LoadBalancer`)                                |
| Packet path             | ALB → Pod                                             | ALB → node → kube-proxy → Pod, possibly on another node or AZ |
| Health check tests      | each Pod                                              | the node's NodePort                                           |
| Requires                | Pod IPs routable in the VPC (VPC CNI); the only mode Fargate supports | any CNI                                       |

**Verify the wiring on a running cluster:**

```bash
# Both Services are ClusterIP
kubectl get svc frontend-service nginx-gateway-service

# The Pod IPs the controller registers
kubectl get endpointslices -l kubernetes.io/service-name=nginx-gateway-service

# Service ↔ Target Group links created by the controller
kubectl get targetgroupbindings -A \
  -o custom-columns=NAME:.metadata.name,SERVICE:.spec.serviceRef.name,TYPE:.spec.targetType,ARN:.spec.targetGroupARN

# The targets AWS actually holds: the same Pod IPs as the EndpointSlice
aws elbv2 describe-target-health --target-group-arn <ARN from the previous command>
```

The nginx-gateway targets show `unhealthy` here while the Ingress health-check path is `/`, because the gateway answers `/` with 404. Its health endpoint is `/health`.

### Detailed Request Flow Example

**Scenario:** User creates a new task

```
┌─────────┐
│ Browser │ POST /api/tasks { "title": "Shopping", "text": "Buy milk" }
└────┬────┘ Authorization: Bearer <token>
     │
     │ 1. HTTP request to the ALB DNS name
     ▼
┌────────────────────────┐
│ ALB (Internet-facing)  │
│ Listener HTTP:80       │
│ Rule /api → TG         │
│   nginx-gateway (ip)   │
└────┬───────────────────┘
     │ 2. Straight to one nginx-gateway Pod IP:80
     │    (no Service / kube-proxy on this hop)
     ▼
┌────────────────────────┐
│ NGINX Gateway Pod      │
│ (nginx:1.25-alpine)    │
│                        │
│ Step 1: Rate Limiting  │
│  └─ zone api: 50 r/s   │
│                        │
│ Step 2: Auth Request   │
│  ├─ Extract Bearer     │
│  ├─ Call auth-service  │
│  │   /verify-token/... │
│  └─ Get X-User-Id,     │
│      X-User-Email      │
└────┬───────────────────┘
     │ 3. proxy_pass to tasks-service with headers:
     │    X-User-Id: u123
     │    X-User-Email: user@example.com
     ▼
┌────────────────────────┐
│ tasks-service:80       │
│ (ClusterIP)            │
└────┬───────────────────┘
     │ 4. kube-proxy DNAT to one tasks Pod IP:8000
     ▼
┌────────────────────────┐
│ tasks Pod              │
│ Port 8000              │
│                        │
│ 1. Read X-User-Id      │
│ 2. Build task:         │
│    {                   │
│      title, text,      │
│      createdBy: email, │
│      userId: "u123"    │
│    }                   │
└────┬───────────────────┘
     │ 5. fs.appendFile(task + "TASK_SPLIT")
     ▼
┌────────────────────────┐
│ EFS volume (RWX)       │
│ /app/data/tasks.txt    │
│ (subPath: tasks)       │
└────┬───────────────────┘
     │ 6. 201 "Task stored."
     ▼
[Response flows back through the chain]
```

---

## 🔄 Service Communication

### Service Types & Purposes

| Service Name              | Type      | Port  | Target Port | Purpose                            | Reached by                                                   |
| ------------------------- | --------- | ----- | ----------- | ---------------------------------- | ------------------------------------------------------------ |
| **nginx-gateway-service** | ClusterIP | 80    | 80          | API Gateway, auth enforcement      | ALB → Pod IPs (Service used only to discover the Pods)       |
| **frontend-service**      | ClusterIP | 80    | 80          | React build served by nginx        | ALB → Pod IPs (Service used only to discover the Pods)       |
| **auth-service**          | ClusterIP | 80    | 80          | Password hashing, JWT issue/verify | nginx-gateway (`auth_request`), users Pods                   |
| **users-service**         | ClusterIP | 80    | 8080        | Signup, login, activity log        | nginx-gateway                                                |
| **tasks-service**         | ClusterIP | 80    | 8000        | Task list/create                   | nginx-gateway                                                |
| **mongo-service**         | ClusterIP | 27017 | 27017       | MongoDB database (`usersdb`)       | users Pods                                                   |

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
- ✅ **No NodePort needed:** with `target-type: ip` the ALB reaches Pods by IP, so even the two Services behind the Ingress stay `ClusterIP`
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

# <service>.<namespace> form, as used by AUTH_ADDRESS in users.yaml
curl http://auth-service.default/hashed-pw/<password>

# MongoDB connection string (mongodb-secret in users.yaml)
mongodb://<user>:<password>@mongo-service:27017/usersdb?authSource=admin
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
users pod → auth-service  → auth pod    (GET /hashed-pw/:password, POST /token)
users pod → mongo-service → mongo pod   (user accounts in usersdb)
```

These calls go Pod → ClusterIP Service → Pod inside the cluster and never pass through the NGINX Gateway, so they get no `auth_request` check and no rate limiting.

**Configuration** (`kubernetes/users.yaml`):

```yaml
env:
  - name: AUTH_ADDRESS
    value: 'auth-service.default' # <service>.<namespace>
  - name: MONGODB_CONNECTION_URI # from Secret mongodb-secret:
    valueFrom:                   # mongodb://<user>:<pass>@mongo-service:27017/usersdb?authSource=admin
      secretKeyRef:
        name: mongodb-secret
        key: mongodb-uri
```

#### Pattern 2: Gateway-Mediated

```
NGINX Gateway → auth-service (auth_request)
              → users-service (proxy_pass)
              → tasks-service (proxy_pass)
```

**Configuration:**

```nginx
# upstream auth_backend  { server auth-service:80;  keepalive 32; }
# upstream tasks_backend { server tasks-service:80; keepalive 32; }

# NGINX auth subrequest
location = /auth {
    internal;
    proxy_pass http://auth_backend/verify-token/$token;
}

location /api/tasks {
    auth_request /auth;
    proxy_pass http://tasks_backend;
}
```

#### Pattern 3: User Authentication Flow

```
Signup:
1. User → ALB → NGINX → users-service (POST /api/signup)
2. users-service → auth-service GET /hashed-pw/:password  (bcrypt hash)
3. users-service saves { email, hashed password } in MongoDB

Login and later requests:
1. User → ALB → NGINX → users-service (POST /api/login)
2. users-service looks the user up in MongoDB
3. users-service → auth-service POST /token
   { password, hashedPassword, userId, email }
4. auth-service checks the password with bcrypt, signs a JWT (1h) and returns it
5. Client stores token
6. Subsequent requests include token in header
7. NGINX → auth-service (verify token)
8. If valid, NGINX adds X-User-Id, X-User-Email headers
9. Forward to backend service
```

---

## ⚖️ Load Balancing Strategy

### Layer 7 (Application) - AWS ALB

**Configuration** (`kubernetes/ingress.yaml`):

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: app-ingress
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/healthcheck-path: /
spec:
  ingressClassName: alb # picks the AWS Load Balancer Controller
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
                  number: 80
```

`spec.ingressClassName: alb` selects the controller. It replaces the older `kubernetes.io/ingress.class: alb` annotation, which is deprecated.

**Features:**

- **Path-based routing:** `/` → frontend, `/api` → gateway
- **IP targets:** each Target Group holds Pod IPs, so the ALB balances across Pods directly
- **Health checks:** `GET /` against every Pod IP in each Target Group
- **Cross-AZ load balancing:** Distributes across availability zones
- **Connection draining:** Gracefully removes unhealthy targets
- **Stickiness:** (Optional) Session affinity via cookies

### Layer 4 (Transport) - kube-proxy

kube-proxy only balances the **in-cluster** hops: nginx-gateway → auth/users/tasks, users → auth, and users → mongo. The ALB → Pod hop never touches it.

**How it works:**

```
ClusterIP Service (e.g. tasks-service 10.100.1.3:80)
       │
       ├─ kube-proxy creates iptables/IPVS rules on every node
       │
       ├─ Pod 1 (192.168.70.10:8000)  ─┐
       ├─ Pod 2 (192.168.70.11:8000)  ├─ DNAT to one endpoint
       └─ Pod 3 (192.168.101.12:8000) ─┘
```

**Load Balancing Algorithm:** In iptables mode (the EKS default), each new connection goes to a randomly chosen endpoint, which spreads load roughly evenly. IPVS mode defaults to round-robin.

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
- **One server per upstream:** each upstream holds a single entry, the Service name. NGINX resolves it once at startup to the Service's ClusterIP (stable for the Service's lifetime), so it never sees individual Pods.
- **Load distribution:** kube-proxy picks the Pod for every new connection to that ClusterIP. With `keepalive 32`, a reused connection stays pinned to the Pod it first landed on.
- **Failover:** comes from the Service, not NGINX. A Pod that fails its readiness probe is dropped from the Service's endpoints, so new connections stop reaching it.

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
  minReplicas: 1
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

Utilization is measured against the container's CPU **request** (`100m` on nginx-gateway), so 70% means 70m per Pod. Only nginx-gateway has an HPA. Every other Deployment runs a fixed `replicas: 1`.

**Scaling Decision Flow:**

```
1. Metrics Server collects CPU usage per Pod
2. HPA evaluates every 15 seconds (default)
3. desiredReplicas = ceil(currentReplicas × currentCPU / 70%)
   (no change while the ratio is within the 10% tolerance)
4. Scale UP takes effect immediately (no stabilization window by default)
5. Scale DOWN waits for a 5-minute stabilization window, using the
   highest recommendation seen in that window
6. New Pods pass readiness → join the EndpointSlice
7. The AWS Load Balancer Controller registers their IPs in the ALB Target Group
8. Traffic is distributed to the new Pods
```

---

## 🔒 Security Model

### Network Security Layers

```
┌─────────────────────────────────────────────────────────────┐
│ Layer 1: AWS Security Groups (Firewall)                     │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • ALB SG: Allow 80 from 0.0.0.0/0                       │ │
│ │ • Node SG: LB Controller adds an inbound rule from the  │ │
│ │   ALB's backend SG on the Pod port (80)                 │ │
│ │ • Pods share their node's SG (no per-Pod SGs set up)    │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 2: Kubernetes Network Policies (L3/L4)                │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • Not applied yet (see Network Policies below)          │ │
│ │ • Pod-to-pod communication rules                        │ │
│ │ • Ingress/Egress traffic control                        │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 3: NGINX API Gateway (L7 Application)                 │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • JWT token verification (auth_request)                 │ │
│ │ • Rate limiting (10-100 req/s)                          │ │
│ │ • Request validation                                    │ │
│ │ • Header injection (X-User-Id, X-User-Email)            │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ Layer 4: Application Security (Business Logic)              │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ • JWT signing/verification                              │ │
│ │ • Password hashing (bcrypt)                             │ │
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

2. users-service looks up the user
   ├─ Validate email format and password length
   └─ Find the user by email in MongoDB (gets the stored bcrypt hash)

3. users-service → auth-service
   POST /token
   { password, hashedPassword, userId, email }

4. auth-service checks the password and creates the JWT
   ├─ bcrypt.compare(password, hashedPassword)  → 401 if wrong
   └─ jwt.sign({ userId, email }, TOKEN_KEY, { expiresIn: '1h' })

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
   ├─ No "Bearer <token>" → NGINX answers 401 itself, auth-service is not called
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
│  ┌───────────────────────────────────────────────────────┐  │
│  │  Pod DNS Queries                                      │  │
│  │  ↓                                                    │  │
│  │  1. Service Name: http://users-service:80             │  │
│  │  2. CoreDNS resolves to ClusterIP: 10.100.123.45      │  │
│  │  3. kube-proxy routes to pod IP: 192.168.70.10        │  │
│  └───────────────────────────────────────────────────────┘  │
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

The app uses two kinds of storage, each matched to who needs to mount it:

| Volume           | Backend    | Access mode   | Provisioning                                    | Mounted by                                               |
| ---------------- | ---------- | ------------- | ----------------------------------------------- | -------------------------------------------------------- |
| `mongo-pvc`      | EBS gp3    | ReadWriteOnce | Dynamic, via StorageClass `ebs-sc`              | mongo Pod at `/data/db`                                  |
| `shared-efs-pvc` | EFS        | ReadWriteMany | Static PV `shared-efs-pv` (`${EFS_FILE_SYSTEM_ID}`), StorageClass `efs-sc` | users Pods (`subPath: users`), tasks Pods (`subPath: tasks`) at `/app/data` |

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

### EFS Shared Volume

**Shared file storage for users and tasks:**

```yaml
# kubernetes/volume.yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: efs-sc
provisioner: efs.csi.aws.com
---
apiVersion: v1
kind: PersistentVolume
metadata:
  name: shared-efs-pv
spec:
  capacity:
    storage: 10Gi
  accessModes:
    - ReadWriteMany      # many Pods, on any node, in any AZ
  persistentVolumeReclaimPolicy: Retain
  storageClassName: efs-sc
  csi:
    driver: efs.csi.aws.com
    volumeHandle: ${EFS_FILE_SYSTEM_ID}
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: shared-efs-pvc
spec:
  accessModes:
    - ReadWriteMany
  storageClassName: efs-sc
  resources:
    requests:
      storage: 10Gi
```

The PV is created statically and points at an existing EFS file system. It is not provisioned on demand like the EBS volume. Each Deployment mounts its own sub-directory of the same file system at `/app/data`:

| Pod   | `subPath` | File written                                   | Written by                                 |
| ----- | --------- | ---------------------------------------------- | ------------------------------------------ |
| users | `users`   | `/app/data/users.log` (signup / login events)  | `LOG_DIR=/app/data`                        |
| tasks | `tasks`   | `/app/data/tasks.txt` (one JSON task per entry) | `TASKS_FOLDER=data`; an initContainer creates the file |

Because the file lives on EFS, a tasks or users Pod can be rescheduled to a node in another AZ, or run alongside more replicas, and still see the same data. An EBS volume can only attach to one node in one AZ.

### Why Both EBS and EFS?

| Feature         | EBS                  | EFS            |
| --------------- | -------------------- | -------------- |
| **Performance** | Higher IOPS          | Lower IOPS     |
| **Latency**     | Lower                | Higher         |
| **Cost**        | Lower                | Higher         |
| **Access Mode** | RWO                  | RWX            |
| **AZ scope**    | Single AZ            | Multi-AZ       |
| **Use Case**    | Single-pod databases | Shared storage |

**EBS for MongoDB:**

- ✅ Better performance for database workloads
- ✅ Lower cost
- ✅ MongoDB runs as a single replica and doesn't need multi-node access (RWX)

**EFS for the users log and tasks file:**

- ✅ Plain files that several Pods (and future replicas) must read and write
- ✅ Survives Pod rescheduling across nodes and AZs without volume re-attachment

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
  minReplicas: 1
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
Low Traffic:  1 pod   (baseline, minReplicas)
              ↓
Medium:       3 pods  (average CPU above 70% of request)
              ↓
High:         6 pods  (sustained high CPU)
              ↓
Peak:         10 pods (max limit)
              ↓
Cooldown:     scale down only after the 5-minute stabilization window
              ↓
Normal:       1 pod   (return to baseline)
```

The other Deployments (frontend, auth, users, tasks, mongo) run one replica each with no HPA. users and tasks could scale out, because their state is in MongoDB and on EFS rather than inside the Pod. mongo cannot, because its EBS volume is ReadWriteOnce.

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

The cache directory is an `emptyDir` volume, so each nginx-gateway Pod keeps its own cache, and the cache is lost when the Pod restarts. With several replicas, a request can miss on one Pod even though another Pod has the response cached.

---

## 🛡️ Network Policies

### Recommended Network Policies

These policies are not in `kubernetes/` yet. On EKS they only take effect once NetworkPolicy enforcement is turned on in the Amazon VPC CNI add-on (`enableNetworkPolicy: "true"`, VPC CNI v1.14+). Without it they are accepted but ignored.

Two rules shape them:

- **Ports are Pod ports**, not Service ports. NetworkPolicy runs after kube-proxy's DNAT, so traffic to users-service:80 arrives at the Pod on **8080**.
- **The ALB is outside the cluster.** With IP targets its packets reach frontend and nginx-gateway Pods from ALB node IPs in the public subnets, so those Pods need an `ipBlock` rule, not a `podSelector`.

| Allowed flow                       | Destination Pod port |
| ---------------------------------- | -------------------- |
| ALB → frontend, nginx-gateway      | 80                   |
| nginx-gateway, users → auth        | 80                   |
| nginx-gateway → users              | 8080                 |
| nginx-gateway → tasks              | 8000                 |
| users → mongo                      | 27017                |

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

#### Policy 2: Allow the ALB to the Entry-Point Pods

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-alb-to-entrypoints
  namespace: default
spec:
  podSelector:
    matchExpressions:
      - key: app
        operator: In
        values: [frontend, nginx-gateway]
  policyTypes:
    - Ingress
  ingress:
    - from:
        - ipBlock:
            cidr: 192.168.0.0/24 # public subnet, AZ a (ALB nodes)
        - ipBlock:
            cidr: 192.168.1.0/24 # public subnet, AZ b (ALB nodes)
      ports:
        - protocol: TCP
          port: 80
```

#### Policy 3: Allow Callers of the Auth Service

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-to-auth
  namespace: default
spec:
  podSelector:
    matchLabels:
      app: auth
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchExpressions:
              - key: app
                operator: In
                values: [nginx-gateway, users] # auth_request + signup/login calls
      ports:
        - protocol: TCP
          port: 80
```

#### Policy 4: Allow NGINX Gateway to Users and Tasks

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-gateway-to-users-tasks
  namespace: default
spec:
  podSelector:
    matchExpressions:
      - key: app
        operator: In
        values: [users, tasks]
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: nginx-gateway
      ports:
        - protocol: TCP
          port: 8080 # users Pod
        - protocol: TCP
          port: 8000 # tasks Pod
```

#### Policy 5: Allow Users to MongoDB

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-users-to-mongo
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
              app: users # tasks keeps its data on EFS, not in MongoDB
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
| **AWS ALB Ingress**    | L7 path routing straight to Pod IPs, health checks (TLS can be added with a certificate annotation) |
| **ALB as the Ingress data plane** | No in-cluster Ingress controller and no NodePort hop; the AWS Load Balancer Controller only programs the ALB, and per-Pod targets give per-Pod health checks |
| **EBS for MongoDB**    | Performance, cost, sufficient for single replica |
| **EFS for app files**  | Shared RWX storage for users.log and tasks.txt, survives rescheduling across AZs |
| **HPA for Scaling**    | Automatic response to load changes               |
| **JWT Authentication** | Stateless, scalable auth mechanism               |

### Network Flow Summary

```
Internet Users
      ↓ HTTP :80
AWS Application Load Balancer (L7, rules built from the Ingress)
      ├─ [/]    → frontend Pod IPs (React build)
      └─ [/api] → nginx-gateway Pod IPs (API Gateway)
                        ↓ ClusterIP Services (kube-proxy)
              ┌─────────┼─────────┐
              │         │         │
            Auth  ◄── Users     Tasks
                        │  │       │
                  MongoDB  └─ EFS ─┘
                   (EBS)
```

### Best Practices Implemented

✅ **Gateway-Enforced Auth:** every protected `/api` route passes `auth_request` before reaching a backend  
✅ **Defense in Depth:** Multiple security layers  
✅ **Horizontal Scaling:** HPA on the NGINX Gateway  
✅ **Service Mesh Lite:** NGINX handles cross-cutting concerns  
✅ **Observability:** Logging, metrics, tracing ready  
✅ **Multi-AZ Edge:** ALB and worker nodes span two AZs (app Deployments run one replica each)  
✅ **Cost Optimization:** one ALB for every route, ClusterIP-only Services

---

**Document Version:** 1.1  
**Last Updated:** November 4, 2026  
**Architecture Type:** Microservices with API Gateway Pattern  
**Deployment Target:** AWS EKS (Kubernetes)
