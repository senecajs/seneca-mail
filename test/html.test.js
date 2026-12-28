/* Copyright (c) 2026 Richard Rodger and other contributors, MIT License */
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

const { inline_css, to_text } = require('../lib/html')

test('inline_css', async () => {
  // Without a style element nothing changes.
  for (const html of ['', 'text', '<p class="x">&eacute;</p>']) {
    assert.equal(await inline_css(html), html)
  }

  const html = await inline_css(`<!DOCTYPE html><html><head><style>
    p { color: red }
    .b { margin: 0 !important }
    td { width: 10px }
    a:hover { color: blue }
    @media (max-width: 600px) { p { color: green } }
    </style></head><body><p class="b">x</p><p style="color:black">y</p>
    <table><tr><td>z</td></tr></table><a href="/">a</a></body></html>`)

  assert.match(html, /^<!DOCTYPE html>/)
  assert.match(html, /<p class="b" style="color: red;margin: 0 !important;">x/)
  assert.match(html, /<p style="color: black">y/)
  assert.match(html, /<td width="10" style="width: 10px;">z/)

  // These rules cannot be style attributes.
  assert.match(html, /<style>[^]*a:hover[^]*@media[^]*<\/style>/)
})

test('to_text', () => {
  const cases = [
    ['', ''],
    ['just text', 'just text'],
    ['  a \n b  ', 'a b'],
    ['<p>One <b>two</b>\n three</p><p>four</p>', 'One two three\n\nfour'],
    ['a<br>b<br/><br>c<hr>d', `a\nb\n\nc\n\n${'-'.repeat(40)}\n\nd`],
    ['<div>a</div><div><span>b</span> <i>c</i></div>', 'a\nb c'],
    ['<h1>A &amp; B</h1>&eacute;&nbsp;&#8364; &lt;b&gt;', 'A & B\n\né € <b>'],
    [
      'x<ul><li>a<ul><li>b</li></ul></li><li><p>c</p></li></ul>y',
      'x\n\n * a\n   * b\n * c\n\ny',
    ],
    ['<ol><li>a</li><li>b</li></ol>', ' 1. a\n 2. b'],
    ['<ul><li>a</li><li></li></ul>b', ' * a\n\nb'],
    [
      '<table><tr><th>A</th><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>',
      'A B\n1 2',
    ],
    ['p<pre>\na  b\n  c</pre>q', 'p\n\na  b\n  c\n\nq'],
    [
      '<a href="https://e.com/?a=1&amp;b=2">go</a> on',
      'go [https://e.com/?a=1&b=2] on',
    ],
    ["<a class=x href='https://e.com'>https://e.com</a>", 'https://e.com'],
    [
      '<a href=mailto:x@e.com>x@e.com</a> <a href="#top">up</a> <a>no</a>',
      'x@e.com up no',
    ],
    ['<a href="https://e.com"><img src="logo.png"></a>', '[https://e.com]'],
    [
      '<a href="https://e.com"><img src="logo.png" alt="Our &amp; logo"></a>',
      'Our & logo [https://e.com]',
    ],
    ['<p>a<img alt=" b  c ">d<IMG ALT=e></p>', 'a b c de'],
    [
      '<a title="Use href=old if needed" data-href="x" href="https://e.com/reset">reset</a>',
      'reset [https://e.com/reset]',
    ],
    [
      '<ol start="4"><li>a</li><li>b</li></ol><ol start=x><li>c</li></ol>',
      ' 4. a\n 5. b\n\n 1. c',
    ],
    [
      '<title>t</title><style>p > a {}</style><script>"<p>no</p>"</script>a<!-- <b>c</b> -->b',
      'ab',
    ],
    ['<img alt="a > b" src="x">y', 'a > by'],
    // Broken HTML.
    ['1 < 2 & 3 > 2', '1 < 2 & 3 > 2'],
    ['a</p></li></ul></a></pre>b', 'a\n\nb'],
    ['a<!-- b', 'a'],
    ['a<b class="', 'a'],
    ['a<style>b', 'a'],
    ['a<!b>c</ d>e', 'ace'],
  ]
  for (const [html, text] of cases) {
    assert.equal(to_text(html), text, html)
  }
})

test('to_text-time', { timeout: 11111 }, () => {
  // Broken HTML does not take more than linear time.
  const parts = [
    '<a ',
    '<!--',
    '<a ="',
    '<script>',
    '<div>',
    '<',
    '&',
    ' ',
    '<b>x</b>',
    '<a href="x">y</a>',
    '<a href="x">y',
    '<td>x',
    '<li>x',
    '<br>',
    '<pre>x',
    '<img alt="x">',
    '<ol start="2">',
  ]
  for (const part of parts) {
    const start = performance.now()
    to_text(part.repeat(100000))
    assert.ok(performance.now() - start < 2000, part)
  }

  // Also for one tag with many attributes.
  for (const part of ['a ', 'a="b" ', 'href', '= ', "'"]) {
    const start = performance.now()
    to_text('<a ' + part.repeat(100000) + '>x</a>')
    assert.ok(performance.now() - start < 2000, part)
  }
})
