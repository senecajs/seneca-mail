# @seneca/mail

[![npm version](https://img.shields.io/npm/v/@seneca/mail.svg)](https://npmjs.com/package/@seneca/mail)
[![build](https://github.com/senecajs/seneca-mail/actions/workflows/build.yml/badge.svg)](https://github.com/senecajs/seneca-mail/actions/workflows/build.yml)
[![Known Vulnerabilities](https://snyk.io/test/github/senecajs/seneca-mail/badge.svg)](https://snyk.io/test/github/senecajs/seneca-mail)
[![Coverage Status](https://coveralls.io/repos/github/senecajs/seneca-mail/badge.svg?branch=main)](https://coveralls.io/github/senecajs/seneca-mail?branch=main)
[![DeepScan grade](https://deepscan.io/api/teams/5016/projects/12281/branches/187929/badge/grade.svg)](https://deepscan.io/dashboard#view=project&tid=5016&pid=12281&bid=187929)

| ![Voxgig](https://www.voxgig.com/res/img/vgt01r.png) | This open source module is sponsored and supported by [Voxgig](https://www.voxgig.com). |
|---|---|

## Install

```
npm install seneca@^4 @seneca/entity @seneca/mail
```

Requires Node.js 24 or later and Seneca 4. The mail history (option
`history`, on by default) is saved as `sys/mailhist` entities, so it needs
`@seneca/entity` 29 or later and a store. `@seneca/entity` loads its
in-memory store by default.

## Quick Example

```
seneca
  .use('@seneca/entity')
  .use('@seneca/mail', {
    email: { send: true }
  })
```
## More Examples

See [test/](test/) for usage examples.

## Motivation

Send emails with templates from Seneca microservices.

## Support

If you're using this module and need help, you can:

- Post a [github issue](https://github.com/senecajs/seneca-mail/issues)
- Tweet to [@senecajs](http://twitter.com/senecajs)
- Ask on the [Gitter](https://gitter.im/senecajs/seneca)


## API

### Options

* `test` : boolean <i><small>false</small></i>
 : Test mode.
* `history` : boolean <i><small>true</small></i>
 : Save mail history to `sys/mailhist` entity.
* `makehist` : function <i><small></small></i>
 : Add properties to `sys/mailhist` entity.
* `logmail` : boolean <i><small>true</small></i>
 : Log mail sending at info level.
* `email.send` : boolean <i><small>false</small></i>
 : Send email (for safety, off by default).
* `email.preview` : boolean | object <i><small>false</small></i>
 : Preview email, see [Preview](#preview).
* `email.message` : object
 : Default message fields for nodemailer, such as `from`.
* `email.transport` : object
 : Name and options of the transport, see [Sending](#sending).
* `email.subjectPrefix` : string <i><small>""</small></i>
 : Text to put before each subject.
* `email.textOnly` : boolean <i><small>false</small></i>
 : Send only the text version.
* `email.htmlToText` : boolean <i><small>true</small></i>
 : Make a text version from the html version, if there is none.

Set plugin options when loading with:
```
seneca.use('@seneca/mail', { name: value, ... })

```
<small>Note: <code>foo.bar</code> in the list above means 
<code>{ foo: { bar: ... } }</code></small> 

<!--END:options-->

### Sending

No mail is sent unless `email.send` is `true`. Without it, the reply has the
mail that would have been sent, as JSON in `sent.message`.

Mails are sent with [nodemailer](https://nodemailer.com/). `email.transport`
is `{ name, options }`:

* `smtp`: the SMTP transport of nodemailer, with its
  [options](https://nodemailer.com/smtp/), such as `host`, `port` and
  `auth`. This is the default, with the mail server on the same machine.
* Any other name loads the package `nodemailer-<name>`, which you install
  yourself. For example, `sendgrid` loads `nodemailer-sendgrid`.

### Making the mail

The plugin calls `sys:mail,hook:render` for each `part` of the mail:
`subject`, `html` and `text`. Add an action for your `code` (and `owner` and
`orbit`, if you use them) that replies with an object that has the part:

```js
seneca.message('sys:mail,hook:render,code:welcome', async function (msg) {
  return {
    subject: 'Welcome',
    html: `<style>p { color: red }</style><p>Hello ${msg.content.name}</p>`,
  }
})

await seneca.post('sys:mail,send:mail', {
  code: 'welcome',
  to: 'alice@example.com',
  content: { name: 'Alice' },
})
```

The CSS rules of `style` elements are moved into `style` attributes, because
mail programs differ in their support of `style` elements. A stylesheet in a
`link` element is not read. If there is no `text` part, it is made from the
`html` part.

### Preview

`email.preview` opens each mail in your browser, also when `email.send` is
`false`. It needs the package
[preview-email](https://github.com/forwardemail/preview-email), which you
install yourself: `npm install --save-dev preview-email`. Set it to `true`,
or to an object with the options of that package.

<!--START:action-list-->


## Action Patterns

* [sys:mail,hook:render](#-sysmailhookrender-)
* [sys:mail,send:mail](#-sysmailsendmail-)


<!--END:action-list-->

<!--START:action-desc-->


## Action Descriptions

### &laquo; `sys:mail,hook:render` &raquo;

No description provided.



----------
### &laquo; `sys:mail,send:mail` &raquo;

No description provided.



----------


<!--END:action-desc-->

## Contributing

The [Senecajs org][] encourages open participation. If you feel you can help in any way, be it with documentation, examples, extra testing, or new features please get in touch.

### Running tests

The tests run on the Node.js test runner (`node:test`) with
`node:assert/strict`, on Node.js 24 or later (`.nvmrc` selects 24), with
a line coverage threshold of 80% for `mail.js` and `lib`:

```
npm run test
```

## Background

Supports multiple email transports via [nodemailer](https://nodemailer.com/).

