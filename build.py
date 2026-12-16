import json
from pathlib import Path
code=Path('app.py').read_text(encoding='utf8').replace("'__PAGE__'",repr(Path('index.html').read_text(encoding='utf8')))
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
add('Role','IAM::Role',AssumeRolePolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Principal=dict(Service='lambda.amazonaws.com'),Action='sts:AssumeRole')]),
    Policies=[dict(PolicyName='HistoryAccess',PolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Action=['dynamodb:PutItem','dynamodb:Query'],Resource=arn('History'))]))])
api=add('Api','ApiGatewayV2::Api',Name='CloudPulse',ProtocolType='HTTP')
url={'Fn::GetAtt':['Api','ApiEndpoint']}
add('Web','Lambda::Function',Role=arn('Role'),Runtime='python3.13',Handler='index.handler',Code=dict(ZipFile=code),Timeout=25,MemorySize=256,Environment=dict(Variables=dict(BASE=url,TABLE=db)))
integration=add('Integration','ApiGatewayV2::Integration',ApiId=api,IntegrationType='AWS_PROXY',IntegrationUri=arn('Web'),PayloadFormatVersion='2.0')
for i,path in enumerate(['/','/health','/history']):
    add('Route'+str(i),'ApiGatewayV2::Route',ApiId=api,RouteKey='GET '+path,Target=sub('integrations/${Integration}'))
add('Stage','ApiGatewayV2::Stage',ApiId=api,StageName='$default',AutoDeploy=True,DefaultRouteSettings=dict(ThrottlingBurstLimit=10,ThrottlingRateLimit=3))
add('Schedule','Events::Rule',ScheduleExpression='rate(5 minutes)',State='ENABLED',Targets=[dict(Id='Check',Arn=arn('Web'),Input='{"scheduled":true}',RetryPolicy=dict(MaximumRetryAttempts=0))])
for key,service,source in [('Tick','events',arn('Schedule')),('Read','apigateway',sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/GET/*'))]:
    add(key,'Lambda::Permission',Action='lambda:InvokeFunction',FunctionName=arn('Web'),Principal=service+'.amazonaws.com',SourceArn=source)
Path('cloudpulse.json').write_text(json.dumps(dict(Resources=R,Outputs=dict(DashboardURL=dict(Value=sub('${Api.ApiEndpoint}/')))),indent=2))
