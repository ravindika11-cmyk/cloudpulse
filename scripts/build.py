import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
BACKEND = ROOT / 'backend'


def bundle_page():
    page = (FRONTEND / 'index.html').read_text(encoding='utf8')

    def inline(match):
        style, script = match.groups()
        tag = 'style' if style else 'script'
        source = (FRONTEND / (style or script)).read_text(encoding='utf8')
        return f'<{tag}>\n{source}</{tag}>'

    return re.sub(r'<link rel="stylesheet" href="(css/[\w.-]+)">|<script src="(js/[\w.-]+)"></script>', inline, page)


def bundle_backend():
    # CloudFormation ZipFile provides only index.py. Inline local imports.
    def inline(match):
        return (BACKEND / (match[1] + '.py')).read_text(encoding='utf8')

    source = (BACKEND / 'app.py').read_text(encoding='utf8')
    return re.sub(r'^from \.(\w+) import [\w, ]+$', inline, source, flags=re.MULTILINE)


def build():
    html = bundle_page()
    # Compress the dashboard to fit CloudFormation's inline template size limit.
    import zlib, base64
    packed = base64.b64encode(zlib.compress(html.encode(), 9)).decode()
    code = 'import base64, zlib\n' + bundle_backend().replace(
        "'__PAGE__'", f'zlib.decompress(base64.b64decode({packed!r})).decode()')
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
    client=add('Client','Cognito::UserPoolClient',UserPoolId=pool,ClientName='CloudPulse',
               GenerateSecret=False,ExplicitAuthFlows=['ALLOW_USER_PASSWORD_AUTH','ALLOW_REFRESH_TOKEN_AUTH'],
               PreventUserExistenceErrors='ENABLED')
    login=sub('https://cognito-idp.${AWS::Region}.amazonaws.com')
    auth=add('Auth','ApiGatewayV2::Authorizer',ApiId=api,AuthorizerType='JWT',Name='CloudPulseUsers',
             IdentitySource=['$request.header.Authorization'],
             JwtConfiguration=dict(Audience=[client],Issuer=sub('https://cognito-idp.${AWS::Region}.amazonaws.com/${Users}')))
    add('Web','Lambda::Function',Role=arn('Role'),Runtime='python3.13',Handler='index.handler',Code=dict(ZipFile=code),Timeout=120,MemorySize=256,Environment=dict(Variables=dict(BASE=url,TABLE=db,PROFILES=profiles,CLIENT=client,LOGIN=login)))
    integration=add('Integration','ApiGatewayV2::Integration',ApiId=api,IntegrationType='AWS_PROXY',IntegrationUri=arn('Web'),PayloadFormatVersion='2.0')
    for i,path in enumerate(['/','/health','/history']):
        add('Route'+str(i),'ApiGatewayV2::Route',ApiId=api,RouteKey='GET '+path,Target=sub('integrations/${Integration}'))
    for method in ('GET','POST'):
        add('Me'+method,'ApiGatewayV2::Route',ApiId=api,RouteKey=method+' /me',Target=sub('integrations/${Integration}'),
            AuthorizationType='JWT',AuthorizerId=auth,AuthorizationScopes=['aws.cognito.signin.user.admin'])
    add('Stage','ApiGatewayV2::Stage',ApiId=api,StageName='$default',AutoDeploy=True,DefaultRouteSettings=dict(ThrottlingBurstLimit=10,ThrottlingRateLimit=3))
    add('Schedule','Events::Rule',ScheduleExpression='rate(5 minutes)',State='ENABLED',Targets=[dict(Id='Check',Arn=arn('Web'),Input='{"scheduled":true}',RetryPolicy=dict(MaximumRetryAttempts=0))])
    for key,service,source in [('Tick','events',arn('Schedule')),('Read','apigateway',sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/*/*'))]:
        add(key,'Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=arn('Web'),Principal=service+'.amazonaws.com',SourceArn=source)
    template = json.dumps(dict(Resources=R,Outputs=dict(DashboardURL=dict(Value=sub('${Api.ApiEndpoint}/')))),separators=(",",":"))
    if len(template.encode()) > 51200:
        raise ValueError('Template too large. Shorten site URLs.')
    output = ROOT / 'infrastructure' / 'cloudpulse.json'
    output.parent.mkdir(exist_ok=True)
    output.write_text(template, encoding='utf8')


if __name__ == "__main__":
    build()
