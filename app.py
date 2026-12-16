import os, time, json, urllib.request
import boto3

table = boto3.resource('dynamodb').Table(os.environ['TABLE'])
HTML = '__PAGE__'

def handler(event, context):
    if event.get('scheduled'):
        now = int(time.time())
        checks = []
        for path in ['/', '/health']:
            start = time.monotonic()
            try:
                with urllib.request.urlopen(os.environ['BASE'] + path, timeout=6) as response:
                    ok = response.status == 200 and bool(response.read(1))
            except OSError:
                ok = False
            checks.append(dict(ok=ok, ms=round((time.monotonic()-start)*1000)))
        table.put_item(Item=dict(pk='site', t=now, checks=checks, expires=now+86400))
        return
    path = event.get('rawPath')
    if path == '/':
        return dict(statusCode=200, headers={'content-type':'text/html; charset=utf-8'}, body=HTML)
    if path == '/health':
        return {'statusCode':200,'body':'OK'}
    if path == '/history':
        rows = table.query(KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p':'site'},
                           ScanIndexForward=False, Limit=36)['Items']
        return dict(statusCode=200, headers={'content-type':'application/json'}, body=json.dumps(rows[::-1], default=int))
    return {'statusCode':404,'body':'Missing'}
