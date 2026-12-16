import json
import os
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch, MagicMock


class Tests(unittest.TestCase):
    def setUp(self):
        self.resources = json.loads((Path(__file__).resolve().parents[1] / 'infrastructure/cloudpulse.json').read_text(encoding='utf8'))['Resources']
        code = self.resources['Web']['Properties']['Code']['ZipFile']
        env = patch.dict(os.environ, TABLE='history', PROFILES='profiles', BASE='https://example.org',
                         LOGIN='https://login.example.org', CLIENT='testclient')
        env.start()
        self.addCleanup(env.stop)
        self.app = {}
        with patch.dict('sys.modules', boto3=MagicMock()):
            exec(code, self.app)
        self.handler = self.app['handler']
        self.data = {}
        profiles = self.app['profiles'] = MagicMock()
        profiles.get_item.side_effect = lambda Key, **kw: deepcopy(self.data.get(Key['uid'], {}))
        profiles.put_item.side_effect = lambda Item, **kw: self.data.update({Item['uid']:dict(Item=deepcopy(Item))})
        profiles.scan.side_effect = lambda **kw: dict(Items=[deepcopy(x['Item']) for x in self.data.values()])
        self.app['history'] = MagicMock()
        self.check = self.app['check'] = MagicMock(return_value=dict(ok=True,ms=10))

    def call(self, user='A', status=200, **body):
        ctx = dict(http=dict(method='POST' if body else 'GET'),
                   authorizer=dict(jwt=dict(claims=dict(sub=user,token_use='access'))))
        if body:
            body.setdefault('revision',self.data.get(user,{}).get('Item',{}).get('revision','new'))
        result = self.handler(dict(rawPath='/me',requestContext=ctx,body=json.dumps(body)),None)
        self.assertEqual(result['statusCode'],status,result)
        return json.loads(result['body'])

    def add(self):
        return self.call(op='add',name='Portfolio',url='https://example.github.io/')['sites'][0]['id']

    def tick(self):
        self.check.reset_mock()
        self.handler({'scheduled':True},None)
        return self.check.call_count

    def test_public(self):
        self.assertIn('testclient',self.handler(dict(rawPath='/'),None)['body'])
        self.assertEqual(self.handler(dict(rawPath='/health'),None)['body'],'OK')
        self.assertEqual(self.handler(dict(rawPath='/me'),None)['statusCode'],401)
        for method in ['GET','POST']:
            self.assertEqual(self.resources['Me'+method]['Properties']['AuthorizationType'],'JWT')

    def test_owner(self):
        key=self.add()
        self.assertEqual(self.call('B')['sites'],[])
        self.call('B',400,op='delete',id=key,uid='A')
        self.assertEqual(len(self.call()['sites']),1)

    def test_verification(self):
        key=self.add()
        self.assertEqual(self.tick(),2)
        self.check.return_value=dict(ok=False,ms=1)
        self.call(status=400,op='verify',id=key)
        self.assertEqual(self.call()['sites'][0]['state'],'Pending')

    def test_lifecycle(self):
        key=self.add()
        self.call(op='verify',id=key)
        self.assertEqual(self.tick(),3)
        self.call(op='pause',id=key)
        self.assertEqual(self.tick(),2)
        self.call(op='resume',id=key)
        self.assertEqual(self.tick(),3)
        self.call(op='delete',id=key)
        self.assertEqual(self.tick(),2)
        self.assertEqual(self.call()['rows'],[])
        self.assertEqual(self.call()['sites'],[])

    def test_edit(self):
        key=self.add()
        self.call(op='verify',id=key)
        self.tick()
        result=self.call(op='edit',name='New',url='https://another.pages.dev/',id=key)
        self.assertEqual(result['sites'][0]['state'],'Pending')
        self.assertEqual(result['rows'],[])

    def test_invalid(self):
        self.call(status=400,op='add',name='Bad',url='http://example.com/')
        self.add()
        self.call(status=409,op='delete',revision='new')
        self.call(status=400,op='add',name='Portfolio',url='https://another.pages.dev/')

    def test_proof_content(self):
        ns={}
        code=self.resources['Web']['Properties']['Code']['ZipFile']
        with patch.dict('sys.modules', boto3=MagicMock()), patch('urllib.request.build_opener') as opener:
            exec(code,ns)
            response=opener.return_value.open.return_value.__enter__.return_value
            response.status=200
            response.read.return_value=b'abc'
            self.assertTrue(ns['check']('https://example.org/','abc')['ok'])
            self.assertFalse(ns['check']('https://example.org/','def')['ok'])

    def test_standalone_page(self):
        html = self.handler(dict(rawPath='/'), None)['body']
        self.assertNotIn('<script src=', html)
        self.assertNotIn('href="css/', html)
        for marker in ('<style>', 'function route(', 'function controls(', 'function plot(', 'boot();'):
            self.assertIn(marker, html)
        self.assertNotIn('__LOGIN__', html)
        self.assertNotIn('__CLIENT__', html)
