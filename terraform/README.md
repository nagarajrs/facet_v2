# Terraform — Archline AWS Infrastructure

This directory provisions the complete AWS production environment for Archline using Terraform.

**What gets created:**

| Resource | Details |
|----------|---------|
| VPC | 10.0.0.0/16, 2 AZs, public + private + database subnets |
| NAT Gateway | Single (default) or per-AZ for HA |
| S3 VPC Gateway Endpoint | Keeps S3 traffic off the NAT / internet |
| ECS Cluster | Fargate + Fargate Spot, Container Insights enabled |
| ECS Services | Backend (3001), Admin Frontend (3000), Tenant Portal (3002) |
| ECR Repositories | One per service, image scanning on push, 10-image lifecycle |
| RDS PostgreSQL 16 | Encrypted gp3 storage, automated backups, enhanced monitoring |
| ALB | HTTPS with wildcard ACM cert, host-based routing to 3 services |
| ACM Certificate | Wildcard `*.domain` with Route53 DNS validation |
| Route53 Records | A records for `admin.`, `api.`, `app.` subdomains |
| AWS Cloud Map | Private DNS namespace for SSR → backend internal calls |
| SSM Parameter Store | `DATABASE_URL` and `JWT_SECRET` as SecureString |
| S3 Bucket | Server-side encryption, public-access block, CORS |
| CloudWatch Log Groups | One per ECS service, 30-day retention |
| IAM Roles | ECS execution role (ECR + SSM), ECS task role (S3 + SES + SNS) |
| Security Groups | ALB (80/443), ECS (app ports from ALB), RDS (5432 from ECS) |

---

## Prerequisites

| Tool | Min version | Install |
|------|------------|---------|
| Terraform | 1.5+ | https://developer.hashicorp.com/terraform/install |
| AWS CLI | 2.x | https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html |
| Docker | 24+ | https://docs.docker.com/get-started/get-docker/ |

**AWS setup:**
```bash
aws configure          # set access key, secret, region, output format
aws sts get-caller-identity   # verify credentials work
```

**Required AWS permissions (for the account running Terraform):**
- Administrator access (or a scoped policy covering EC2, ECS, ECR, RDS, S3, IAM, SSM, Route53, ACM, CloudWatch, Cloud Map)

**Domain (optional but recommended):**
- A registered domain with a Route53 hosted zone in the same AWS account, or set `route53_zone_id = ""` to skip DNS management and handle it externally.
- Without a domain, the stack creates HTTP-only load balancing (no ACM cert, no HTTPS).

---

## First-Time Deployment

> Follow these steps in order. Step 4 (push images) must happen before ECS services can become healthy.

### Step 0 — Bootstrap the remote state backend (one-time, recommended)

Terraform state defaults to a local file unless a backend is configured. For a production stack, create an S3 bucket + DynamoDB lock table once, then uncomment the `backend "s3"` block in `main.tf`:

```bash
aws s3api create-bucket --bucket archline-terraform-state --region us-east-1
aws s3api put-bucket-versioning --bucket archline-terraform-state --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket archline-terraform-state --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-public-access-block --bucket archline-terraform-state --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

aws dynamodb create-table --table-name archline-terraform-locks \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST --region us-east-1
```

> `us-east-1` does not accept a `--create-bucket-configuration`/`LocationConstraint` on `create-bucket` — omit it for this region.

### Step 1 — Configure variables

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars` and fill in all values. Critical fields:

```hcl
aws_region    = "us-east-1"         # must match your RDS and S3 region
domain_name   = "archline.dev"      # leave "" to skip HTTPS
db_password   = "<strong password>" # min 16 chars
jwt_secret    = "<64 char random>"  # openssl rand -hex 32
s3_bucket_name = "archline-datastore-<account-id>"  # globally unique
ses_from_email = "noreply@archline.dev"  # must be verified in SES
```

> `terraform.tfvars` is git-ignored — never commit it.

### Step 2 — Initialise Terraform

```bash
terraform init
```

### Step 3 — Create ECR repositories first

ECS task definitions reference ECR image URLs that must exist before the images are pushed. Create the repos before the rest of the stack.

```bash
terraform apply \
  -target=aws_ecr_repository.backend \
  -target=aws_ecr_repository.frontend \
  -target=aws_ecr_repository.tenant_app
