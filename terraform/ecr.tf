# ── ECR Repositories ──────────────────────────────────────────────────────────
# One private repository per service. Images are tagged and pushed here by CI/CD
# before ECS services are updated.
#
# First-time deployment order:
#   1. terraform apply -target=aws_ecr_repository.backend \
#                      -target=aws_ecr_repository.frontend \
#                      -target=aws_ecr_repository.tenant_app
#   2. Build and push images (see outputs.tf for the push commands)
#   3. terraform apply   ← creates ECS + everything else

resource "aws_ecr_repository" "backend" {
  name                 = "${local.name}/backend"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = local.tags
}

resource "aws_ecr_repository" "frontend" {
  name                 = "${local.name}/frontend"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = local.tags
}

resource "aws_ecr_repository" "tenant_app" {
  name                 = "${local.name}/tenant-app"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = local.tags
}

# ── Lifecycle policies ────────────────────────────────────────────────────────
# Keep the last 10 tagged images; remove untagged images immediately.
# Prevents ECR storage costs from accumulating over many deployments.

locals {
  ecr_lifecycle_policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Remove untagged images immediately"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 1
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep last 10 tagged images"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["v", "latest"]
          countType     = "imageCountMoreThan"
          countNumber   = 10
        }
        action = { type = "expire" }
      }
    ]
  })
}

resource "aws_ecr_lifecycle_policy" "backend" {
  repository = aws_ecr_repository.backend.name
  policy     = local.ecr_lifecycle_policy
}

resource "aws_ecr_lifecycle_policy" "frontend" {
  repository = aws_ecr_repository.frontend.name
  policy     = local.ecr_lifecycle_policy
}

resource "aws_ecr_lifecycle_policy" "tenant_app" {
  repository = aws_ecr_repository.tenant_app.name
  policy     = local.ecr_lifecycle_policy
}
