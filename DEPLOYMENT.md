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

## 🐳 Docker Compose

Start all services:

```bash
docker-compose --env-file .env up -d --build
```

View logs:

```bash
docker-compose logs -f
```

Stop:

```bash
docker-compose down
```

---

## ☸️ Kubernetes

Deploy all services:

```bash
export $(cat .env | grep -v '^#' | xargs)
envsubst < kubernetes/volume.yaml | kubectl apply -f -
envsubst < kubernetes/auth.yaml | kubectl apply -f -
envsubst < kubernetes/users.yaml | kubectl apply -f -
envsubst < kubernetes/tasks.yaml | kubectl apply -f -
envsubst < kubernetes/frontend.yaml | kubectl apply -f -
```

Check status:

```bash
kubectl get pods
kubectl get svc
```

View logs:

```bash
kubectl logs -l app=users -f
```

Delete all services:

```bash
kubectl delete -f kubernetes/frontend.yaml
kubectl delete -f kubernetes/tasks.yaml
kubectl delete -f kubernetes/users.yaml
kubectl delete -f kubernetes/auth.yaml
kubectl delete -f kubernetes/volume.yaml
```

Or delete by resource type:

```bash
kubectl delete deployment auth-deployment users-deployment tasks-deployment frontend-deployment
kubectl delete service auth-service users-service tasks-service frontend-service
kubectl delete secret mongodb-secret
kubectl delete pvc shared-efs-pvc
kubectl delete pv shared-efs-pv
kubectl delete storageclass efs-sc
```

Rollout deployment updates:

```bash
kubectl rollout restart deployment/auth-deployment
kubectl rollout restart deployment/users-deployment
kubectl rollout restart deployment/tasks-deployment
kubectl rollout restart deployment/frontend-deployment
```

Check rollout status:

```bash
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
kubectl logs -l app=users --tail=50
```

View secret:

```bash
kubectl get secret mongodb-secret -o jsonpath='{.data.mongodb-uri}' | base64 -d
```

---

## � Files Structure

- `.env.example` - Template (commit to git)
- `.env` - Your credentials (DO NOT commit)
- `kubernetes/*.yaml` - With `${VARIABLES}` (commit to git)
- `docker-compose.yaml` - With `${VARIABLES}` (commit to git)
````