```

### Step 4 — Build and push images

Run the commands printed by the `docker_push_commands` output:

```bash
terraform output -raw docker_push_commands
```

Copy and run those commands, replacing `<TAG>` with your version (e.g. `v1.0.0`).

> `NEXT_PUBLIC_API_URL` must be passed as a Docker `--build-arg` when building the frontend and tenant-app images. The API URL is already included in the output commands.

After pushing, update the image tags in `terraform.tfvars`:

```hcl
backend_image_tag  = "v1.0.0"
frontend_image_tag = "v1.0.0"
tenant_image_tag   = "v1.0.0"
```

### Step 5 — Apply the full stack

```bash
terraform apply
```

Terraform creates all remaining resources (VPC, RDS, ALB, ECS services, SSM, etc.) in dependency order. First apply typically takes 15–20 minutes (RDS creation is the slowest step).

### Step 6 — Verify

```bash
# Get the ALB DNS name (use this if not using Route53)
terraform output alb_dns_name

# Check all three services are RUNNING
aws ecs list-tasks --cluster $(terraform output -raw ecs_cluster_name) --region <region>
```

Navigate to your domain (or the ALB DNS name) and confirm the admin console loads.

---

## Routine Deployments (CI/CD)

After the first `terraform apply`, use the AWS CLI to deploy new image versions. Terraform is **not** required for routine deploys — ECS services have `lifecycle { ignore_changes = [task_definition] }` so CI can update them freely.

```bash
# 1. Authenticate to ECR
aws ecr get-login-password --region <region> | \
  docker login --username AWS --password-stdin <account>.dkr.ecr.<region>.amazonaws.com

# 2. Build, tag, push (example for backend)
docker build --target production -t <ecr-url>/backend:v1.2.0 ./backend
docker push <ecr-url>/backend:v1.2.0

# 3. Register a new task definition revision with the new image
aws ecs register-task-definition \
  --family archline-backend \
  --container-definitions "[{\"name\":\"backend\",\"image\":\"<ecr-url>/backend:v1.2.0\",...}]"

# 4. Update the service to use the new revision
aws ecs update-service \
  --cluster <cluster-name> \
  --service backend \
  --task-definition archline-backend \
  --force-new-deployment \
  --region <region>
