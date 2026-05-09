# ═══════════════════════════════════════════════════════════
#  Street Reign — Makefile
#  Convenience commands for dev, build, deploy
# ═══════════════════════════════════════════════════════════

.PHONY: help dev build test push deploy-staging deploy-prod tf-init tf-plan tf-apply k8s-deploy clean

AWS_REGION     ?= ap-south-1
AWS_ACCOUNT_ID ?= $(shell aws sts get-caller-identity --query Account --output text 2>/dev/null)
ECR_BACKEND     = $(AWS_ACCOUNT_ID).dkr.ecr.$(AWS_REGION).amazonaws.com/streetreign-backend
ECR_FRONTEND    = $(AWS_ACCOUNT_ID).dkr.ecr.$(AWS_REGION).amazonaws.com/streetreign-frontend
TAG            ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo latest)
ENV            ?= prod

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "\033[36m%-22s\033[0m %s\n",$$1,$$2}'

# ── Local Dev ───────────────────────────────────────────────
dev: ## Start full stack locally (hot reload)
	docker-compose --profile dev up --build

prod-local: ## Start production-like stack locally
	docker-compose up --build

stop: ## Stop all local services
	docker-compose down

stop-clean: ## Stop and remove all volumes
	docker-compose down -v

logs: ## Tail backend logs
	docker-compose logs -f backend

db-shell: ## Open psql shell
	docker-compose exec postgres psql -U postgres -d streetreign

redis-shell: ## Open redis-cli
	docker-compose exec redis redis-cli

# ── Backend ─────────────────────────────────────────────────
install: ## Install backend dependencies
	cd backend && npm ci

test: ## Run backend tests
	cd backend && npm test

test-watch: ## Run tests in watch mode
	cd backend && npm test -- --watch

migrate: ## Run DB migrations (local)
	psql postgresql://postgres:postgres@localhost:5432/streetreign -f database/migrations/001_initial.sql

seed: ## Seed dev data
	psql postgresql://postgres:postgres@localhost:5432/streetreign -f database/seeds/dev.sql

# ── Docker Build ────────────────────────────────────────────
build: ## Build both Docker images
	docker build -t streetreign-backend:$(TAG)  backend/
	docker build -t streetreign-frontend:$(TAG) frontend/

ecr-login: ## Login to AWS ECR
	aws ecr get-login-password --region $(AWS_REGION) | \
	docker login --username AWS --password-stdin $(AWS_ACCOUNT_ID).dkr.ecr.$(AWS_REGION).amazonaws.com

push: build ecr-login ## Build and push images to ECR
	docker tag  streetreign-backend:$(TAG)  $(ECR_BACKEND):$(TAG)
	docker tag  streetreign-backend:$(TAG)  $(ECR_BACKEND):latest
	docker push $(ECR_BACKEND):$(TAG)
	docker push $(ECR_BACKEND):latest
	docker tag  streetreign-frontend:$(TAG)  $(ECR_FRONTEND):$(TAG)
	docker tag  streetreign-frontend:$(TAG)  $(ECR_FRONTEND):latest
	docker push $(ECR_FRONTEND):$(TAG)
	docker push $(ECR_FRONTEND):latest
	@echo "✅ Pushed $(TAG) to ECR"

# ── Kubernetes ──────────────────────────────────────────────
kubeconfig: ## Update kubeconfig for EKS
	aws eks update-kubeconfig --name streetreign-$(ENV)-eks --region $(AWS_REGION)

k8s-deploy: kubeconfig ## Deploy to Kubernetes
	sed -i.bak "s|YOUR_ACCOUNT|$(AWS_ACCOUNT_ID)|g" k8s/manifests.yaml
	kubectl apply -f k8s/manifests.yaml
	kubectl set image deployment/sr-backend  backend=$(ECR_BACKEND):$(TAG)  -n streetreign
	kubectl set image deployment/sr-frontend frontend=$(ECR_FRONTEND):$(TAG) -n streetreign
	kubectl rollout status deployment/sr-backend  -n streetreign --timeout=5m
	kubectl rollout status deployment/sr-frontend -n streetreign --timeout=5m
	@echo "✅ Deployed $(TAG) to $(ENV)"

k8s-status: ## Show pod status
	kubectl get pods,svc,ingress -n streetreign

k8s-logs: ## Tail backend pod logs
	kubectl logs -f -l app=sr-backend -n streetreign --max-log-requests=5

k8s-rollback: ## Rollback last deployment
	kubectl rollout undo deployment/sr-backend  -n streetreign
	kubectl rollout undo deployment/sr-frontend -n streetreign

# ── Terraform ───────────────────────────────────────────────
tf-init: ## Initialize Terraform
	cd terraform && terraform init

tf-plan: ## Plan Terraform changes
	cd terraform && terraform plan -var-file=envs/$(ENV)/terraform.tfvars

tf-apply: ## Apply Terraform changes
	cd terraform && terraform apply -var-file=envs/$(ENV)/terraform.tfvars

tf-destroy: ## Destroy Terraform resources
	cd terraform && terraform destroy -var-file=envs/$(ENV)/terraform.tfvars

tf-output: ## Show Terraform outputs
	cd terraform && terraform output

# ── Bootstrap (first-time AWS setup) ────────────────────────
bootstrap: ## Create S3 bucket + DynamoDB for Terraform state
	aws s3 mb s3://streetreign-tf-state --region $(AWS_REGION) || true
	aws s3api put-bucket-versioning --bucket streetreign-tf-state \
	  --versioning-configuration Status=Enabled
	aws dynamodb create-table \
	  --table-name streetreign-tf-lock \
	  --attribute-definitions AttributeName=LockID,AttributeType=S \
	  --key-schema AttributeName=LockID,KeyType=HASH \
	  --billing-mode PAY_PER_REQUEST \
	  --region $(AWS_REGION) || true
	@echo "✅ Terraform backend ready"

# ── Cleanup ─────────────────────────────────────────────────
clean: ## Remove build artifacts
	rm -rf backend/coverage backend/node_modules
	docker image prune -f
