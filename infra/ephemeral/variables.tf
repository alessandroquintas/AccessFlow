# Variáveis da camada ephemeral.

# ---------- Geral ----------

variable "aws_region" {
  description = "Região da AWS onde a camada é criada."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Nome do ambiente. Usado no prefixo dos nomes e nas tags."
  type        = string
  default     = "prod"

  validation {
    condition     = contains(["prod"], var.environment)
    error_message = "Por enquanto, só existe o ambiente prod."
  }
}

variable "state_bucket" {
  description = "Bucket S3 do state (criado no bootstrap). Usado para ler os outputs do permanent."
  type        = string
}

# ---------- Rede ----------

variable "vpc_cidr" {
  description = "Faixa de IPs da VPC."
  type        = string
  default     = "10.20.0.0/16"

  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0))
    error_message = "vpc_cidr precisa ser um CIDR válido, ex.: 10.20.0.0/16."
  }
}

# ---------- Aplicação ----------

variable "api_port" {
  description = "Porta em que a API escuta dentro do container."
  type        = number
  default     = 3333
}

variable "web_port" {
  description = "Porta em que o Next escuta dentro do container."
  type        = number
  default     = 3000
}

variable "web_health_path" {
  description = "Rota de health check do web, usada pelo target group do ALB (criada na Fase 12b)."
  type        = string
  default     = "/api/health"
}

# ---------- ECS ----------

variable "api_image_tag" {
  description = "Tag da imagem da API no ECR (o SHA do commit). Passada pelo workflow de deploy."
  type        = string

  validation {
    condition     = length(var.api_image_tag) > 0
    error_message = "api_image_tag não pode ser vazia."
  }
}

variable "web_image_tag" {
  description = "Tag da imagem do web no ECR (o SHA do commit). Passada pelo workflow de deploy."
  type        = string

  validation {
    condition     = length(var.web_image_tag) > 0
    error_message = "web_image_tag não pode ser vazia."
  }
}

variable "migrate_command" {
  description = "Comando da task de migração: a CLI do Prisma chamada direto pelo node, sem npx."
  type        = list(string)
  default     = ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]
}

variable "shutdown_drain_seconds" {
  description = "Tempo que a API espera, no desligamento, antes de fechar o HTTP (SHUTDOWN_DRAIN_SECONDS)."
  type        = number
  default     = 10

  validation {
    condition     = var.shutdown_drain_seconds >= 0 && var.shutdown_drain_seconds <= 25
    error_message = "Use de 0 a 25 segundos: precisa caber no stopTimeout de 30 s da task."
  }
}