```

Or use the simpler `--force-new-deployment` flag if you only updated the `latest` tag:

```bash
aws ecs update-service --cluster <cluster> --service backend --force-new-deployment --region <region>
```

---

## File Reference

| File | Purpose |
|------|---------|
| `main.tf` | AWS provider config, `data.aws_caller_identity`, `data.aws_route53_zone`, and all `locals` (name, tags, URLs) |
| `variables.tf` | Every input variable with descriptions, types, and defaults |
| `networking.tf` | VPC, public/private/database subnets, IGW, NAT Gateway, route tables, S3 VPC Gateway Endpoint |
| `security.tf` | Three security groups: ALB (80/443 from internet), ECS (app ports from ALB), RDS (5432 from ECS) |
| `iam.tf` | ECS execution role + SSM read policy, ECS task role (S3/SES/SNS), SSM SecureStrings for `DATABASE_URL` and `JWT_SECRET` |
| `ecr.tf` | Three ECR repositories with image scanning and lifecycle policies (remove untagged after 1 day, keep last 10 tagged) |
| `rds.tf` | RDS PostgreSQL 16 instance, DB subnet group, parameter group, enhanced monitoring IAM role |
| `s3.tf` | S3 bucket (optional creation), versioning disabled, AES-256 encryption, public-access block, CORS |
| `alb.tf` | ALB, ACM wildcard certificate, Route53 DNS validation records, Route53 A records for 3 subdomains, 3 target groups, HTTP→HTTPS redirect listener, HTTPS listener with host-based routing rules |
| `ecs.tf` | ECS cluster + capacity providers, Cloud Map private DNS namespace + backend service registration, 3 Fargate task definitions, 3 ECS services |
| `cloudwatch.tf` | CloudWatch log groups for backend, frontend, and tenant services (30-day retention) |
| `outputs.tf` | ALB DNS name, app URLs, RDS endpoint (sensitive), ECR URLs, `docker_push_commands`, ECS cluster name |
| `terraform.tfvars.example` | Template for `terraform.tfvars` — copy and fill in before running |

---

## Key Design Decisions

### Host-based routing (no path-based routing)
The ALB uses separate subdomains for each service (`admin.*`, `api.*`, `app.*`) rather than path prefixes (`/api/*`). This avoids complex path-rewrite rules and gives each service a clean root URL — important for Next.js which uses the root path for its own routing.

### Cloud Map for internal service calls
Next.js server-side rendering in the tenant portal calls the backend via `http://backend.{name}.local:3001` (Cloud Map private DNS). This keeps SSR traffic inside the VPC — no NAT Gateway cost, no public internet round-trip. Client-side browser calls still use the public API domain.

### SSM Parameter Store for secrets (not Secrets Manager)
SSM Standard tier is free; Secrets Manager charges per secret. ECS natively injects SSM SecureString values as environment variables at task start — no SDK call needed in application code. The full `DATABASE_URL` (including password) is stored as one SecureString so the backend reads a single env var.

### `ignore_changes` on ECS task definitions
All three ECS services have `lifecycle { ignore_changes = [task_definition, desired_count] }`. This lets CI/CD update task definitions and scale services without Terraform reverting the changes on the next `terraform apply`. Terraform still owns the service configuration (VPC, load balancer, security groups) but defers image versions and scale to the deployment pipeline.

### Single NAT Gateway (default)
`single_nat_gateway = true` creates one NAT Gateway for all private subnets, reducing cost. For production HA, set `single_nat_gateway = false` to create one per AZ. ECS and RDS can both survive an AZ failure with a single NAT as long as `db_multi_az = true` for RDS.

### S3 CORS on startup
The backend calls `PutBucketCorsCommand` on every startup to ensure CORS is configured. Terraform also manages CORS via `aws_s3_bucket_cors_configuration` — the runtime call is a belt-and-suspenders failsafe for cases where the bucket exists before Terraform runs.

---

## Common Operations

### View all outputs
```bash
terraform output
```

### Get the docker push commands
```bash
terraform output -raw docker_push_commands
```

### Get the RDS endpoint (sensitive)
```bash
terraform output rds_endpoint
```

### Destroy everything (caution)
S3 and RDS have `prevent_destroy` and `deletion_protection` enabled. You must disable them manually before a full destroy:

```bash
# 1. Disable deletion protection on RDS in AWS Console or CLI
aws rds modify-db-instance \
  --db-instance-identifier <identifier> \
  --no-deletion-protection \
  --apply-immediately

# 2. Remove prevent_destroy from s3.tf, then:
terraform destroy
```

---

## Troubleshooting

**ECS tasks stuck in PROVISIONING or STOPPED:**
```bash
# Check stopped task reason
aws ecs describe-tasks \
  --cluster <cluster> \
  --tasks <task-arn> \
  --query "tasks[0].stoppedReason"
```
Common causes: image pull failure (check ECR URL and tag), SSM secret not found (check IAM execution role), health check failing (check `/health` endpoint on backend).

**ALB returning 503:**
The target group has no healthy targets. Either the ECS task is not running, the health check path is wrong, or the security group blocks the ALB from reaching the container. Check the target group health in the AWS Console under EC2 → Target Groups.

**ACM certificate stuck in PENDING_VALIDATION:**
The Route53 validation CNAME records were not created, or DNS has not propagated yet. Check `aws acm describe-certificate --certificate-arn <arn>` for the validation records, and verify they exist in Route53.

**`PermanentRedirect` error from S3:**
The `AWS_REGION` in the backend env does not match the bucket's actual region. Check `terraform output` for `rds_endpoint` and verify the region in `terraform.tfvars` matches where the bucket was created.

**Database connection refused:**
The ECS security group must allow outbound to the RDS security group on port 5432. Verify `aws_security_group_rule` in `security.tf`. Also confirm the `DATABASE_URL` SSM parameter was created successfully:
```bash
aws ssm get-parameter --name "/<name>/db/url" --with-decryption --query "Parameter.Value"
```
