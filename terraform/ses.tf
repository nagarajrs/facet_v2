# ── SES Domain Identity + DKIM ────────────────────────────────────────────────
# Verifies var.domain_name as a sending domain and enables DKIM signing.
# DKIM CNAME records are created automatically in the same Terraform-managed
# Route53 zone used for the ALB's A records and ACM cert validation.
#
# Note: verifying the domain + DKIM does NOT move the account out of SES
# sandbox mode. A new AWS account can only send to verified recipient
# addresses until AWS approves a manual "production access" support request —
# that step cannot be automated and must be requested separately via the
# AWS Support Center or `aws sesv2 put-account-details`.

resource "aws_sesv2_email_identity" "main" {
  count          = var.domain_name != "" ? 1 : 0
  email_identity = var.domain_name

  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }

  tags = local.tags
}

resource "aws_route53_record" "ses_dkim" {
  count   = local.create_dns ? 3 : 0
  zone_id = local.zone_id
  name    = "${aws_sesv2_email_identity.main[0].dkim_signing_attributes[0].tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = ["${aws_sesv2_email_identity.main[0].dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}
