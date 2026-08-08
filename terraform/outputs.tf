# ── Application URLs ──────────────────────────────────────────────────────────

output "alb_dns_name" {
  description = "ALB DNS name — point your DNS records here if not using Route53"
  value       = aws_lb.main.dns_name
}

output "admin_url" {
  description = "Admin console URL"
  value       = local.admin_url
}

output "api_url" {
  description = "Backend API URL"
  value       = local.api_url
}

output "tenant_url" {
  description = "Tenant portal URL"
  value       = local.tenant_url
}

# ── Database ──────────────────────────────────────────────────────────────────

output "rds_endpoint" {
  description = "RDS instance endpoint (host:port)"
  value       = "${aws_db_instance.main.address}:${aws_db_instance.main.port}"
  sensitive   = true
}

# ── ECR Repository URLs ───────────────────────────────────────────────────────

output "ecr_backend_url" {
  description = "ECR repository URL for the backend image"
  value       = aws_ecr_repository.backend.repository_url
}

output "ecr_frontend_url" {
  description = "ECR repository URL for the admin frontend image"
  value       = aws_ecr_repository.frontend.repository_url
}

output "ecr_tenant_url" {
  description = "ECR repository URL for the tenant portal image"
  value       = aws_ecr_repository.tenant_app.repository_url
}

# ── Docker Push Commands ──────────────────────────────────────────────────────
# Run these after `terraform apply` to build and push your images.
# Replace <TAG> with your version string (e.g. v1.0.0 or a git SHA).

output "docker_push_commands" {
  description = "Commands to build and push all three images to ECR"
  value       = <<-EOT
    # 1. Authenticate Docker to ECR
    aws ecr get-login-password --region ${var.aws_region} | \
      docker login --username AWS --password-stdin ${aws_ecr_repository.backend.registry_id}.dkr.ecr.${var.aws_region}.amazonaws.com

    # 2. Backend
    docker build --target production -t ${aws_ecr_repository.backend.repository_url}:<TAG> ./backend
    docker push ${aws_ecr_repository.backend.repository_url}:<TAG>

    # 3. Admin frontend  (NEXT_PUBLIC_API_URL must be baked in at build time)
    docker build --target production \
      --build-arg NEXT_PUBLIC_API_URL=${local.api_url} \
      -t ${aws_ecr_repository.frontend.repository_url}:<TAG> ./frontend
    docker push ${aws_ecr_repository.frontend.repository_url}:<TAG>

    # 4. Tenant portal  (NEXT_PUBLIC_API_URL must be baked in at build time)
    docker build --target production \
      --build-arg NEXT_PUBLIC_API_URL=${local.api_url} \
      -t ${aws_ecr_repository.tenant_app.repository_url}:<TAG> ./tenant-app
    docker push ${aws_ecr_repository.tenant_app.repository_url}:<TAG>

    # 5. Update ECS services to pull the new images
    aws ecs update-service --cluster ${aws_ecs_cluster.main.name} --service backend --force-new-deployment --region ${var.aws_region}
    aws ecs update-service --cluster ${aws_ecs_cluster.main.name} --service frontend --force-new-deployment --region ${var.aws_region}
    aws ecs update-service --cluster ${aws_ecs_cluster.main.name} --service tenant --force-new-deployment --region ${var.aws_region}
  EOT
}

# ── ECS Cluster ───────────────────────────────────────────────────────────────

output "ecs_cluster_name" {
  description = "ECS cluster name — used in deployment scripts"
  value       = aws_ecs_cluster.main.name
}
