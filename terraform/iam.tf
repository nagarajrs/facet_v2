# ── ECS Task Execution Role ───────────────────────────────────────────────────
# Used by the ECS agent to pull container images from ECR and write logs.
# Also grants access to SSM Parameter Store for secret injection.

resource "aws_iam_role" "ecs_execution" {
  name = "${local.name}-ecs-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "ecs_execution_managed" {
  role       = aws_iam_role.ecs_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Allow the execution role to read SecureString parameters from SSM
resource "aws_iam_role_policy" "ecs_execution_ssm" {
  name = "${local.name}-ecs-execution-ssm"
  role = aws_iam_role.ecs_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ssm:GetParameters",
          "ssm:GetParameter",
        ]
        Resource = "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/${local.name}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = "*"
      }
    ]
  })
}

# ── ECS Task Role ─────────────────────────────────────────────────────────────
# Runtime permissions for the application code inside the containers.
# Only the backend needs S3/SES/SNS access; all three share this role.

resource "aws_iam_role" "ecs_task" {
  name = "${local.name}-ecs-task"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = local.tags
}

resource "aws_iam_role_policy" "ecs_task_s3" {
  name = "${local.name}-ecs-task-s3"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:HeadObject",
        ]
        Resource = "arn:aws:s3:::${var.s3_bucket_name}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "s3:ListBucket",
          "s3:GetBucketCORS",
          "s3:PutBucketCORS",
        ]
        Resource = "arn:aws:s3:::${var.s3_bucket_name}"
      }
    ]
  })
}

resource "aws_iam_role_policy" "ecs_task_ses" {
  name = "${local.name}-ecs-task-ses"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["ses:SendEmail", "ses:SendRawEmail"]
      Resource = "*"
    }]
  })
}

resource "aws_iam_role_policy" "ecs_task_sns" {
  name = "${local.name}-ecs-task-sns"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["sns:Publish"]
      Resource = "*"
    }]
  })
}

# ── SSM Parameters (secrets) ──────────────────────────────────────────────────
# Secrets are injected into containers at startup via the ECS secrets mechanism.
# They are never stored in plaintext in the task definition.

resource "aws_ssm_parameter" "db_password" {
  name  = "/${local.name}/db/password"
  type  = "SecureString"
  value = var.db_password

  tags = local.tags
}

# Full connection string (password interpolated) stored as SecureString so ECS
# can inject it without the plaintext ever appearing in the task definition.
# sslmode=require is mandatory — the postgres16 parameter group sets
# rds.force_ssl=1, which rejects plaintext connection attempts outright.
# uselibpqcompat=true is required alongside it: this pg-connection-string
# version otherwise upgrades a bare "require" into full CA-verified TLS
# (verify-full), which fails because no RDS CA bundle is installed in the
# image. uselibpqcompat restores real libpq semantics (encrypt, don't verify).
resource "aws_ssm_parameter" "database_url" {
  name  = "/${local.name}/db/url"
  type  = "SecureString"
  value = "postgresql://${var.db_username}:${var.db_password}@${aws_db_instance.main.address}:5432/${var.db_name}?sslmode=require&uselibpqcompat=true"

  tags = local.tags
}

resource "aws_ssm_parameter" "jwt_secret" {
  name  = "/${local.name}/jwt/secret"
  type  = "SecureString"
  value = var.jwt_secret

  tags = local.tags
}
