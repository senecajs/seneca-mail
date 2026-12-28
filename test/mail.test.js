/* Copyright (c) 2019 voxgig and other contributors, MIT License */
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

const Module = require('node:module')
const net = require('node:net')

const PluginValidator = require('seneca-plugin-validator')
const Seneca = require('seneca')
const Plugin = require('..')

test('validate', PluginValidator(Plugin, module))

test('happy', async () => {
  var si = await seneca_instance().ready()
  var address = 'alice@example.com'
  var res

  res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: address,
    content: {
      bar: 'BarraB',
    },
  })

  assert.equal(res.msg.code, 'foo')
  assert.ok(res.sent.message.includes('BarraB'))

  si.message('sys:mail,hook:render,code:foo', async function (msg) {
    return { html: `Foo ${msg.content.bar} ooF` }
  })

  res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: address,
    content: {
      bar: 'BarraB',
    },
  })

  assert.ok(res.sent.message.includes('Foo BarraB ooF'))

  await si.close()
})

test('owner-orbit', async () => {
  var si = await seneca_instance(
    { legacy: false },
    {
      history: false,
      logmail: false,
    },
  ).ready()
  var address = 'bob@example.com'
  var res

  si.message('sys:mail,hook:render,code:foo,owner:o01', async function (msg) {
    return { html: `Owner01 ${msg.content.foo}` }
  }).message('sys:mail,hook:render,code:foo,owner:o02', async function (msg) {
    return { html: `Owner02 ${msg.content.foo}` }
  })

  res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    owner: 'o01',
    orbit: 'zed',
    to: address,
    content: {
      foo: 'FOO',
    },
  })

  assert.equal(res.msg.code, 'foo')
  assert.equal(res.msg.owner, 'o01')
  assert.equal(res.msg.orbit, 'zed')
  assert.equal(res.template, 'foo~o01~zed')
  assert.ok(res.sent.message.includes('Owner01 FOO'))

  res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    owner: 'o02',
    to: address,
    content: {
      foo: 'FOO',
    },
  })

  assert.equal(res.msg.code, 'foo')
  assert.equal(res.msg.owner, 'o02')
  assert.ok(null == res.msg.orbit)
  assert.equal(res.template, 'foo~o02')
  assert.ok(res.sent.message.includes('Owner02 FOO'))

  await si.close()
})

test('history', async () => {
  var si = await seneca_instance(
    {},
    {
      logmail: false,
      makehist: ({ template, msg }) => ({ tmpl: template, who: msg.to }),
    },
  ).ready()

  var res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: 'carol@example.com',
    content: { bar: 'BarraB' },
  })

  // The history entity is saved without waiting.
  var list = []
  for (var i = 0; i < 50 && 0 === list.length; i++) {
    await new Promise((r) => setTimeout(r, 20))
    list = await si.entity('sys/mailhist').list$()
  }

  assert.equal(list.length, 1)
  assert.equal(list[0].mid, res.mid)
  assert.equal(list[0].template, 'foo')
  assert.equal(list[0].tmpl, 'foo')
  assert.equal(list[0].who, 'carol@example.com')

  // history:false on the message skips the entity.
  await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: 'dave@example.com',
    history: false,
    content: { bar: 'BarraB' },
  })
  await new Promise((r) => setTimeout(r, 50))
  list = await si.entity('sys/mailhist').list$()
  assert.equal(list.length, 1)

  await si.close()
})

test('email-options-pass-through', async () => {
  // The default message fields are passed to nodemailer.
  var si = await seneca_instance(
    {},
    {
      history: false,
      logmail: false,
      email: {
        message: { from: 'sender@example.com' },
      },
    },
  ).ready()

  var res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: 'erin@example.com',
    content: { bar: 'BarraB' },
  })

  assert.equal(res.sent.envelope.from, 'sender@example.com')
  assert.deepEqual(res.sent.envelope.to, ['erin@example.com'])
  assert.ok(res.sent.message.includes('BarraB'))

  await si.close()
})

