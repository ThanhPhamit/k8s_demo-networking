# Docker Build and Push Commands

## Prerequisites

```bash
# Login to AWS ECR Public
aws ecr-public get-login-password --region us-east-1 --profile dev01-mfa | docker login --username AWS --password-stdin public.ecr.aws/phamvanthanh
```

## Quick Commands (Copy & Paste)

Run these commands from the `k8s_demo-networking` directory:

```bash
# Auth
cd auth-api && docker build -t kube-demo-auth:latest . && docker tag kube-demo-auth:latest public.ecr.aws/phamvanthanh/kube-demo-auth:latest && docker push public.ecr.aws/phamvanthanh/kube-demo-auth:latest && cd ..

# Users
cd users-api && docker build -t kube-demo-users:latest . && docker tag kube-demo-users:latest public.ecr.aws/phamvanthanh/kube-demo-users:latest && docker push public.ecr.aws/phamvanthanh/kube-demo-users:latest && cd ..

# Tasks
cd tasks-api && docker build -t kube-demo-tasks:latest . && docker tag kube-demo-tasks:latest public.ecr.aws/phamvanthanh/kube-demo-tasks:latest && docker push public.ecr.aws/phamvanthanh/kube-demo-tasks:latest && cd ..

# Frontend
cd frontend && docker build -t kube-demo-frontend:latest . && docker tag kube-demo-frontend:latest public.ecr.aws/phamvanthanh/kube-demo-frontend:latest && docker push public.ecr.aws/phamvanthanh/kube-demo-frontend:latest && cd ..
```
