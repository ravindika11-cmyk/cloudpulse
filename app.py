import concurrent.futures
import json
import os
import re
import secrets
import time
import urllib.request
from http.client import HTTPException

import boto3

db = boto3.resource('dynamodb')
history = db.Table(os.environ['TABLE'])
profiles = db.Table(os.environ['PROFILES'])
HTML = '__PAGE__'
SITE = re.compile(r'https://[a-z0-9-]{1,63}\.(github\.io|netlify\.app|vercel\.app|pages\.dev)/([a-zA-Z0-9_-]+/)*')


class DirectOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def check(url, proof=None):
    start = time.monotonic()
    try:
        opener = urllib.request.build_opener(DirectOnly())
        with opener.open(url, timeout=3) as response:
            data = response.read(256 if proof else 1)
            ok = response.status == 200 and (data.strip() == proof.encode() if proof else bool(data))
    except (OSError, HTTPException, ValueError):
        ok = False
    return dict(ok=ok, ms=round((time.monotonic()-start)*1000))


def reply(data, status=200):
    return dict(statusCode=status, headers={'content-type':'application/json','cache-control':'no-store'},
                body=json.dumps(data, default=int))


def save(profile):
    previous = profile['revision']
    profile['revision'] = secrets.token_hex(16)
    try:
        profiles.put_item(Item=profile, ConditionExpression='attribute_not_exists(#uid) OR #rev = :old',
                          ExpressionAttributeNames={'#uid':'uid','#rev':'revision'}, ExpressionAttributeValues={':old':previous})
        return True
    except profiles.meta.client.exceptions.ConditionalCheckFailedException:
        return False


def manage(event):
    ctx = event.get('requestContext', {})
    claims = ctx.get('authorizer', {}).get('jwt', {}).get('claims', {})
    uid = claims.get('sub')
    if not uid or claims.get('token_use') != 'access':
        return reply('Please sign in.', 401)
    profile = profiles.get_item(Key={'uid':uid}, ConsistentRead=True).get(
        'Item', dict(uid=uid, revision='new', sites=[], rows=[]))
    if ctx['http']['method'] == 'POST':
        try:
            if len(event['body']) > 2048:
                raise ValueError('Request too large.')
            body = json.loads(event['body'])
            if not isinstance(body, dict):
                raise ValueError('Invalid request.')
            if body.get('revision') != profile['revision']:
                return reply('Dashboard changed. Refresh and retry.', 409)
            change(profile, body)
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            return reply(str(exc)[:120], 400)
        if not save(profile):
            return reply('Refresh and retry.', 409)
    return reply({k:profile[k] for k in ('revision','sites','rows')})


def change(profile, body):
    sites = profile['sites']
    op = body['op']
    site = next((s for s in sites if s['id'] == body.get('id')), None)
    if op != 'add' and not site:
        raise ValueError('Monitor not found.')
    if op in ('add','edit'):
        name, url = body['name'].strip(), body['url']
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 ._-]{0,27}', name):
            raise ValueError('Invalid name.')
        if len(url) > 220 or not SITE.fullmatch(url):
            raise ValueError('Unsupported HTTPS address.')
        if name.lower() in ('dashboard','health endpoint') or any(
                s is not site and (s['name'].lower()==name.lower() or s['url']==url) for s in sites):
            raise ValueError('Use a unique name and URL.')
        if op == 'add':
            if len(sites) >= 2:
                raise ValueError('Two personal monitors allowed.')
            site = dict(id=secrets.token_hex(12))
            sites.append(site)
        if url != site.get('url'):
            site.update(url=url, token=secrets.token_hex(16), state='Pending')
        site['name'] = name
    elif op in ('verify','resume'):
        if site['state'] != ('Pending' if op=='verify' else 'Paused'):
            raise ValueError('Refresh before retrying.')
        token = site['token']
        if not check(site['url']+'cloudpulse-'+token+'.txt', token)['ok']:
            raise ValueError('Verification failed. Publish the exact file in the website directory first.')
        site['state'] = 'Active'
    elif op == 'pause' and site['state']=='Active':
        site['state'] = 'Paused'
    elif op == 'delete':
        sites.remove(site)
    else:
        raise ValueError('Unsupported action.')
    # Retain measurements for other monitors when membership changes.
    for row in profile['rows']:
        if op=='delete' or (op=='edit' and site['state']=='Pending'):
            row['values'].pop(site['id'], None)
    profile['rows'] = [r for r in profile['rows'] if r['values']]


def scheduled():
    now = int(time.time())
    base = os.environ['BASE']
    checks = [check(base+'/'), check(base+'/health')]
    history.put_item(Item=dict(pk='site', t=now, checks=checks, expires=now+86400))
    options = dict(ConsistentRead=True, Limit=40)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        while True:
            page = profiles.scan(**options)
            jobs = []
            for profile in page['Items']:
                tasks = {s['id']:pool.submit(check, s['url']) for s in profile['sites'] if s['state']=='Active'}
                if tasks:
                    jobs.append((profile,tasks))
            for profile, tasks in jobs:
                values = {k:v.result() for k,v in tasks.items()}
                profile['rows'] = (profile['rows']+[dict(t=now,values=values)])[-36:]
                save(profile)  # Discard this round if the owner changed the profile.
            if 'LastEvaluatedKey' not in page:
                return
            options['ExclusiveStartKey'] = page['LastEvaluatedKey']


def handler(event, context):
    if event.get('scheduled'):
        return scheduled()
    path = event.get('rawPath')
    if path == '/':
        html = HTML.replace('__LOGIN__', os.environ['LOGIN']).replace('__CLIENT__', os.environ['CLIENT'])
        return dict(statusCode=200,headers={'content-type':'text/html; charset=utf-8',
                    'referrer-policy':'no-referrer','cache-control':'no-store','x-frame-options':'DENY'},body=html)
    if path == '/health':
        return dict(statusCode=200,body='OK')
    if path == '/me':
        return manage(event)
    if path == '/history':
        rows = history.query(KeyConditionExpression='pk = :p', ExpressionAttributeValues={':p':'site'},
                             ScanIndexForward=False, Limit=36)['Items']
        return reply([r for r in rows[::-1] if len(r['checks'])==2])
    return reply('Missing',404)
