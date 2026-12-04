# Cluster ECS, task definitions, services e roles das tasks.

locals {
  permanent = data.terraform_remote_state.permanent.outputs

  api_image = "${local.permanent.ecr_repository_urls["accessflow-api"]}:${var.api_image_tag}"
  web_image = "${local.permanent.ecr_repository_urls["accessflow-web"]}:${var.web_image_tag}"
  app_url   = "https://${aws_cloudfront_distribution.main.domain_name}"

  # Configuração de log comum às três tasks.
  log_options = {
    "awslogs-region"        = var.aws_region
    "awslogs-stream-prefix" = "ecs"
  }
}

# ---------- Cluster e Service Connect ----------

# Namespace onde o Service Connect registra os nomes internos (ex.: "api").
resource "aws_service_discovery_http_namespace" "main" {
  name        = local.name_prefix
  description = "Nomes internos dos services do ${local.name_prefix}."
}

resource "aws_ecs_cluster" "main" {
  name = local.name_prefix

  # Desligado: o Container Insights cobra por métrica, e é um teste curto.
  setting {
    name  = "containerInsights"
    value = "disabled"
  }

  service_connect_defaults {
    namespace = aws_service_discovery_http_namespace.main.arn
  }
}

# ---------- IAM ----------

data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

# Execution role: usada pelo ECS para PREPARAR a task (baixar a imagem, criar os logs,
# ler os segredos). O código da aplicação não recebe essas permissões.
resource "aws_iam_role" "task_execution" {
  name               = "${local.name_prefix}-task-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

resource "aws_iam_role_policy_attachment" "task_execution_managed" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "task_execution_secrets" {
  statement {
    sid     = "ReadAppSecrets"
    actions = ["secretsmanager:GetSecretValue"]
    resources = [
      aws_secretsmanager_secret.database_url.arn,
      aws_secretsmanager_secret.web_session.arn,
    ]
  }
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name   = "read-app-secrets"
  role   = aws_iam_role.task_execution.id
  policy = data.aws_iam_policy_document.task_execution_secrets.json
}

# Task role da API: o que o CÓDIGO da API pode fazer na AWS.
# Gerencia os app clients das integrações, só neste user pool.
resource "aws_iam_role" "api_task" {
  name               = "${local.name_prefix}-api-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

data "aws_iam_policy_document" "api_task" {
  statement {
    sid = "ManageIntegrationClients"
    actions = [
      "cognito-idp:CreateUserPoolClient",
      "cognito-idp:DeleteUserPoolClient",
      "cognito-idp:ListUserPoolClients",
      # Fase 12a: a API passa a buscar o perfil com o AdminGetUser.
      "cognito-idp:AdminGetUser",
    ]
    resources = [local.permanent.user_pool_arn]
  }
}

resource "aws_iam_role_policy" "api_task" {
  name   = "cognito-integration-clients"
  role   = aws_iam_role.api_task.id
  policy = data.aws_iam_policy_document.api_task.json
}

# Task role do web: sem nenhuma permissão na AWS.
resource "aws_iam_role" "web_task" {
  name               = "${local.name_prefix}-web-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

# ---------- Task definitions ----------

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.name_prefix}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.api_task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  # Pasta temporária gravável: o resto do disco é somente leitura.
  volume {
    name = "tmp"
  }

  container_definitions = jsonencode([
    {
      name      = "api"
      image     = local.api_image
      essential = true

      portMappings = [{
        name          = "api"
        containerPort = var.api_port
        protocol      = "tcp"
        appProtocol   = "http"
      }]

      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = tostring(var.api_port) },
        { name = "COGNITO_USER_POOL_ID", value = local.permanent.user_pool_id },
        { name = "COGNITO_CLIENT_IDS", value = aws_cognito_user_pool_client.web.id },
        { name = "SHUTDOWN_DRAIN_SECONDS", value = tostring(var.shutdown_drain_seconds) },
      ]

      secrets = [
        { name = "DATABASE_URL", valueFrom = aws_secretsmanager_secret.database_url.arn },
      ]

      # Fase 12a: a API precisa parar de gravar o schema.gql no boot para isso funcionar.
      readonlyRootFilesystem = true
      mountPoints            = [{ sourceVolume = "tmp", containerPath = "/tmp" }]

      stopTimeout = 30

      logConfiguration = {
        logDriver = "awslogs"
        options   = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.api.name })
      }
    }
  ])
}

resource "aws_ecs_task_definition" "migrate" {
  family                   = "${local.name_prefix}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.task_execution.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name      = "migrate"
      image     = local.api_image
      essential = true
      command   = var.migrate_command

      environment = [
        { name = "NODE_ENV", value = "production" },
      ]

      secrets = [
        { name = "DATABASE_URL", valueFrom = aws_secretsmanager_secret.database_url.arn },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options   = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.migrate.name })
      }
    }
  ])
}

resource "aws_ecs_task_definition" "web" {
  family                   = "${local.name_prefix}-web"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.web_task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    {
      name      = "web"
      image     = local.web_image
      essential = true

      portMappings = [{
        name          = "web"
        containerPort = var.web_port
        protocol      = "tcp"
        appProtocol   = "http"
      }]

      # Nomes propostos; a 11b e a 12b podem ajustar. Nada aqui é NEXT_PUBLIC_*:
      # tudo é lido pelo servidor do Next em tempo de execução.
      environment = [
        { name = "NODE_ENV", value = "production" },
        { name = "PORT", value = tostring(var.web_port) },
        { name = "HOSTNAME", value = "0.0.0.0" },
        { name = "APP_URL", value = local.app_url },
        { name = "API_INTERNAL_URL", value = "http://api:${var.api_port}/graphql" },
        { name = "COGNITO_DOMAIN", value = local.permanent.hosted_ui_domain },
        { name = "COGNITO_ISSUER", value = local.permanent.issuer },
        { name = "COGNITO_CLIENT_ID", value = aws_cognito_user_pool_client.web.id },
      ]

      secrets = [
        { name = "SESSION_SECRET", valueFrom = aws_secretsmanager_secret.web_session.arn },
      ]

      stopTimeout = 30

      logConfiguration = {
        logDriver = "awslogs"
        options   = merge(local.log_options, { "awslogs-group" = aws_cloudwatch_log_group.web.name })
      }
    }
  ])
}

# ---------- Services ----------
# Sem NAT: as tasks ficam nas subnets públicas com IP público, mas o security group
# só aceita tráfego do ALB (e, na API, do web).

resource "aws_ecs_service" "api" {
  name            = "${local.name_prefix}-api"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  health_check_grace_period_seconds = 60

  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.api.id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = var.api_port
  }

  # Publica a API como "api" dentro do namespace, para o web chamar http://api:3333.
  service_connect_configuration {
    enabled   = true
    namespace = aws_service_discovery_http_namespace.main.arn

    service {
      port_name      = "api"
      discovery_name = "api"

      client_alias {
        port     = var.api_port
        dns_name = "api"
      }
    }
  }

  # Se a versão nova não subir, o ECS volta para a anterior sozinho.
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener_rule.api]
}

resource "aws_ecs_service" "web" {
  name            = "${local.name_prefix}-web"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.web.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  health_check_grace_period_seconds = 60

  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.web.id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.web.arn
    container_name   = "web"
    container_port   = var.web_port
  }

  # Só cliente: o web consome os nomes do namespace (ex.: "api"), mas não publica nenhum.
  service_connect_configuration {
    enabled   = true
    namespace = aws_service_discovery_http_namespace.main.arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener_rule.web]
}