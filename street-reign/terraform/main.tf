# ═══════════════════════════════════════════════════════════
#  Street Reign — Terraform AWS Infrastructure
#  VPC · EKS · RDS · ElastiCache · ECR · CloudWatch
#
#  Usage:
#    cd terraform
#    terraform init
#    terraform plan  -var-file=envs/prod/terraform.tfvars
#    terraform apply -var-file=envs/prod/terraform.tfvars
# ═══════════════════════════════════════════════════════════

terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws        = { source = "hashicorp/aws",        version = "~> 5.0" }
    kubernetes  = { source = "hashicorp/kubernetes",  version = "~> 2.24" }
    helm        = { source = "hashicorp/helm",        version = "~> 2.12" }
  }
  # Remote state — create S3 bucket + DynamoDB table first
  backend "s3" {
    bucket         = "streetreign-tf-state"
    key            = "prod/terraform.tfstate"
    region         = "ap-south-1"
    encrypt        = true
    dynamodb_table = "streetreign-tf-lock"
  }
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = { Project = "streetreign", Environment = var.environment, ManagedBy = "terraform" }
  }
}

data "aws_caller_identity" "me" {}
data "aws_availability_zones" "azs" { state = "available" }

locals {
  name    = "streetreign-${var.environment}"
  acct_id = data.aws_caller_identity.me.account_id
  azs     = slice(data.aws_availability_zones.azs.names, 0, 3)
}

# ── VPC ────────────────────────────────────────────────────
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.0"
  name    = "${local.name}-vpc"
  cidr    = var.vpc_cidr
  azs              = local.azs
  private_subnets  = [for i,_ in local.azs : cidrsubnet(var.vpc_cidr,4,i)]
  public_subnets   = [for i,_ in local.azs : cidrsubnet(var.vpc_cidr,4,i+4)]
  database_subnets = [for i,_ in local.azs : cidrsubnet(var.vpc_cidr,4,i+8)]
  enable_nat_gateway   = true
  single_nat_gateway   = var.environment != "prod"
  enable_dns_hostnames = true
  enable_dns_support   = true
  public_subnet_tags  = { "kubernetes.io/role/elb" = 1, "kubernetes.io/cluster/${local.name}-eks" = "shared" }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1, "kubernetes.io/cluster/${local.name}-eks" = "shared" }
}

# ── ECR — Container Registries ─────────────────────────────
resource "aws_ecr_repository" "backend" {
  name                 = "streetreign-backend"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_repository" "frontend" {
  name                 = "streetreign-frontend"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_lifecycle_policy" "keep10" {
  for_each   = toset([aws_ecr_repository.backend.name, aws_ecr_repository.frontend.name])
  repository = each.value
  policy     = jsonencode({ rules = [{ rulePriority=1, description="Keep 10", selection={tagStatus="any",countType="imageCountMoreThan",countNumber=10}, action={type="expire"} }] })
}

# ── EKS Cluster ────────────────────────────────────────────
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.0"

  cluster_name                   = "${local.name}-eks"
  cluster_version                = "1.29"
  vpc_id                         = module.vpc.vpc_id
  subnet_ids                     = module.vpc.private_subnets
  cluster_endpoint_public_access = true
  enable_irsa                    = true

  cluster_addons = {
    coredns            = { most_recent = true }
    kube-proxy         = { most_recent = true }
    vpc-cni            = { most_recent = true }
    aws-ebs-csi-driver = { most_recent = true }
  }

  eks_managed_node_groups = {
    game = {
      instance_types = [var.node_instance_type]
      capacity_type  = var.environment == "prod" ? "ON_DEMAND" : "SPOT"
      min_size       = 2
      max_size       = 12
      desired_size   = var.node_count
      block_device_mappings = {
        xvda = { device_name="/dev/xvda", ebs={ volume_size=50, volume_type="gp3", encrypted=true } }
      }
    }
  }
}

# ── RDS — PostgreSQL ───────────────────────────────────────
resource "aws_security_group" "rds" {
  name   = "${local.name}-rds-sg"
  vpc_id = module.vpc.vpc_id
  ingress { from_port=5432, to_port=5432, protocol="tcp", security_groups=[module.eks.node_security_group_id] }
  egress  { from_port=0,    to_port=0,    protocol="-1",  cidr_blocks=["0.0.0.0/0"] }
}

module "rds" {
  source  = "terraform-aws-modules/rds/aws"
  version = "~> 6.0"

  identifier     = "${local.name}-postgres"
  engine         = "postgres"
  engine_version = "15"
  instance_class = var.db_class

  allocated_storage     = 20
  max_allocated_storage = 100
  db_name  = "streetreign"
  username = "postgres"
  manage_master_user_password = true

  db_subnet_group_name   = module.vpc.database_subnet_group
  vpc_security_group_ids = [aws_security_group.rds.id]

  multi_az                = var.environment == "prod"
  deletion_protection     = var.environment == "prod"
  skip_final_snapshot     = var.environment != "prod"
  backup_retention_period = var.environment == "prod" ? 7 : 1

  performance_insights_enabled = true
  monitoring_interval          = 60
  create_monitoring_role       = true
}

# ── ElastiCache — Redis ────────────────────────────────────
resource "aws_security_group" "redis" {
  name   = "${local.name}-redis-sg"
  vpc_id = module.vpc.vpc_id
  ingress { from_port=6379, to_port=6379, protocol="tcp", security_groups=[module.eks.node_security_group_id] }
}

resource "aws_elasticache_subnet_group" "redis" {
  name       = "${local.name}-redis-subnets"
  subnet_ids = module.vpc.private_subnets
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id       = "${local.name}-redis"
  description                = "Street Reign Redis"
  node_type                  = var.redis_class
  num_cache_clusters         = var.environment == "prod" ? 2 : 1
  automatic_failover_enabled = var.environment == "prod"
  engine_version             = "7.1"
  port                       = 6379
  parameter_group_name       = "default.redis7"
  subnet_group_name          = aws_elasticache_subnet_group.redis.name
  security_group_ids         = [aws_security_group.redis.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  snapshot_retention_limit   = var.environment == "prod" ? 3 : 0
}

# ── CloudWatch ─────────────────────────────────────────────
resource "aws_cloudwatch_log_group" "app" {
  name              = "/streetreign/${var.environment}"
  retention_in_days = 30
}

resource "aws_sns_topic" "alerts" { name = "${local.name}-alerts" }

resource "aws_cloudwatch_metric_alarm" "cpu_high" {
  alarm_name          = "${local.name}-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "node_cpu_utilization"
  namespace           = "ContainerInsights"
  period              = 120
  statistic           = "Average"
  threshold           = 80
  alarm_actions       = [aws_sns_topic.alerts.arn]
  dimensions          = { ClusterName = module.eks.cluster_name }
}

# ── Outputs ────────────────────────────────────────────────
output "eks_cluster_name"      { value = module.eks.cluster_name }
output "eks_cluster_endpoint"  { value = module.eks.cluster_endpoint }
output "rds_endpoint"          { value = module.rds.db_instance_endpoint }
output "redis_endpoint"        { value = aws_elasticache_replication_group.redis.primary_endpoint_address }
output "ecr_backend"           { value = aws_ecr_repository.backend.repository_url }
output "ecr_frontend"          { value = aws_ecr_repository.frontend.repository_url }
output "vpc_id"                { value = module.vpc.vpc_id }
output "kubeconfig_cmd"        { value = "aws eks update-kubeconfig --name ${module.eks.cluster_name} --region ${var.aws_region}" }
