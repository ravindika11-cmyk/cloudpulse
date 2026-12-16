import json
from pathlib import Path


def build():
    html = Path('index.html').read_text(encoding='utf8')
    code = Path('app.py').read_text(encoding='utf8').replace("'__PAGE__'", repr(html))
    compile(code,'index.py','exec')
    R={}
    def add(name,kind,**props):
        R[name]=dict(Type='AWS::'+kind,Properties=props)
        return {'Ref':name}
    def arn(name):return {'Fn::GetAtt':[name,'Arn']}
    def sub(s):return {'Fn::Sub':s}
    db=add('History','DynamoDB::Table',BillingMode='PAY_PER_REQUEST',
           AttributeDefinitions=[dict(AttributeName='pk',AttributeType='S'),dict(AttributeName='t',AttributeType='N')],
           KeySchema=[dict(AttributeName='pk',KeyType='HASH'),dict(AttributeName='t',KeyType='RANGE')],
           TimeToLiveSpecification=dict(AttributeName='expires',Enabled=True))
    profiles=add('Profiles','DynamoDB::Table',BillingMode='PAY_PER_REQUEST',
                 AttributeDefinitions=[dict(AttributeName='uid',AttributeType='S')],
                 KeySchema=[dict(AttributeName='uid',KeyType='HASH')])
    add('Role','IAM::Role',AssumeRolePolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Principal=dict(Service='lambda.amazonaws.com'),Action='sts:AssumeRole')]),
        Policies=[dict(PolicyName='HistoryAccess',PolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Action=['dynamodb:PutItem','dynamodb:Query'],Resource=arn('History')),
        dict(Effect='Allow',Action=['dynamodb:GetItem','dynamodb:PutItem','dynamodb:Scan'],Resource=arn('Profiles'))]))])
    api=add('Api','ApiGatewayV2::Api',Name='CloudPulse',ProtocolType='HTTP')
    url={'Fn::GetAtt':['Api','ApiEndpoint']}
    pool=add('Users','Cognito::UserPool',UsernameAttributes=['email'],AutoVerifiedAttributes=['email'],
             UsernameConfiguration=dict(CaseSensitive=False),
             AccountRecoverySetting=dict(RecoveryMechanisms=[dict(Name='verified_email',Priority=1)]))
    home=sub('${Api.ApiEndpoint}/')
    client=add('Client','Cognito::UserPoolClient',UserPoolId=pool,ClientName='CloudPulse',
               SupportedIdentityProviders=['COGNITO'],GenerateSecret=False,AllowedOAuthFlowsUserPoolClient=True,
               AllowedOAuthFlows=['code'],AllowedOAuthScopes=['openid','email'],CallbackURLs=[home],LogoutURLs=[home],
               PreventUserExistenceErrors='ENABLED')
    domain=sub('cp-${Api}')
    add('LoginDomain','Cognito::UserPoolDomain',Domain=domain,UserPoolId=pool,ManagedLoginVersion=1)
    login=sub('https://cp-${Api}.auth.${AWS::Region}.amazoncognito.com')
    auth=add('Auth','ApiGatewayV2::Authorizer',ApiId=api,AuthorizerType='JWT',Name='CloudPulseUsers',
             IdentitySource=['$request.header.Authorization'],
             JwtConfiguration=dict(Audience=[client],Issuer=sub('https://cognito-idp.${AWS::Region}.amazonaws.com/${Users}')))
    add('Web','Lambda::Function',Role=arn('Role'),Runtime='python3.13',Handler='index.handler',Code=dict(ZipFile=code),Timeout=120,MemorySize=256,Environment=dict(Variables=dict(BASE=url,TABLE=db,PROFILES=profiles,CLIENT=client,LOGIN=login)))
    integration=add('Integration','ApiGatewayV2::Integration',ApiId=api,IntegrationType='AWS_PROXY',IntegrationUri=arn('Web'),PayloadFormatVersion='2.0')
    for i,path in enumerate(['/','/health','/history']):
        add('Route'+str(i),'ApiGatewayV2::Route',ApiId=api,RouteKey='GET '+path,Target=sub('integrations/${Integration}'))
    for method in ('GET','POST'):
        add('Me'+method,'ApiGatewayV2::Route',ApiId=api,RouteKey=method+' /me',Target=sub('integrations/${Integration}'),
            AuthorizationType='JWT',AuthorizerId=auth,AuthorizationScopes=['openid'])
    add('Stage','ApiGatewayV2::Stage',ApiId=api,StageName='$default',AutoDeploy=True,DefaultRouteSettings=dict(ThrottlingBurstLimit=10,ThrottlingRateLimit=3))
    add('Schedule','Events::Rule',ScheduleExpression='rate(5 minutes)',State='ENABLED',Targets=[dict(Id='Check',Arn=arn('Web'),Input='{"scheduled":true}',RetryPolicy=dict(MaximumRetryAttempts=0))])
    for key,service,source in [('Tick','events',arn('Schedule')),('Read','apigateway',sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/*/*'))]:
        add(key,'Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=arn('Web'),Principal=service+'.amazonaws.com',SourceArn=source)
    template = json.dumps(dict(Resources=R,Outputs=dict(DashboardURL=dict(Value=sub('${Api.ApiEndpoint}/')))),separators=(",",":"))
    if len(template.encode()) > 51200:
        raise ValueError('Template too large. Shorten site URLs.')
    Path('cloudpulse.json').write_text(template, encoding='utf8')


if __name__ == "__main__":
    build()
