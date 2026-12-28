/* Copyright (c) 2026 Richard Rodger and other contributors, MIT License */
'use strict'

const Fs = require('node:fs/promises')

const CssInline = require('@css-inline/css-inline-wasm')
const { decodeHTML } = require('entities')

module.exports = { inline_css, to_text }

let css_ready

// Move the rules of style elements into style attributes, because mail
// programs differ in their support of style elements. Rules that cannot be
// moved, such as `a:hover` and `@media`, stay in a style element.
async function inline_css(html) {
  if (!/<style/i.test(html)) {
    return html
  }

  css_ready =
    css_ready ||
    Fs.readFile(
      require.resolve('@css-inline/css-inline-wasm/index_bg.wasm'),
    ).then(CssInline.initWasm)
  await css_ready

  return CssInline.inline(html, {
    keepUninlinedCss: 'all',
    keepImportant: true,
    // Some mail programs need `width` and `bgcolor` attributes on tables.
    cssToAttributes: true,
  })
}

// Elements that start on a new line, and those with an empty line around them.
const LINES =
  'address article aside body div dd dl dt fieldset figcaption figure footer form header html li main nav section tr'.split(
    ' ',
  )
const PARAGRAPHS = 'blockquote h1 h2 h3 h4 h5 h6 hr ol p pre table ul'.split(
  ' ',
)

// The text version of an HTML mail.
function to_text(html) {
  const lines = []
  const lists = []
  const links = []
  let pre = 0
  let pre_start = false

  // The current line. It is only read when it ends, because reading a string
  // that grows in small parts copies it each time.
  let line, bullet, filled, last
  new_line()

  function new_line() {
    line = '' // Text of the line.
    bullet = false // The line starts with the bullet of a list item.
    filled = false // The line has text other than space, after the bullet.
    last = ' ' // Last character. A line starts as after a space.
  }

  function end_line() {
    lines.push(line.trimEnd())
    new_line()
  }

  function put(text) {
    if ('' === text) {
      return
    }
    line += text
    last = text.at(-1)
    filled = filled || '' !== text.trim()
    if (0 < links.length) {
      links.at(-1).text += text
    }
  }

  function start_block(paragraph) {
    // The first block in a list item continues the line of the bullet.
    if (bullet && !filled) {
      return
    }
    if (filled) {
      end_line()
    }
    new_line()
    if (paragraph && 0 < lines.length && '' !== lines.at(-1)) {
      lines.push('')
    }
  }

  function add_text(text) {
    if (!pre) {
      text = text.replace(/[\t\n\f\r ]+/g, ' ')
      return put(decode(' ' === last ? text.trimStart() : text))
    }

    // A line break right after the tag is not part of the text.
    if (pre_start) {
      text = text.replace(/^\r?\n/, '')
      pre_start = false
    }
    decode(text)
      .split(/\r?\n/)
      .forEach((part, i) => {
        if (0 < i) {
          end_line()
        }
        put(part)
      })
  }

  // A link is followed by its address, unless the address is its text.
  function end_link(link) {
    if (link && link.url && link.url !== link.text.trim()) {
      put((' ' === last ? '' : ' ') + `[${link.url}]`)
    }
  }

  for (const { text, name, close, attrs } of tokens(html)) {
    if (null != text) {
      add_text(text)
    } else if ('br' === name) {
      end_line()
    } else if ('td' === name || 'th' === name) {
      if (filled && ' ' !== last) {
        put(' ')
      }
    } else if ('img' === name) {
      add_text(attribute(attrs, 'alt'))
    } else if ('a' === name) {
      if (close) {
        end_link(links.pop())
      } else {
        links.push({ url: link_url(attrs), text: '' })
      }
    } else if ('li' === name) {
      if (bullet && !filled) {
        new_line()
      }
      start_block(false)
      if (!close) {
        const list = lists.at(-1) || {}
        const sign = list.ordered ? ++list.count + '.' : '*'
        line = '  '.repeat(Math.max(lists.length - 1, 0)) + ' ' + sign + ' '
        bullet = true
      }
    } else if (LINES.includes(name)) {
      start_block(false)
    } else if (PARAGRAPHS.includes(name)) {
      const list = 'ul' === name || 'ol' === name
      if (list && close) {
        lists.pop()
      }
      // A list inside a list has no empty lines around it.
      start_block(!(list && 0 < lists.length))
      if (list && !close) {
        const start = parseInt(attribute(attrs, 'start'), 10)
        lists.push({
          ordered: 'ol' === name,
          count: Number.isNaN(start) ? 0 : start - 1,
        })
      }
      if ('pre' === name) {
        pre = Math.max(pre + (close ? -1 : 1), 0)
        pre_start = !close
      }
      if ('hr' === name) {
        put('-'.repeat(40))
        start_block(true)
      }
    }
  }

  end_line()
  const from = lines.findIndex((line) => '' !== line)
  const to = lines.findLastIndex((line) => '' !== line)
  return lines.slice(Math.max(from, 0), to + 1).join('\n')
}

function decode(text) {
  return decodeHTML(text).replaceAll('\u00a0', ' ')
}

function link_url(attrs) {
  const url = decode(attribute(attrs, 'href')).trim()
  return url.startsWith('#') ? '' : url.replace(/^mailto:/i, '')
}

// The source of an attribute value, or an empty string.
function attribute(attrs, name) {
  const part = /([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g
  for (const found of attrs.matchAll(part)) {
    if (name === found[1].toLowerCase()) {
      return found[2] ?? found[3] ?? found[4] ?? ''
    }
  }
  return ''
}

// Split HTML into texts and tags. Comments, and elements whose content is not
// text for the reader, are left out. Reads the source once, from start to end.
function* tokens(html) {
  // Any other `<` is text.
  const markup = /<(?=[a-z/!?])/gi
  const tag = /<(\/?)([a-z][^\s/>]*)/iy
  let at = 0

  while (at < html.length) {
    markup.lastIndex = at
    const next = markup.exec(html)
    const start = next ? next.index : html.length
    if (at < start) {
      yield { text: html.slice(at, start) }
    }
    if (!next) {
      return
    }

    tag.lastIndex = start
    const found = tag.exec(html)

    // A comment, a doctype, or a broken tag.
    if (!found) {
      at = html.startsWith('<!--', start)
        ? after(html, '-->', start + 4)
        : after(html, '>', start)
      continue
    }

    const name = found[2].toLowerCase()
    const close = '/' === found[1]
    const end = tag_end(html, tag.lastIndex)

    yield { name, close, attrs: html.slice(tag.lastIndex, end - 1) }
    at = end

    if (!close && ['script', 'style', 'title', 'template'].includes(name)) {
      const closing = new RegExp('</' + name + '[\\s/>]', 'gi')
      closing.lastIndex = at
      const found = closing.exec(html)
      at = found ? found.index : html.length
    }
  }
}

// The position after the next `mark`, or the end.
function after(html, mark, from) {
  const found = html.indexOf(mark, from)
  return found < 0 ? html.length : found + mark.length
}

// The position after the `>` that ends a tag. Attribute values can contain `>`.
function tag_end(html, from) {
  const part = /=\s*(?:"[^"]*"|'[^']*')|>/g
  part.lastIndex = from
  for (let found; (found = part.exec(html));) {
    if ('>' === found[0]) {
      return part.lastIndex
    }
  }
  return html.length + 1
}