test('parts', async () => {
  var si = await mail_instance({
    subjectPrefix: '[Test] ',
    message: { subject: 'default', cc: 'copy@example.com' },
  })
  var seen = []
  si.message('sys:mail,hook:render,code:parts', async function (msg) {
    seen.push(msg)
    return {
      subject: ' Hello ',
      html: '<style>p{color:red}</style><p>One</p><p>Two</p>',
    }
  })

  // The message has a subject, so none is rendered.
  var mail = await send(si, { code: 'parts', subject: 'mine' })
  assert.equal(mail.subject, '[Test] mine')
  assert.match(mail.html, /<p style="color: red;">One<\/p>/)
  assert.equal(mail.text, 'One\n\nTwo')
  assert.deepEqual(mail.cc, [{ address: 'copy@example.com', name: '' }])
  assert.deepEqual(seen.map((msg) => msg.part).sort(), ['html', 'text'])

  // The content reaches the hook as it was given.
  assert.deepEqual({ ...seen[0].content }, { bar: 1, __merge__: {} })
  assert.equal(seen[0].owner, null)
  assert.equal(seen[0].orbit, null)
  await si.close()

  si = await mail_instance({ htmlToText: false })
  si.message('sys:mail,hook:render,code:parts', async function () {
    return { subject: 'S', html: '<p>One</p>' }
  })
  mail = await send(si, { code: 'parts' })
  assert.equal(mail.subject, 'S')
  assert.equal(mail.html, '<p>One</p>')
  assert.equal(mail.text, undefined)
  await si.close()

  si = await mail_instance({ textOnly: true })
  si.message('sys:mail,hook:render,code:parts', async function () {
    return { html: '<p>One</p>' }
  })
  mail = await send(si, { code: 'parts' })
  assert.equal(mail.html, undefined)
  assert.equal(mail.text, 'One')
  await si.close()
})

test('template-names', async () => {
  var si = await mail_instance()
  si.message('sys:mail,hook:render', async function (msg) {
    var { code, owner, orbit } = msg
    return { text: JSON.stringify([code, owner, orbit]) }
  })

  var cases = [
    [{ code: 'a' }, 'a', ['a', null, null]],
    [{ code: 'a', owner: 'b' }, 'a~b', ['a', 'b', null]],
    [{ code: 'a', owner: 'b', orbit: 'c' }, 'a~b~c', ['a', 'b', 'c']],
    [{ code: 'a', orbit: 'c' }, 'a~~c', ['a', null, 'c']],
    [{ code: 'a~b~c' }, 'a~b~c', ['a', 'b', 'c']],
    // Values keep their type, so that they match typed patterns.
    [{ code: 1, owner: 2, orbit: 3 }, '1~2~3', [1, 2, 3]],
  ]
  for (var [msg, template, spec] of cases) {
    var res = await si.post('sys:mail,send:mail', {
      to: 'a@example.com',
      ...msg,
    })
    assert.equal(res.template, template)
    assert.deepEqual(JSON.parse(JSON.parse(res.sent.message).text), spec)
  }
  await si.close()
})

test('render-errors', async () => {
  var si = await mail_instance()
  si.message('sys:mail,hook:render,code:bad', async function () {
    return { ok: false, why: 'no-template' }
  }).message('sys:mail,hook:render,code:none', async function () {
    return null
  })

  await assert.rejects(
    send(si, { code: 'bad' }),
    /mail-render-failed: no-template/,
  )
  await assert.rejects(send(si, { code: 'none' }), /mail-empty: .* for none/)
  await si.close()
})

