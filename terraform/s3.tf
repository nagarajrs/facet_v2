# ── S3 Bucket ─────────────────────────────────────────────────────────────────
# The bucket stores tenant file uploads (versioned documents) and logos.
#
# If the bucket already exists, set create_s3_bucket = false and import it:
#   terraform import aws_s3_bucket.main archline-datastore
#
# Terraform still manages the CORS + versioning config regardless.

resource "aws_s3_bucket" "main" {
  count  = var.create_s3_bucket ? 1 : 0
  bucket = var.s3_bucket_name

  # Prevent accidental destruction — the bucket contains tenant documents.
  lifecycle {
    prevent_destroy = true
  }

  tags = merge(local.tags, { Name = var.s3_bucket_name })
}

# Reference the bucket whether we created it or it already exists.
data "aws_s3_bucket" "main" {
  bucket     = var.s3_bucket_name
  depends_on = [aws_s3_bucket.main]
}

# ── Versioning ────────────────────────────────────────────────────────────────
# Versioning is NOT enabled at the S3 level — Archline manages its own versioning
# in the project_file_versions table. S3 just holds the raw bytes.

resource "aws_s3_bucket_versioning" "main" {
  bucket = data.aws_s3_bucket.main.id

  versioning_configuration {
    status = "Disabled"
  }
}

# ── Server-side encryption ────────────────────────────────────────────────────

resource "aws_s3_bucket_server_side_encryption_configuration" "main" {
  bucket = data.aws_s3_bucket.main.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# ── Block public access ───────────────────────────────────────────────────────
# Files are accessed via presigned URLs — the bucket itself is never public.

resource "aws_s3_bucket_public_access_block" "main" {
  bucket = data.aws_s3_bucket.main.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── CORS ──────────────────────────────────────────────────────────────────────
# Required so browsers can PUT directly to S3 via presigned URLs.
# The backend also sets this on startup (PutBucketCorsCommand) as a failsafe.

resource "aws_s3_bucket_cors_configuration" "main" {
  bucket = data.aws_s3_bucket.main.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT"]
    allowed_origins = ["*"]  # Presigned URL is the security layer
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}
