/* Copyright (c) 2013-2020 Richard Rodger and other contributors, MIT License */
'use strict'

const Crypto = require('node:crypto')
const Nodemailer = require('nodemailer')

const { inline_css, to_text } = require('./lib/html')

module.exports = mail
module.exports.defaults = ({ valid }) => ({
  // Test mode.
  test: false,

  // Save mail history to `sys/mailhist` entity.
  history: true,

  // Add properties to `sys/mailhist` entity.
  makehist: function makehist() {},

  // Log mail sending at info level.
  logmail: true,

  // How mails are made and sent.
  email: {
    // NOTE: for safety the default is to not send email
    send: false,

    // Preview email: true, or the options of the preview-email package.
    preview: valid.One(false, valid.Open({})),

    // Default message fields for nodemailer, such as `from`.
    message: valid.Open({}),

    // Name and options of the nodemailer transport.
    transport: valid.Skip({
      name: String,
      options: valid.Any(),
    }),

    // Text to put before each subject.
    subjectPrefix: '',

    // Send only the text version.
    textOnly: false,

    // Make a text version from the html version, if there is none.
    htmlToText: true,
  },
})

function mail(options) {
  var seneca = this
  var root = seneca.root
  var email = options.email
  var transport
  var preview

  seneca
    .message('sys:mail,send:mail', send_mail)
    .message('sys:mail,hook:render', hook_render)

  seneca.prepare(async function () {
    // SMTP on this machine is the default of nodemailer.
    transport = make_transport(email.transport || { name: 'smtp' })
    if (!email.send) {
      transport = Nodemailer.createTransport({ jsonTransport: true })
    }
    if (email.preview) {
      preview = load_preview()
    }
  })

  function make_transport({ name, options }) {
    // SMTP is part of nodemailer.
    if ('smtp' === name || 'smtp-transport' === name) {
      return Nodemailer.createTransport(options || {})
    }
    var made = load('nodemailer-' + name)(options)
    return 'function' === typeof made.sendMail
      ? made
      : Nodemailer.createTransport(made)
  }

  function load_preview() {
    try {
      return load('preview-email')
    } catch (err) {
      if ('MODULE_NOT_FOUND' !== err.code) {
        throw err
      }
      throw new Error(
        'mail: the option email.preview needs the package preview-email, ' +
          'which is not installed',
      )
    }
  }

  function load(name) {
    var loaded = require(name)
    return loaded.default || loaded
  }

  // The parts of the mail: subject, html and text.
  async function render_mail(msg, template, content) {
    // A code can be a template name: code~owner~orbit.
    var names = String(msg.code).split('~')
    var spec = {
      code: 1 < names.length ? names[0] : msg.code,
      owner: msg.owner ?? names[1],
      orbit: msg.orbit ?? names[2] ?? null,
    }
    // An empty owner stands for no owner in a template name.
    spec.owner = '' === spec.owner ? null : (spec.owner ?? null)

    var message = {
      ...email.message,
      messageId: Crypto.randomUUID(),
    }
    for (var field of ['to', 'from', 'subject']) {
      message[field] = msg[field] ?? message[field]
    }

    await Promise.all(
      ['subject', 'html', 'text'].map(async function (part) {
        if (message[part] || null == msg.code) {
          return
        }

        // TODO: how to make this action specific?
        var res = await root.post('sys:mail,hook:render', {
          ...spec,
          part,
          content,
          merge: content.__merge__,
        })

        if (res && false === res.ok) {
          throw new Error('mail-render-failed: ' + res.why)
        }

        var out = res && res[part]
        if (out) {
          message[part] = 'html' === part ? await inline_css(out) : out
        }
      }),
    )

    if (message.subject) {
      message.subject = (email.subjectPrefix + message.subject).trim()
    }
    if (email.htmlToText && message.html && !message.text) {
      message.text = to_text(message.html)
    }
    if (email.textOnly) {
      delete message.html
    }

    var blank = ['subject', 'html', 'text'].every(
      (part) => !message[part] || !String(message[part]).trim(),
    )
    if (blank && !(message.attachments && message.attachments.length)) {
      throw new Error('mail-empty: no subject, html or text for ' + template)
    }

    return message
  }

  async function send_mail(msg, meta) {
    // NOTE: rendering and merging are performed by implementing hook:render yourself
    var content = msg.content // content to merge
    var merge = msg.merge || {} // merge rules

    // Template format is code~owner~orbit
    var template = msg.code
    if (null != msg.owner) {
      template = template + '~' + msg.owner
    }
    if (null != msg.orbit) {
      template =
        template +
        // NOTE: empty owner may be needed
        (null != msg.owner ? '' : '~') +
        '~' +
        msg.orbit
    }

    var message = await render_mail(msg, template, {
      ...content,
      __merge__: merge,
    })
    // TODO: support domain suffix?
    var messageId = message.messageId

    if (preview) {
      await preview(message, true === email.preview ? {} : email.preview)
    }

    var sent = await transport.sendMail(message)

    // Some transports, such as sendgrid, reply with a list.
    var is_list = Array.isArray(sent)
    var reply = is_list ? sent[0] : sent
    var statusCode = (reply && reply.statusCode) || 0

    // NOTE: avoid sending internal objects back (sendgrid issue)
    var sentdesc = is_list
      ? { message: message.html || '' }
      : { ...sent, originalMessage: message }

    var result =
      reply && 'function' === typeof reply.toJSON
        ? reply.toJSON()
        : { messageId, statusCode }

    var savehist =
      (options.history && false !== msg.history) ||
      (!options.history && true === msg.history)

    var when = Date.now()

    if (savehist) {
      // do not wait
      seneca
        .entity('sys/mailhist')
        .data$({
          ...msg,
          template,
          when,
          mid: messageId,
          status: statusCode,
          sent: sentdesc,
          result,
          ...options.makehist({ msg, meta, template, sent, result, when }),
        })
        .save$()
    }

    if (options.logmail) {
      seneca.log.info({
        notice: 'email-sent',
        data: {
          ...msg,
          template,
          when,
          mid: messageId,
          status: statusCode,
        },
      })
    }

    return {
      msg,
      sent: sentdesc,
      result,
      template,
      mid: messageId,
      status: statusCode,
    }
  }

  async function hook_render(msg) {
    return {
      html:
        'NO RENDER DEFINED FOR ' +
        msg.code +
        ', content was: ' +
        JSON.stringify(msg.content),
    }
  }
}
