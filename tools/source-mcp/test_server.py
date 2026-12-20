import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


SOURCE = {"bookSourceName": "Fixture", "bookSourceUrl": "https://example.com", "ruleSearchUrl": "/search?q=searchKey&page=searchPage"}
SEARCH = '<article><h3>Test Book</h3><a href="/book/1">open</a></article>'
DETAIL = '<h1>Test Book</h1><div class="author">A</div><div id="chapters"><a href="/chapter/1">One</a></div>'
CONTENT = '<div id="content"><p>Hello reader.</p><script>bad()</script><p>Another paragraph.</p></div>'


def page(html, url):
    return {"html": html, "url": url, "status": 200, "bytes": len(html.encode()), "sha256": "fixture", "checkedAt": "fixture"}


class RulesTest(unittest.TestCase):
    def test_css_fallback_and_attributes(self):
        self.assertEqual(server.value('<a href="/x"><span>Test</span></a>', 'h1@text|a@text'), "Test")
        self.assertEqual(server.value('<a href="/x">Test</a>', '@href'), "/x")
        self.assertEqual(server.value('<a href="/x">Test</a>', 'href'), "/x")
        self.assertEqual(server.value('<p>hello <b>world</b></p>', 'p@ownText'), "hello")

    def test_css_legacy_chain_and_union(self):
        html = '<section id="chapters"><a href="1">1</a><a href="2">2</a></section>'
        self.assertEqual(len(server.nodes(html, 'id.chapters@a&&#chapters a')), 2)
        self.assertEqual(server.value(html, 'id.chapters@a@href'), '12')

    def test_regex_groups(self):
        self.assertEqual(server.nodes('a12 a34', r'regex:a(\d+)'), ['a12', 'a34'])
        self.assertEqual(server.nodes('a12 a34', r'regex:a(\d+)##1'), ['12', '34'])
        with self.assertRaises(ValueError):
            server.nodes('a12', r'regex:a(\d+)##2')

    def test_regex_timeout(self):
        with self.assertRaises(TimeoutError):
            server.nodes('a' * 20000 + '!', r'regex:(a+)+$')

    def test_json_arrays_and_wildcards(self):
        document = '{"data":{"items":[{"title":"A"},{"title":"B"}]}}'
        self.assertEqual(server.nodes(document, 'json:$.data.items[*].title'), ['A', 'B'])
        self.assertEqual(server.value(document, '$.data.items[1].title'), 'B')
        self.assertEqual(len(server.nodes(document, 'json:data.items')), 2)
        self.assertEqual(server.value(document, 'json:missing'), '')

    def test_json_fallback_and_quoted_keys(self):
        document = '{"original":[],"translated":["One","Two"]}'
        self.assertEqual(server.nodes(document, 'json:original|json:translated'), ['One', 'Two'])
        self.assertEqual(server.value(document, "json:$['translated'][0]"), 'One')

    def test_template_urls(self):
        self.assertEqual(server.value('{"providerId":"local","novelId":"a b"}', 'template:/api/{providerId}/{novelId}'), '/api/local/a%20b')
        self.assertEqual(server.value('{"chapterId":"first"}', 'template:{bookUrl}/chapter/{chapterId}', 'https://example.com/book'), 'https://example.com/book/chapter/first')
        self.assertEqual(server.value('{"title":"Volume heading"}', 'template:{bookUrl}/chapter/{chapterId}', 'https://example.com/book'), '')

    def test_css_delimiters_inside_literals(self):
        html = '<a data-title="a|b@c" href="/one">Matched</a>'
        self.assertEqual(server.value(html, 'a[data-title="a|b@c"]@attr(href)|h1@text'), '/one')
        self.assertEqual(len(server.nodes(html, 'a[data-title="a|b@c"]')), 1)

    def test_no_javascript(self):
        for rule in ['@js: fetch("x")', '<js>x</js>', 'JavaScript:run()']:
            with self.assertRaises(ValueError):
                server.value('anything', rule)

    def test_source_normalization(self):
        result = server.normalize({'name': 'Nested', 'baseUrl': 'https://example.com', 'enabled': False,
                                   'ruleSearch': {'bookList': 'article', 'name': 'h2@text'},
                                   'ruleContent': {'content': '#main@html'}})
        self.assertEqual(result['ruleSearchList'], 'article')
        self.assertEqual(result['ruleBookContent'], '#main@html')
        self.assertFalse(result['enable'])

    def test_legacy_post_options(self):
        result = server.normalize({**SOURCE, 'ruleSearchUrl': '/search,{"method":"POST","body":"q=searchKey","headers":{"X-Test":"1"}}'})
        self.assertEqual(result['searchMethod'], 'POST')
        self.assertEqual(result['ruleSearchUrl'], '/search')
        self.assertEqual(result['headers'], {'X-Test': '1'})

    def test_validator(self):
        self.assertTrue(server.validate(SOURCE)['valid'])
        self.assertFalse(server.validate({**SOURCE, 'ruleSearchName': '@js: evil()'})['valid'])
        self.assertFalse(server.validate({**SOURCE, 'bookSourceUrl': 'file:///tmp'})['valid'])
        self.assertFalse(server.validate({**SOURCE, 'ruleBookContentDecoder': 'decoder'})['valid'])
        self.assertFalse(server.validate({**SOURCE, 'ruleSearchList': 'a['})['valid'])

    def test_bundle_shapes_and_limits(self):
        self.assertEqual(len(server.bundle_items({'sources': [SOURCE]})), 1)
        self.assertEqual(len(server.bundle_items('\ufeff' + json.dumps(SOURCE))), 1)
        with self.assertRaises(ValueError):
            server.bundle_items([SOURCE] * 501)

    def test_public_addresses_only(self):
        with patch.object(server.socket, 'getaddrinfo', return_value=[(2, 1, 6, '', ('127.0.0.1', 80))]):
            with self.assertRaises(ValueError):
                server.public_url('https://example.com')
        for target in ['file:///x', 'https://name:secret@example.com']:
            with self.assertRaises(ValueError):
                server.absolute('', target)

    def test_complete_pipeline(self):
        with patch.object(server, 'fetch', side_effect=[page(SEARCH, 'https://example.com/search'), page(DETAIL, 'https://example.com/book/1'), page(CONTENT, 'https://example.com/chapter/1')]) as mocked:
            result = server.test_source(SOURCE, query='Hello world')
        self.assertEqual(result['status'], 'passed')
        self.assertEqual([x['stage'] for x in result['stages']], ['search', 'detail', 'toc', 'content'])
        self.assertIn('Hello+world', mocked.call_args_list[0].args[0])
        self.assertGreater(result['stages'][-1]['characters'], 20)
        self.assertNotIn('Hello reader', json.dumps(result))

    def test_json_pipeline_post_and_page_offset(self):
        source = {**SOURCE, 'searchMethod': 'POST', 'searchBody': 'q=searchKey&page=searchPage', 'searchPageOffset': -1,
                  'ruleSearchList': 'json:items', 'ruleSearchName': 'json:title', 'ruleSearchNoteUrl': 'template:/api/book/{id}',
                  'ruleBookName': 'json:title', 'ruleBookAuthor': 'json:author', 'ruleChapterList': 'json:chapters',
                  'ruleChapterName': 'json:title', 'ruleChapterUrl': 'template:{bookUrl}/chapter/{id}',
                  'ruleBookContent': 'json:translated|json:original'}
        search = '{"items":[{"title":"Test","id":"1"}]}'
        detail = '{"title":"Test","chapters":[{"title":"Volume"},{"title":"One","id":"2"}]}'
        chapter = '{"translated":[],"original":["One <literal>.","Two."]}'
        with patch.object(server, 'fetch', side_effect=[page(search, 'https://example.com/search'), page(detail, 'https://example.com/api/book/1'), page(chapter, 'https://example.com/api/book/1/chapter/2')]) as mocked:
            result = server.test_source(source, query='Test')
        self.assertEqual(result['status'], 'passed', result)
        self.assertEqual(mocked.call_args_list[0].args[2:], ('POST', 'q=Test&page=0'))
        self.assertEqual(mocked.call_args_list[-1].args[0], 'https://example.com/api/book/1/chapter/2')
        self.assertEqual(result['stages'][-1]['characters'], len('One <literal>.\n\nTwo.'))

    def test_failed_search_not_passed(self):
        with patch.object(server, 'fetch', return_value=page('<h1>Challenge</h1>', 'https://example.com')):
            result = server.test_source(SOURCE, query='test')
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(result['stages'][0]['stage'], 'search')

    def test_detail_only_is_partial(self):
        with patch.object(server, 'fetch', side_effect=[page(DETAIL, 'https://example.com/book/1'), page(CONTENT, 'https://example.com/chapter/1')]):
            result = server.test_source(SOURCE, book_url='/book/1')
        self.assertEqual(result['status'], 'partial')
        self.assertEqual(result['stages'][0]['status'], 'skipped')

    def test_pagination_cycle_is_failure(self):
        source = {**SOURCE, 'ruleChapterUrlNext': '.next@href'}
        html = DETAIL + '<a class="next" href="/book/1">Next</a>'
        with patch.object(server, 'fetch', return_value=page(html, 'https://example.com/book/1')):
            result = server.test_source(source, book_url='/book/1')
        self.assertEqual(result['status'], 'failed')
        self.assertIn('cycle', result['stages'][-1]['error'])

    def test_bounded_toc_is_partial(self):
        source = {**SOURCE, 'ruleChapterUrlNext': '.next@href'}
        html = DETAIL + '<a class="next" href="/book/1?page=2">Next</a>'
        with patch.object(server, 'fetch', side_effect=[page(SEARCH, 'https://example.com/search'), page(html, 'https://example.com/book/1'), page(CONTENT, 'https://example.com/chapter/1')]):
            result = server.test_source(source, query='test', max_pages=1)
        self.assertEqual(result['status'], 'partial')
        self.assertTrue(result['stages'][2]['paginationTruncated'])

    def test_export_boundaries_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'EXPORT_DIR', Path(directory)):
            result = server.export_sources([SOURCE], 'test.json')
            self.assertTrue(result['written'])
            with self.assertRaises(FileExistsError):
                server.export_sources([SOURCE], 'test.json')
            with self.assertRaises(ValueError):
                server.export_sources([SOURCE], '../outside.json')
            self.assertFalse(server.export_sources([{**SOURCE, 'ruleBookContent': '@js: x'}], 'invalid.json')['written'])


class MCPProtocolTest(unittest.IsolatedAsyncioTestCase):
    async def test_real_stdio_handshake_and_call(self):
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client
        parameters = StdioServerParameters(command=sys.executable, args=[str(Path(server.__file__).resolve())])
        async with stdio_client(parameters) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                listed = await session.list_tools()
                self.assertEqual({x.name for x in listed.tools}, {'fetch_page', 'validate_sources', 'test_rule', 'test_source', 'export_sources'})
                result = await session.call_tool('test_rule', {'rule': 'h1@text', 'document': '<h1>Working</h1>'})
                self.assertFalse(result.isError)
                self.assertIn('Working', result.content[0].text)


if __name__ == '__main__':
    unittest.main()
