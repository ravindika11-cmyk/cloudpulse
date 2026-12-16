def access_subject(context):
    """Read claims already verified by the API Gateway JWT authorizer."""
    claims = context.get('authorizer', {}).get('jwt', {}).get('claims', {})
    return claims.get('sub') if claims.get('token_use') == 'access' else None