test('smtp', async (t) => {
  var lines = []
  var server = net.createServer((socket) => {
    socket.unref()
    var in_data = false
    var rest = ''
    socket.write('220 test\r\n')
    socket.on('data', (data) => {
      var parts = (rest + data).split('\r\n')
      rest = parts.pop()
      for (var line of parts) {
        lines.push(line)
        if (in_data) {
          in_data = '.' !== line
          if (!in_data) socket.write('250 stored\r\n')
        } else if ('DATA' === line) {
          in_data = true
          socket.write('354 go on\r\n')
        } else {
          socket.write('250 ok\r\n')
        }
      }
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())

  for (var name of ['smtp', 'smtp-transport']) {
    lines.length = 0
    var { port } = server.address()
    var si = await mail_instance({
      send: true,
      message: { from: 'sender@example.com' },
      transport: { name, options: { host: '127.0.0.1', port } },
    })
    si.message('sys:mail,hook:render,code:smtp', async function () {
      return { subject: 'Hi', html: '<p>One</p>' }
    })
    var res = await si.post('sys:mail,send:mail', {
      code: 'smtp',
      to: 'frank@example.com',
    })
    assert.equal(res.sent.response, '250 stored')
    assert.ok(lines.includes('MAIL FROM:<sender@example.com>'))
    assert.ok(lines.includes('RCPT TO:<frank@example.com>'))
    assert.ok(lines.includes('Subject: Hi'))
    assert.ok(lines.includes('Message-ID: <' + res.mid + '>'))
    assert.ok(lines.includes('<p>One</p>'))
    await si.close()
  }
})

test('transport-package', async (t) => {
  // Stands for a package such as nodemailer-sendgrid, which replies with a
  // list whose first item is the response of the service.
  var sent = []
  with_package(t, 'nodemailer-fake', (options) => ({
    name: 'fake',
    version: '1.0.0',
    send(mail, done) {
      sent.push([options, mail.data])
      done(null, [{ statusCode: 202, toJSON: () => ({ status: 202 }) }, {}])
    },
  }))

  var si = await mail_instance({
    send: true,
    transport: { name: 'fake', options: { key: 1 } },
  })
  var res = await si.post('sys:mail,send:mail', {
    code: 'foo',
    to: 'grace@example.com',
    content: { bar: 'BarraB' },
  })
  assert.deepEqual(sent[0][0], { key: 1 })
  assert.equal(sent[0][1].to, 'grace@example.com')
  assert.equal(res.status, 202)
  assert.deepEqual(res.result, { status: 202 })
  assert.ok(res.sent.message.includes('BarraB'))
  await si.close()
})

test('preview', async (t) => {
  var previews = []
  with_package(t, 'preview-email', async (...args) => {
    previews.push(args)
  })

  for (var preview of [true, { open: false }]) {
    var si = await mail_instance({ preview })
    await send(si, { code: 'foo' })
    await si.close()
  }
  assert.equal(previews.length, 2)
  assert.match(previews[0][0].html, /NO RENDER DEFINED FOR foo/)
  assert.deepEqual(previews[0][1], {})
  assert.deepEqual(previews[1][1], { open: false })
})

test('unknown-email-option', async () => {
  var si = Seneca({ log: 'silent', debug: { undead: true } }).test()
  var errors = []
  si.quiet().error((err) => errors.push(err.message))
  si.use('@seneca/entity').use(Plugin, { email: { juiceResources: {} } })
  await new Promise((r) => setTimeout(r, 200))
  assert.match(errors.join(), /juiceResources/)
})

// Make require(name) return a value, for the time of a test.
function with_package(t, name, value) {
  var load = Module._load
  Module._load = function (request) {
    return name === request ? value : load.apply(this, arguments)
  }
  t.after(() => (Module._load = load))
}

function mail_instance(email) {
  return seneca_instance(
    {},
    { history: false, logmail: false, email: email || {} },
  ).ready()
}

// Send a mail with the JSON transport, and return its fields.
async function send(si, msg) {
  var res = await si.post('sys:mail,send:mail', {
    to: 'alice@example.com',
    content: { bar: 1 },
    ...msg,
  })
  return JSON.parse(res.sent.message)
}

function seneca_instance(seneca_options, plugin_options) {
  return Seneca(seneca_options)
    .test()
    .use('@seneca/entity')
    .use(Plugin, plugin_options)
}
