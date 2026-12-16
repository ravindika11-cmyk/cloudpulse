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
