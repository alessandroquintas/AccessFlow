# App client do Cognito deste ambiente, no user pool da camada permanent.
# Client web do Cognito para este ambiente. O pool é o da camada permanent; o client nasce
# e morre com a camada ephemeral, com o callback apontando para o CloudFront.

resource "aws_cognito_user_pool_client" "web" {
  name         = "${local.name_prefix}-web"
  user_pool_id = data.terraform_remote_state.permanent.outputs.user_pool_id

  # Público (sem secret): o login é Authorization Code com PKCE, feito pelo servidor do Next.
  generate_secret = false

  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  supported_identity_providers         = ["COGNITO"]

  # aws.cognito.signin.user.admin: necessário enquanto a API usar o GetUser com o token do
  # usuário (provisionMe). Remover quando a API passar a usar o AdminGetUser (Fase 12a).
  allowed_oauth_scopes = ["openid", "email", "profile", "aws.cognito.signin.user.admin"]

  callback_urls = ["https://${aws_cloudfront_distribution.main.domain_name}/api/auth/callback"]
  logout_urls   = ["https://${aws_cloudfront_distribution.main.domain_name}/"]

  # Sem login direto com senha: só o Hosted UI e a renovação do token.
  explicit_auth_flows = ["ALLOW_REFRESH_TOKEN_AUTH"]

  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}