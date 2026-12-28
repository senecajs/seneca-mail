# Changes

## 3.0.0 2026-11-21

First entry of this change log. Earlier versions are on npm and in the git
history.

* Seneca 4: the peer dependency is `seneca` `^4.0.0` (2.4.0 had no peer and
  was tested on Seneca 3). Seneca 3 users stay on `@seneca/mail@2`.
* Optional peer dependency `@seneca/entity` `^29.0.0`. The mail history
  (option `history`, on by default) is saved as `sys/mailhist` entities, so
  load the entity plugin by its full name: `seneca.use('@seneca/entity')`.
* Node.js 24 or later (`engines.node` `>=24`).
* The option defaults are plain values and the `valid` builders that Seneca
  passes, instead of Joi (B2). Seneca 4 passes no Joi, so 2.4.0 stopped at
  load with `Cannot read properties of undefined (reading 'boolean')`.
  `makehist` defaults to a function that adds nothing. Unknown options are
  rejected with `invalid_plugin_option`.
* The plugin makes the mails itself and sends them with `nodemailer`
  `^11.4.1`. The `email-templates` package and the old `nodemailer` 6 are
  removed: together they had critical security advisories.
  * The `email` options are `send`, `preview`, `message`, `transport`,
    `subjectPrefix`, `textOnly` and `htmlToText` (`true` or `false`). Other
    options of `email-templates`, such as `views`, `i18n` and
    `juiceResources`, are rejected.
  * CSS rules are still moved into `style` attributes. A stylesheet in a
    `link` element is no longer read: put its rules in a `style` element.
  * The text version made from the html version is laid out differently:
    cells of a table are separated, headings keep their case, images are
    shown as their `alt` text, and lines are not wrapped.
  * The `content` that `sys:mail,hook:render` gets is the content of the
    message. `email-templates` added `cache` and `pretty`, and replaced
    values with these names.
  * `code`, `owner` and `orbit` reach the hook with their type, so that a
    number matches the pattern `owner:5`.
  * `email.preview` needs the package `preview-email`, which you install
    yourself. The version that came with `email-templates` failed on
    Node.js 24.
  * The SMTP transport is part of `nodemailer`: use the name `smtp` (or
    `smtp-transport`, as before). For `stub-transport`, install
    `nodemailer-stub-transport`, or leave out `email.send`.
* `seneca.depends('promisify')` is removed (D4); promises are built into
  Seneca 4.
* Message ids come from `crypto.randomUUID()`. The `uuid` package was used
  but not declared.
* Tests run on `node:test` with the line coverage threshold of 80% for
  `mail.js` and `lib` (was lab 22, which does not run on Node.js 24). New
  tests check the mail history with `makehist`, the `email` options, sending
  by SMTP, and the CSS and text of a mail. They load `@seneca/entity` by its full name and no longer use
  `promisify` or the removed `legacy.transport` option (D3, D4).
  devDependencies: `seneca` `^4.0.0`, `@seneca/entity` `^29.0.0`,
  `seneca-plugin-validator` `^0.7.0` and `@seneca/doc` `^9.0.0`;
  `@hapi/lab`, `@hapi/code`, `seneca-entity` and `seneca-promisify` are
  removed.
* `package-lock.json` is no longer committed. The obsolete `.travis.yml` and
  the generated `test/coverage.html` are removed. `publishConfig.access` is
  `public`, and the package includes `CHANGES.md`.
* The repository has an `.nvmrc` that selects Node.js 24.
