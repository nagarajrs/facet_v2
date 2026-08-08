# ── ECS Cluster ───────────────────────────────────────────────────────────────

resource "aws_ecs_cluster" "main" {
  name = local.name

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = local.tags
}

resource "aws_ecs_cluster_capacity_providers" "main" {
  cluster_name       = aws_ecs_cluster.main.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    base              = 1
    weight            = 100
    capacity_provider = "FARGATE"
  }
}

# ── Cloud Map (internal service discovery for SSR → backend calls) ────────────

resource "aws_service_discovery_private_dns_namespace" "main" {
  name = "${local.name}.local"
  vpc  = aws_vpc.main.id
  tags = local.tags
}

resource "aws_service_discovery_service" "backend" {
  name = "backend"

  dns_config {
    namespace_id   = aws_service_discovery_private_dns_namespace.main.id
    routing_policy = "MULTIVALUE"

    dns_records {
      ttl  = 10
      type = "A"
    }
  }

  health_check_custom_config {
    failure_threshold = 1
  }
}

# ── Backend Task Definition ───────────────────────────────────────────────────

resource "aws_ecs_task_definition" "backend" {
  family                   = "${local.name}-backend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.backend_cpu
  memory                   = var.backend_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name      = "backend"
    image     = "${aws_ecr_repository.backend.repository_url}:${var.backend_image_tag}"
    essential = true

    portMappings = [{
      containerPort = 3001
      protocol      = "tcp"
    }]

    environment = [
      { name = "NODE_ENV",        value = "production" },
      { name = "PORT",            value = "3001" },
      { name = "AWS_REGION",      value = var.aws_region },
      { name = "AWS_S3_BUCKET",   value = var.s3_bucket_name },
      { name = "SES_FROM_EMAIL",  value = var.ses_from_email },
      { name = "SNS_SENDER_ID",   value = var.sns_sender_id },
      { name = "FRONTEND_URL",    value = local.admin_url },
      { name = "TENANT_APP_URL",  value = local.tenant_url },
      { name = "JWT_EXPIRES_IN",  value = "8h" },
    ]

    # Secrets are fetched from SSM at container start — never stored in plaintext.
    secrets = [
      {
        name      = "DATABASE_URL"
        valueFrom = aws_ssm_parameter.database_url.arn
      },
      {
        name      = "JWT_SECRET"
        valueFrom = aws_ssm_parameter.jwt_secret.arn
      },
    ]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.backend.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "backend"
      }
    }

    healthCheck = {
      command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:3001/health || exit 1"]
      interval    = 30
      timeout     = 10
      retries     = 3
      startPeriod = 60
    }
  }])

  tags = local.tags
}

# ── Backend Service ───────────────────────────────────────────────────────────

resource "aws_ecs_service" "backend" {
  name            = "backend"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.backend.arn
  desired_count   = var.backend_desired_count
  launch_type     = "FARGATE"

  # Rolling deployment — keep at least one task healthy during deploys
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.ecs.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.backend.arn
    container_name   = "backend"
    container_port   = 3001
  }

  service_registries {
    registry_arn = aws_service_discovery_service.backend.arn
  }

  depends_on = [aws_lb_listener.http]
  tags       = local.tags

  lifecycle {
    # Allow CI/CD to update the task definition without Terraform reverting it
    ignore_changes = [task_definition, desired_count]
  }
}

# ── Frontend (Admin Console) Task Definition ──────────────────────────────────
# NEXT_PUBLIC_API_URL is a build-time variable — it must be baked into the image.
# Build the image with: --build-arg NEXT_PUBLIC_API_URL=<api_url>

resource "aws_ecs_task_definition" "frontend" {
  family                   = "${local.name}-frontend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.frontend_cpu
  memory                   = var.frontend_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name      = "frontend"
    image     = "${aws_ecr_repository.frontend.repository_url}:${var.frontend_image_tag}"
    essential = true

    portMappings = [{
      containerPort = 3000
      protocol      = "tcp"
    }]

    environment = [
      { name = "NODE_ENV", value = "production" },
      { name = "PORT",     value = "3000" },
      # HOSTNAME is NOT set here — Fargate injects its own HOSTNAME into the
      # container env, which shadows anything set via this list. The Dockerfile
      # CMD forces HOSTNAME=0.0.0.0 inline instead, which always wins.
    ]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.frontend.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "frontend"
      }
    }

    healthCheck = {
      # 127.0.0.1, not localhost — musl/BusyBox wget resolves "localhost" to
      # the IPv6 loopback first, which nothing listens on (IPv4-only bind above).
      command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:3000/ || exit 1"]
      interval    = 30
      timeout     = 10
      retries     = 3
      startPeriod = 60
    }
  }])

  tags = local.tags
}

resource "aws_ecs_service" "frontend" {
  name            = "frontend"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.frontend.arn
  desired_count   = var.frontend_desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.ecs.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.frontend.arn
    container_name   = "frontend"
    container_port   = 3000
  }

  depends_on = [aws_lb_listener.http]
  tags       = local.tags

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}

# ── Tenant Portal Task Definition ─────────────────────────────────────────────
# NEXT_PUBLIC_API_URL must also be baked into this image at build time.
# BACKEND_URL is a runtime variable — Next.js SSR uses it to call the backend
# without going through the public internet (Cloud Map internal DNS).

resource "aws_ecs_task_definition" "tenant" {
  family                   = "${local.name}-tenant"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.tenant_cpu
  memory                   = var.tenant_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name      = "tenant"
    image     = "${aws_ecr_repository.tenant_app.repository_url}:${var.tenant_image_tag}"
    essential = true

    portMappings = [{
      containerPort = 3002
      protocol      = "tcp"
    }]

    environment = [
      { name = "NODE_ENV",     value = "production" },
      { name = "PORT",         value = "3002" },
      # Internal URL for Next.js server-side API calls (stays inside the VPC via Cloud Map)
      { name = "BACKEND_URL",  value = local.backend_internal_url },
      # HOSTNAME is NOT set here — Fargate injects its own HOSTNAME into the
      # container env, which shadows anything set via this list. The Dockerfile
      # CMD forces HOSTNAME=0.0.0.0 inline instead, which always wins.
    ]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.tenant.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "tenant"
      }
    }

    healthCheck = {
      # 127.0.0.1, not localhost — musl/BusyBox wget resolves "localhost" to
      # the IPv6 loopback first, which nothing listens on (IPv4-only bind above).
      command     = ["CMD-SHELL", "wget -qO- http://127.0.0.1:3002/ || exit 1"]
      interval    = 30
      timeout     = 10
      retries     = 3
      startPeriod = 60
    }
  }])

  tags = local.tags
}

resource "aws_ecs_service" "tenant" {
  name            = "tenant"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.tenant.arn
  desired_count   = var.tenant_desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.ecs.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.tenant.arn
    container_name   = "tenant"
    container_port   = 3002
  }

  depends_on = [aws_lb_listener.http]
  tags       = local.tags

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}
