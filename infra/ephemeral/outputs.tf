# Outputs da camada efêmera; cada um com description e, se for segredo, sensitive = true.
output "app_url" {
  description = "Endereço público da aplicação (CloudFront, com HTTPS)."
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "cognito_web_client_id" {
  description = "Id do client web do Cognito deste ambiente."
  value       = aws_cognito_user_pool_client.web.id
}

output "ecs_cluster_name" {
  description = "Nome do cluster do ECS."
  value       = aws_ecs_cluster.main.name
}

output "migrate_task_definition" {
  description = "Task definition da migração do banco (roda sob demanda)."
  value       = aws_ecs_task_definition.migrate.arn
}

output "migrate_network" {
  description = "Rede para rodar a task de migração com aws ecs run-task."
  value = {
    subnets         = aws_subnet.public[*].id
    security_groups = [aws_security_group.api.id]
  }
}