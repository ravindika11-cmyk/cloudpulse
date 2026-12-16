import json
from pathlib import Path
import re
import urllib.request
from hashlib import sha256


class DirectOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def verified_sites(config, fetch):
    if not isinstance(config, list) or len(config) > 2:
        raise ValueError('Expected up to two sites')
    result = []
    names = {'dashboard', 'health endpoint'}
    for site in config:
        name, url, token = (site[k] for k in ('name', 'url', 'token'))
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 ._-]{0,27}', name) or name.lower() in names:
            raise ValueError('Invalid or duplicate name')
        if not re.fullmatch(r'https://[a-z0-9-]+\.(github\.io|netlify\.app|vercel\.app|pages\.dev)/([a-zA-Z0-9_-]+/)*', url):
            raise ValueError('Unsupported site URL')
        if not re.fullmatch('[0-9a-f]{32}', token) or any(r['url'] == url for r in result):
            raise ValueError('Invalid verification code or duplicate URL')
        proof = url + 'cloudpulse-' + token + '.txt'
        try:
            with fetch(proof, timeout=8) as response:
                if response.status != 200 or response.read(256).strip() != token.encode():
                    raise ValueError('Verification content does not match')
        except (OSError, ValueError) as exc:
            raise ValueError(f'Verification failed for {name}. Check {proof}') from exc
        names.add(name.lower())
        result.append(dict(name=name, url=url))
    return result


def build():
    config_path = Path('monitors.json')
    config = json.loads(config_path.read_text(encoding='utf-8-sig')) if config_path.exists() else []
    sites = verified_sites(config, urllib.request.build_opener(DirectOnly()).open)
    html = Path('index.html').read_text(encoding='utf8')
    if sites:
        html = html.replace('/*CONFIG*/[]', json.dumps(sites))
    code = Path('app.py').read_text(encoding='utf8').replace("'__PAGE__'", repr(html))
    key = 'site' if not sites else 'site-' + sha256(json.dumps(sites).encode()).hexdigest()[:20]
    code = code.replace('EXTERNAL = []', 'EXTERNAL = ' + repr([s['url'] for s in sites]))
    code = code.replace("GROUP = 'site'", 'GROUP = ' + repr(key))
    print('Verified external monitors:', len(sites))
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
    template = json.dumps(dict(Resources=R,Outputs=dict(DashboardURL=dict(Value=sub('${Api.ApiEndpoint}/')))),indent=2)
    if len(template.encode()) > 51200:
        raise ValueError('Template too large. Shorten site URLs.')
    Path('cloudpulse.json').write_text(template, encoding='utf8')


if __name__ == "__main__":
    build()
