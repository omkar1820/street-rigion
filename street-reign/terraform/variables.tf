variable "aws_region"   { type=string; default="ap-south-1" }
variable "environment"  { type=string; validation { condition=contains(["dev","staging","prod"],var.environment); error_message="Must be dev|staging|prod" } }
variable "vpc_cidr"     { type=string; default="10.0.0.0/16" }
variable "node_instance_type" { type=string; default="t3.medium" }
variable "node_count"   { type=number; default=3 }
variable "db_class"     { type=string; default="db.t3.small" }
variable "redis_class"  { type=string; default="cache.t3.micro" }
variable "game_domain"  { type=string }
