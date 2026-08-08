# ── CloudWatch Log Groups ─────────────────────────────────────────────────────
# One log group per ECS service. Retention set to 30 days to balance debugging
# access against cost. Increase for compliance requirements.

resource "aws_cloudwatch_log_group" "backend" {
  name              = "/ecs/${local.name}/backend"
  retention_in_days = 30

  tags = local.tags
}

resource "aws_cloudwatch_log_group" "frontend" {
  name              = "/ecs/${local.name}/frontend"
  retention_in_days = 30

  tags = local.tags
}

resource "aws_cloudwatch_log_group" "tenant" {
  name              = "/ecs/${local.name}/tenant"
  retention_in_days = 30

  tags = local.tags
}
