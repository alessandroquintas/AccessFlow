# Outputs da camada efêmera; cada um com description e, se for segredo, sensitive = true.
output "app_url" {
  description = "Endereço público da aplicação (CloudFront, com HTTPS)."
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "cognito_web_client_id" {
  description = "Id do client web do Cognito deste ambiente."
  value       = aws_cognito_user_pool_client.web.id
}