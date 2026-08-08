# ── Tenant Deletion Sweep — daily EventBridge Scheduler → scheduled ECS task ──
# Never purges anything itself — only sends grace-period warning notices and
# flags PENDING_DELETION tenants "ready to purge" once their 30-day window
# elapses. The actual purge (schema drop + S3 cleanup) always requires a
# separate, explicit human-confirmed action via the admin console.

# IAM role assumed by EventBridge Scheduler to invoke ecs:RunTask.
resource "aws_iam_role" "deletion_sweep_scheduler" {
  name = "${local.name}-deletion-sweep-scheduler"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = local.tags
}

resource "aws_iam_role_policy" "deletion_sweep_run_task" {
  name = "${local.name}-deletion-sweep-run-task"
  role = aws_iam_role.deletion_sweep_scheduler.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ecs:RunTask"]
        Resource = aws_ecs_task_definition.backend.arn
        Condition = {
          ArnEquals = { "ecs:cluster" = aws_ecs_cluster.main.arn }
        }
      },
      {
        Effect   = "Allow"
        Action   = ["iam:PassRole"]
        Resource = [aws_iam_role.ecs_execution.arn, aws_iam_role.ecs_task.arn]
      }
    ]
  })
}

# Daily sweep — 03:00 UTC — runs the existing backend image with its container
# command overridden to invoke the compiled sweep script instead of the
# HTTP server, the same override mechanism used for one-off provisioning tasks.
resource "aws_scheduler_schedule" "tenant_deletion_sweep" {
  name                = "${local.name}-tenant-deletion-sweep"
  schedule_expression = "cron(0 3 * * ? *)"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_ecs_cluster.main.arn
    role_arn = aws_iam_role.deletion_sweep_scheduler.arn

    ecs_parameters {
      task_definition_arn = aws_ecs_task_definition.backend.arn
      launch_type          = "FARGATE"
      task_count           = 1

      network_configuration {
        subnets          = aws_subnet.private[*].id
        security_groups  = [aws_security_group.ecs.id]
        assign_public_ip = false
      }
    }

    input = jsonencode({
      containerOverrides = [{
        name    = "backend"
        command = ["node", "dist/scripts/runDeletionSweep.js"]
      }]
    })

    retry_policy {
      maximum_retry_attempts = 1
    }
  }
}
