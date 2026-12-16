import json
import os
import unittest
from unittest.mock import MagicMock, patch
from pathlib import Path


class CloudPulseTests(unittest.TestCase):
    def setUp(self):
        template = json.loads(Path('cloudpulse.json').read_text())
        code = template['Resources']['Web']['Properties']['Code']['ZipFile']
        scope = {}
        env = patch.dict(os.environ, TABLE='mock', BASE='https://example.org')
        env.start()
        self.addCleanup(env.stop)
        with patch.dict('sys.modules', boto3=MagicMock()):
            exec(code, scope)
        self.handler = scope['handler']
        self.table = scope['table']

    def test_routes(self):
        page = self.handler({'rawPath': '/'}, None)
        self.assertEqual(page['body'], Path('index.html').read_text(encoding='utf8'))
        self.assertEqual(self.handler({'rawPath': '/health'}, None)['body'], 'OK')
        self.assertEqual(self.handler({'rawPath': '/other'}, None)['statusCode'], 404)

    @patch('urllib.request.urlopen')
    def test_scheduled_check(self, request):
        response = MagicMock()
        response.__enter__.return_value.status = 200
        request.side_effect = [response, TimeoutError()]
        self.handler({'scheduled': True}, None)
        row = self.table.put_item.call_args.kwargs['Item']
        self.assertEqual([c['ok'] for c in row['checks']], [True, False])
        self.assertEqual(row['expires'] - row['t'], 86400)

    def test_history_order(self):
        self.table.query.return_value = {'Items': [{'t': 2}, {'t': 1}]}
        body = self.handler({'rawPath': '/history'}, None)['body']
        self.assertEqual(json.loads(body), [{'t': 1}, {'t': 2}])


class SiteTests(unittest.TestCase):
    def setUp(self):
        self.site = dict(name='Portfolio', url='https://example.github.io/home/', token='a'*32)
        self.fetch = MagicMock()
        self.response = self.fetch.return_value.__enter__.return_value
        self.response.status = 200
        self.response.read.return_value = b'a'*32

    def test_missing_proof(self):
        from build import verified_sites
        self.response.read.return_value = b'not the right code'
        with self.assertRaises(ValueError):
            verified_sites([self.site], self.fetch)

    def test_invalid_address(self):
        from build import verified_sites
        with self.assertRaises(ValueError):
            verified_sites([dict(self.site, url='https://example.com/')], self.fetch)
        self.fetch.assert_not_called()

    def test_verified_build_and_check(self):
        import build
        import tempfile
        from contextlib import chdir
        from shutil import copy
        with tempfile.TemporaryDirectory() as folder:
            for file in ('index.html', 'app.py'):
                copy(file, folder)
            with chdir(folder), patch('urllib.request.build_opener') as opener:
                opener.return_value.open = self.fetch
                Path('monitors.json').write_text(json.dumps([self.site]))
                build.build()
                code = json.loads(Path('cloudpulse.json').read_text())['Resources']['Web']['Properties']['Code']['ZipFile']
                self.assertNotIn(self.site['token'], code)
                scope = {}
                with patch.dict('sys.modules', boto3=MagicMock()), patch.dict(os.environ, BASE='https://example.org', TABLE='mock'), patch('urllib.request.urlopen', self.fetch):
                    exec(code, scope)
                    scope['handler']({'scheduled':True}, None)
                row = scope['table'].put_item.call_args.kwargs['Item']
                self.assertNotEqual(row['pk'], 'site')
                self.assertEqual(len(row['checks']), 3)
                self.fetch.assert_called_with(self.site['url'], timeout=4)
