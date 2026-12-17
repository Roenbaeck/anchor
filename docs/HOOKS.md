# Hooks and declared columns: a proposal

Status: proposed on 2026-12-17, nothing implemented. This is for whoever decides on it and whoever builds it. It assumes
[GENERATORS.md](GENERATORS.md) (how the SQL is generated) and [SISULA.md](SISULA.md) (the template language).

## What is asked for

A model often needs more than the generators write: an index for a query that is known to be slow, grants for a reporting
role, a compression or retention setting, a column that records when a row arrived. Today the only ways to get those are
to change the templates or to edit the generated SQL, and both are lost or redone with the next release.

This comes up in two different forms, and the proposal treats them differently:

1. **Statements** that sit next to what is generated: an index, a grant, a comment, a setting. They do not change the tables,
   views or triggers that the generators write. These are **hooks**.
2. **Columns** that the rows carry, such as `RecordedAt` (delostilos's branch `issue228` added one to knots, anchors,
   attributes and ties). A column added by a statement after the table exists, with `ALTER TABLE`, never reaches the
   perspectives, the triggers or the rewinders, because those are written with lists of columns that do not have it. So a
   column cannot be a hook. It has to be part of the model, as the metadata column is. These are **declared columns**.

## Hooks

### Declared where they apply

A hook is an element in the model, placed in the element it is about:

```xml
<anchor mnemonic="AC" descriptor="Actor" identity="int">
  <attribute mnemonic="NAM" descriptor="Name" dataRange="varchar(42)">
    <hook after="tables">
      CREATE INDEX ix_$attribute.name$ ON $attribute.capsule$.$attribute.name$ ($attribute.valueColumnName$);
    </hook>
  </attribute>
  <hook each="attribute" after="views" database="SQLServer">
    GRANT SELECT ON $attribute.capsule$.$attribute.name$ TO reporting;
  </hook>
</anchor>
```

- A hook without `each` applies to the element it is in: here, the attribute `AC_NAM`.
- A hook with `each` applies to every element of that kind below the one it is in: here, every attribute of the anchor
  `AC`. A hook in the schema with `each="attribute"` applies to every attribute in the model, and `each="tie"` to every
  tie. A hook in the schema without `each` is about the model as a whole.
- `after` says when its statements run (see "When it runs").
- `database` is optional. A hook for another database than the model's is left out, and the script says so in a
  comment. A hook without it is used for every database, which only works for SQL that every database takes.

A hook may be placed in the schema, a knot, an anchor, a nexus, a tie, an attribute or a role. Its text is the text of
the element; SQL with a `<` or an `&` in it is written as CDATA.

### What a hook can refer to

The text of a hook is Sisula, rendered with the same bindings as the templates, so it uses the names that the naming
convention gives (`$attribute.name$` is the table, whatever the naming is set to).

The question is how a hook says "the attribute I am in" and "the anchor that has it". It cannot borrow the names that the
templates use, because the templates do not agree on them. Counted in the 326 templates on 2026-12-17:

- a loop over attributes calls the attribute `attribute` in 445 loops, `historized` in 34 and `chron` in 3;
- in the 95 loops over `schema.attributes` no anchor is in scope at all, and in the templates of nexuses the owner is
  `nexus`;
- `role` is the name for seven different lists (all the roles of a tie, its identifiers, its values, its knot roles, its
  anchor roles, and the roles and knot roles of a nexus), and the identifiers of a tie are also called `identifier`.

A hook rendered inside a template would depend on those names. That is the same hidden contract that put fragments shared
between templates on hold (sisula, `docs/PROPOSALS.md`).

So a hook is not rendered inside a template. It has a scope of its own, made from where it sits in the model: each
element on its way up is bound under the name of its kind. Along any path in an Anchor model no kind occurs twice
(schema, then a knot, an anchor, a nexus or a tie, then an attribute, a role or an identifier, then a key), so these names
are never ambiguous:

| Where the hook is | What it can use |
|---|---|
| in the schema | `schema` |
| in a knot, an anchor, a nexus or a tie | `schema` and `knot`, `anchor`, `nexus` or `tie` |
| in an attribute of an anchor | `schema`, `anchor`, `attribute` |
| in an attribute of a nexus | `schema`, `nexus`, `attribute` |
| in a role of a tie | `schema`, `tie`, `role` |
| `each="attribute"` in the schema | `schema`, `attribute` (and `attribute.parent` for its anchor or nexus) |
| `each="attribute"` in an anchor | `schema`, `anchor`, `attribute` |

Two cases need a rule, and the bindings already have one for both:

- **The owner of an attribute, when the hook does not sit in it.** A hook in the schema for every attribute cannot
  bind `anchor`, since some attributes belong to a nexus. `attribute.parent` is the owner, whichever it is; the templates
  use it 442 times.
- **What a role points to.** The anchor of a role is not above the role in the model, so `anchor` means nothing in a hook
  in a role. It is `role.entity` (or `role.knot`), as in the templates.

In Sisula a path that leads nowhere renders as nothing. In a hook that would turn a typo into broken SQL without a word,
so the modeler should check the paths of a hook against its scope and show the ones that lead nowhere as problems.

### When it runs

The moment is coarse, and the same in every database:

| `after` | The statements come |
|---|---|
| `tables` | after all the tables (knots, anchors, nexuses, attributes, ties; in bi and crt some perspectives exist by then too) |
| `views` | after all the perspectives |
| `end` (the default) | at the end of the script |

