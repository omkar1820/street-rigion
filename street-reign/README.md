# 🎮 Street Reign — 2D Open World Game

A GTA-style top-down open world game with full production infrastructure.

## 📁 Project Structure

```
street-reign/
├── frontend/
│   ├── public/
│   │   ├── index.html          ← Game shell + HUD
│   │   ├── css/game.css        ← All styles
│   │   └── js/engine.js        ← FULL game engine (Canvas2D, 60Hz)
│   │                             World · Player · NPC · Vehicle
│   │                             Weapons · Camera · HUD · Network
│   ├── Dockerfile              ← Nginx container
│   └── nginx.conf              ← Reverse proxy for API + WS
│
├── backend/
│   ├── src/
│   │   ├── server.js           ← Express app + WebSocket boot
│   │   ├── db.js               ← PostgreSQL pool
│   │   ├── cache.js            ← Redis client
│   │   ├── socket/
│   │   │   └── gameSocket.js   ← 20Hz multiplayer, anti-cheat
│   │   └── routes/
│   │       ├── auth.js         ← Register / Login / JWT
│   │       ├── player.js       ← Save / Load progress
│   │       └── leaderboard.js  ← Rankings (Redis-cached)
│   ├── Dockerfile
│   ├── package.json
│   └── .env.example            ← Copy to .env
│
├── database/
│   ├── migrations/001_initial.sql  ← Schema: users, player_stats, sessions
│   └── seeds/dev.sql               ← Test accounts (password: password123)
│
├── k8s/manifests.yaml          ← Namespace · Deployments · Services · Ingress · HPA
│
├── terraform/
│   ├── main.tf                 ← VPC · EKS · RDS · ElastiCache · ECR · CloudWatch
│   ├── variables.tf
│   └── envs/
│       ├── dev/terraform.tfvars
│       └── prod/terraform.tfvars
│
├── .github/workflows/deploy.yml  ← CI/CD: Test→Build→ECR→EKS (with rollback)
└── docker-compose.yml             ← Full local stack (4 services)
```

---

## 🚀 Quick Start — Local (Docker)

```bash
# 1. Clone
git clone https://github.com/you/street-reign.git && cd street-reign

# 2. Start everything (frontend + backend + postgres + redis)
docker-compose up --build

# 3. Open in browser
open http://localhost
```

With dev UIs (pgAdmin at :8080, Redis Commander at :8081):
```bash
docker-compose --profile dev up --build
```

---

## 🎮 Game Controls

| Key | Action |
|-----|--------|
| WASD / Arrows | Move |
| SHIFT | Sprint |
| F / E | Enter / Exit vehicle |
| SPACE / LMB | Attack / Shoot |
| 1 / 2 / 3 | Switch weapon |
| Scroll wheel | Cycle weapons |
| ESC | Pause |

---

## 🗄️ Database Setup (manual)

```bash
# Create database
createdb streetreign

# Run migration
psql -U postgres -d streetreign -f database/migrations/001_initial.sql

# Seed test data
psql -U postgres -d streetreign -f database/seeds/dev.sql
# Test logins: player1 / gangster  — password: password123
```

---

## ☸️ Kubernetes (AWS EKS)

```bash
# 1. Update secrets in k8s/manifests.yaml (base64 encode your values)
#    echo -n "your_value" | base64

# 2. Replace YOUR_ACCOUNT with your AWS account ID in manifests.yaml

# 3. Connect kubectl to your cluster
aws eks update-kubeconfig --name streetreign-prod-eks --region ap-south-1

# 4. Apply everything
kubectl apply -f k8s/manifests.yaml

# 5. Watch rollout
kubectl get pods -n streetreign -w

# 6. Get load balancer URL
kubectl get ingress -n streetreign
```

---

## 🌍 Terraform — AWS Infrastructure

```bash
cd terraform

# Bootstrap (only once — create S3 bucket for state)
aws s3 mb s3://streetreign-tf-state --region ap-south-1
aws dynamodb create-table --table-name streetreign-tf-lock \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST --region ap-south-1

# Init
terraform init

# Plan
terraform plan -var-file=envs/prod/terraform.tfvars

# Apply (creates all AWS resources ~10 min)
terraform apply -var-file=envs/prod/terraform.tfvars

# Outputs show your endpoints:
#   eks_cluster_name      = streetreign-prod-eks
#   rds_endpoint          = streetreign-prod-postgres.xxx.rds.amazonaws.com
#   redis_endpoint        = streetreign-prod-redis.xxx.cache.amazonaws.com
#   ecr_backend           = 123456789.dkr.ecr.ap-south-1.amazonaws.com/streetreign-backend
#   kubeconfig_cmd        = aws eks update-kubeconfig ...
```

**AWS Resources Created:**

| Resource | Details | Purpose |
|----------|---------|---------|
| VPC | 3-AZ, public+private+DB subnets | Network isolation |
| EKS | t3.medium nodes, managed group | Game server pods |
| RDS | PostgreSQL 15, Multi-AZ in prod | Player data |
| ElastiCache | Redis 7, replicated in prod | Session cache |
| ECR | 2 repos (backend + frontend) | Container registry |
| ALB | HTTPS + WAF | Load balancer |
| CloudWatch | Log groups + CPU alarms | Monitoring |
| SNS | Alerts topic | Notifications |

---

## 🔄 CI/CD Pipeline

```
Push to develop  →  Test  →  Build Docker  →  Push ECR  →  Deploy STAGING
Push to main     →  Test  →  Build Docker  →  Push ECR  →  Deploy PRODUCTION
                                                             (auto-rollback on failure)
```

**GitHub Secrets to set:**

| Secret | Value |
|--------|-------|
| `AWS_ACCESS_KEY_ID` | IAM key |
| `AWS_SECRET_ACCESS_KEY` | IAM secret |
| `AWS_REGION` | `ap-south-1` |
| `AWS_ACCOUNT_ID` | 12-digit ID |
| `EKS_CLUSTER_NAME` | `streetreign-prod-eks` |
| `SLACK_WEBHOOK_URL` | For deploy notifications |

---

## 🏗️ Architecture

```
Browser (Canvas2D 60Hz)
        │
        ├─ HTTPS ──► ALB ──► Nginx (frontend pods x2)
        │                       └─ /api, /ws ──► Node.js (backend pods x3)
        │                                             │
        └─ WS ─────────────────────────────────────── │
                                                       ├─► RDS PostgreSQL
                                                       └─► ElastiCache Redis
                                    EKS HPA: 3→10 pods on CPU/mem
```

---

## 🧰 Tech Stack

| Layer | Technology |
|-------|-----------|
| Game engine | HTML5 Canvas 2D (vanilla JS, 60Hz fixed timestep) |
| Multiplayer | WebSocket (ws), 20Hz server tick, anti-cheat |
| API | Express.js, JWT auth, rate limiting |
| Database | PostgreSQL 15, connection pooling |
| Cache | Redis 7, LRU eviction |
| Container | Docker, Nginx |
| Orchestration | Kubernetes, HPA autoscaling |
| Cloud | AWS (EKS, RDS, ElastiCache, ECR, ALB) |
| IaC | Terraform |
| CI/CD | GitHub Actions |
