# Fica neste arquivo, junto do único uso: o bucket do state da camada permanent.
data "terraform_remote_state" "permanent" {
  backend = "s3"

  config = {
    bucket = var.state_bucket
    key    = "permanent/terraform.tfstate"
    region = var.aws_region
  }
}
