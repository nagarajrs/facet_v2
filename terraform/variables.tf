# ── Core ──────────────────────────────────────────────────────────────────────

variable "aws_region" {
  description = "AWS region for all resources."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Short project name used as a prefix on all resource names."
  type        = string
  default     = "archline"
}

variable "environment" {
  description = "Deployment environment (production, staging)."
  type        = string
  default     = "production"
}

# ── Networking ────────────────────────────────────────────────────────────────

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "single_nat_gateway" {
  description = "Use one NAT gateway instead of one per AZ. Saves cost; set false for full HA."
  type        = bool
  default     = true
}

# ── Domain & TLS ──────────────────────────────────────────────────────────────

variable "domain_name" {
  description = "Base domain (e.g. xovosystems.com). Leave empty to skip HTTPS/DNS setup."
  type        = string
  default     = ""
}

variable "admin_subdomain" {
  description = "Subdomain for the admin console."
  type        = string
  default     = "admin"
}

variable "api_subdomain" {
  description = "Subdomain for the backend API."
  type        = string
  default     = "api"
}

variable "tenant_subdomain" {
  description = "Subdomain for the tenant portal."
  type        = string
  default     = "app"
}

variable "route53_zone_id" {
  description = "Existing Route53 hosted zone ID. If empty and domain_name is set, the zone is looked up by name."
  type        = string
  default     = ""
}

# ── Database ──────────────────────────────────────────────────────────────────

variable "db_name" {
  description = "PostgreSQL database name."
  type        = string
  default     = "archline_db"
}

variable "db_username" {
  description = "PostgreSQL master username."
  type        = string
  default     = "archline"
}

variable "db_password" {
  description = "PostgreSQL master password. Stored in SSM Parameter Store."
  type        = string
  sensitive   = true
}

variable "db_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t3.micro"
}

variable "db_allocated_storage" {
  description = "Initial storage for RDS in GiB."
  type        = number
  default     = 20
}

variable "db_multi_az" {
  description = "Enable Multi-AZ for RDS (recommended for production)."
  type        = bool
  default     = false
}

variable "db_deletion_protection" {
  description = "Prevent accidental RDS deletion."
  type        = bool
  default     = true
}

# ── Secrets ───────────────────────────────────────────────────────────────────

variable "jwt_secret" {
  description = "JWT signing secret (min 32 chars). Stored in SSM Parameter Store."
  type        = string
  sensitive   = true
}

# ── S3 ────────────────────────────────────────────────────────────────────────

variable "s3_bucket_name" {
  description = "Name of the S3 bucket for tenant files and logos."
  type        = string
  default     = "archline-datastore"
}

variable "create_s3_bucket" {
  description = "Set false if the bucket already exists and you want to import it instead."
  type        = bool
  default     = false
}

# ── Email / SMS ───────────────────────────────────────────────────────────────

variable "ses_from_email" {
  description = "Verified SES sender address for transactional emails."
  type        = string
  default     = "noreply@archline.dev"
}

variable "sns_sender_id" {
  description = "Sender ID shown on SMS messages (max 11 alphanumeric chars)."
  type        = string
  default     = "Archline"
}

# ── ECS task sizes ────────────────────────────────────────────────────────────

variable "backend_cpu" {
  description = "Fargate vCPU units for the backend task (1024 = 1 vCPU)."
  type        = number
  default     = 512
}

variable "backend_memory" {
  description = "Fargate memory in MiB for the backend task."
  type        = number
  default     = 1024
}

variable "frontend_cpu" {
  type    = number
  default = 256
}

variable "frontend_memory" {
  type    = number
  default = 512
}

variable "tenant_cpu" {
  type    = number
  default = 256
}

variable "tenant_memory" {
  type    = number
  default = 512
}

# ── ECS desired counts ────────────────────────────────────────────────────────

variable "backend_desired_count" {
  type    = number
  default = 1
}

variable "frontend_desired_count" {
  type    = number
  default = 1
}

variable "tenant_desired_count" {
  type    = number
  default = 1
}

# ── Container image tags ──────────────────────────────────────────────────────
# Override these in CI/CD when deploying a specific build.

variable "backend_image_tag" {
  type    = string
  default = "latest"
}

variable "frontend_image_tag" {
  type    = string
  default = "latest"
}

variable "tenant_image_tag" {
  type    = string
  default = "latest"
}
