terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # ── Remote state (recommended for team use) ───────────────────────────────
  # Uncomment after manually creating the bucket + DynamoDB table once:
  #   aws s3 mb s3://archline-terraform-state --region us-east-1
  #   aws dynamodb create-table --table-name archline-terraform-locks \
  #     --attribute-definitions AttributeName=LockID,AttributeType=S \
  #     --key-schema AttributeName=LockID,KeyType=HASH \
  #     --billing-mode PAY_PER_REQUEST --region us-east-1
  backend "s3" {
    bucket         = "archline-terraform-state"
    key            = "production/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "archline-terraform-locks"
  }
}

provider "aws" {
  region = var.aws_region
}

data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_caller_identity" "current" {}

# ── Route53 hosted zone (optional — only looked up when domain_name is set) ──

data "aws_route53_zone" "main" {
  count = var.domain_name != "" && var.route53_zone_id == "" ? 1 : 0
  name  = var.domain_name
}

locals {
  name = "${var.project}-${var.environment}"

  tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  # Availability zones — use first two available in the region
  azs = slice(data.aws_availability_zones.available.names, 0, 2)

  # Resolved Route53 zone ID
  zone_id = (
    var.route53_zone_id != "" ? var.route53_zone_id :
    length(data.aws_route53_zone.main) > 0 ? data.aws_route53_zone.main[0].zone_id :
    ""
  )

  # Whether to create DNS records (requires a resolved zone_id)
  create_dns = var.domain_name != "" && local.zone_id != ""

  # Public URLs used in container environment variables
  admin_url  = var.domain_name != "" ? "https://${var.admin_subdomain}.${var.domain_name}"  : "http://${aws_lb.main.dns_name}"
  api_url    = var.domain_name != "" ? "https://${var.api_subdomain}.${var.domain_name}"    : "http://${aws_lb.main.dns_name}"
  tenant_url = var.domain_name != "" ? "https://${var.tenant_subdomain}.${var.domain_name}" : "http://${aws_lb.main.dns_name}"

  # Internal URL used by Next.js SSR to reach the backend (Cloud Map DNS)
  backend_internal_url = "http://backend.${local.name}.local:3001"
}