These are enough for statements about what exists by then. A finer moment (right after the table of the element, after
its triggers) can be added if a need shows.

### How it is rendered

The hooks are rendered when the bindings are made: once for each element they apply to, with the scope above, before any
template runs. What comes out is put into the bindings as plain text, as `schema.hooks.tables`, `schema.hooks.views` and
`schema.hooks.end`, each a list of `{ text, origin }`, where `origin` names the element (`AC_NAM_Actor_Name`).

The templates print those lists where the moments are: at the end of the template that writes the last tables
(`CreateTies`), of the one that writes the last perspectives (`CreateTiePerspectives`), and of the last template of the
directive. A database's templates write the separator that the database needs (`GO` in SQL Server) and a comment with
the origin, so the SQL says where each statement came from:

```
$/ foreach hook in schema.hooks.views
-- hook of $hook.origin$
$hook.text$
GO
$/ endfor
```

Sisula's single pass holds: a hook is rendered once, by the code that makes the bindings, and a template only prints the
result. No template reads a value as template text.

Because the result is in the bindings and the templates, every generator gets the hooks: the modeler, the portable
generators, the Snowflake generator and the checks of both renderers. The Snowflake generator needs the engine in
`ANCHOR_BINDINGS` as well as in `SISULATE`.

## Declared columns

### In the model

A column is declared the way a hook is, and applies the same way:

```xml
<schema>
  <column name="RecordedAt" dataRange="datetime2(7)" default="sysutcdatetime()" each="knot anchor attribute tie"/>
  <anchor mnemonic="AC" descriptor="Actor" identity="int">
    <column name="Batch" dataRange="int" each="attribute"/>
    ...
  </anchor>
</schema>
```

- Its name is made by the naming convention, like the changing column: `AC_NAM_RecordedAt` for the attribute `AC_NAM`,
  `AC_RecordedAt` for the anchor.
- `dataRange` is a data type of the model's database, converted with the others when the database is changed. It is not
  called `type`: a role's `type` is a mnemonic, and the converter finds data types by the name of the XML attribute
  (`modules/DataTypeConverter.js`), which is how a mnemonic `INT` once became `Integer` (issue #230).
- `default` is optional. A column without one may be null.

### Where it goes

A declared column goes wherever the metadata column of its element goes. That rule decides everything:

- the table of the element in uni, and its annex in bi and crt, where the metadata column is;
- every perspective that shows the element, next to its metadata column (a knot's columns appear where the knot's
  metadata does, in the perspectives of the attributes and ties on it);
- the triggers: a value given in an insert through a view is stored, and the default is used when none is given;
- the rewinders and the other functions that return the element's rows.

The metadata column is written in 1,453 lines of the templates (1,604 uses). Each of those lines gets a sibling for the
declared columns. With no declared columns the siblings write nothing, so every golden file must stay identical, which is
how the change is checked.

### What the language needs

A sibling line is written once and repeated for each declared column. Sisula has no way to repeat one line, so this
needs one addition: a line repeater, the companion of the line guard `$/ when`:

```
    $attribute.metadataColumnName$ $schema.metadata.metadataType$ not null,   $/ when schema.METADATA
    $c.columnName$ $c.dataRange$ $c.nullity$,                                 $/ each c in attribute.columns
```

- `$/ each <name> in <path>` at the end of a line of content repeats the line for each item, with `<name>` bound to it.
  It takes `where`, as `$/ foreach` does.
- It writes nothing when the list is empty, newline and all, as a guard that does not hold.
- The rules of the guard apply: it is the last thing on the line, it is never on a directive, and inside the literal of
  a conditional token it is text.

Without it each sibling is a three-line `$/ foreach` block: about 4,400 lines added to the templates instead of about
1,450, half of what the line guards saved. It would be proposal 5 in sisula's `docs/PROPOSALS.md`, built in both renderers with fixtures,
like the guard.

## What the modeler needs

- To keep hooks and columns. Each construct reads only the children it knows and writes only those, so today a `<hook>`
  would be lost the first time a model is saved.
- To edit them: a section in the form of each construct (and of the model, for the schema) with the moment, the database
  and the text, in the code view's editor, and the problems of a hook (paths that lead nowhere) in the Problems list.
- `anchor.xsd` and `ANCHOR.md` to describe both, so that the agent skills know them.

## What it costs, and in what order

1. **Hooks.** Rendering in the code that makes the bindings, the three lists in the bindings, the slots in up to three
   templates of each of the 21 directives, the modeler reading, writing and editing them, golden models with hooks,
   and the Snowflake generator. No template's output changes for a model without hooks.
2. **The line repeater** in Sisula, in both renderers, released as 1.3.0 and taken into the Anchor Modeler.
3. **Declared columns.** The siblings of the 1,453 lines, written by a script and checked against the golden files, then
   golden models with columns, and the server tests (SQL Server, PostgreSQL, Snowflake, StarRocks) with a column that has
   a default and one that is given.

The first is useful on its own and does not depend on the others.

## Open questions

- Are the three moments enough to start with?
- Should a hook also be able to name a temporalization? A hook that uses `$attribute.positName$` is only right in bi and
  crt.
- Should declared columns follow the metadata column's name (`RecordedAt_AC_NAM`, a prefix) or the changing column's
  (`AC_NAM_RecordedAt`, a suffix)? This proposal uses the suffix, as delostilos's branch did.
- Hooks in identifiers and keys are allowed by the rule of the scope. Is there a use for them, or should they be left out
  at first?
