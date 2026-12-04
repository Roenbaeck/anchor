# The SQL generators

This is for whoever changes the generators: the templates, the scripts that prepare the bindings, the directives, the copy
of the engine, and the tests. What the generated SQL does in each database is in [ANCHOR.md](ANCHOR.md). The template language
is in [SISULA.md](SISULA.md).

The generators were ported to the Sisula engine between 2026-10-01 and 2026-11-26. The handover kept during that work holds
the history: what was found, decided and fixed, by date. It is in git at `git show df55962:HANDOVER-sisula-port.md`.

## How SQL is generated

1. The model XML is read into a `schema` object (`Sisulator.objectify` in `modules/Objectifier.js`).
2. The directive's prelude scripts run once, in one scope, on that object, in the order they are listed:
   - `SQL/Helpers.js`
   - `SQL/NamingConvention.js`
   - `SQL/<Database>/NamingConvention.js`
   - `SQL/<Database>/derive.js`

   A later script can use what an earlier one defined.
3. `modules/Resolver.js` flattens the object into plain JSON, the *bindings*: `{bindingsVersion, database, temporalization,
   schema}`. The modeler shows them under *Generate > JSON bindings*.
4. The Sisula engine (`modules/sisula.js`) renders each `.sisula` template that the directive lists, in order, over the
   bindings.

**Directives.** There is one directive per database and temporalization: `<Database>_<uni|bi|crt>.directive`. A line starting
with `#` is a comment. The prelude scripts come first, then the templates in render order. A JavaScript sisulet (`.js`) in a
directive is refused, because the original evaluator was removed on 2026-11-16. A temporalization that a database does not
have yet lists `SQL/Unsupported.sisula`, and the portable build leaves it out.

**How the resolver flattens.** Keyed maps and their id lists become arrays. `isX()` and `hasX()` become booleans.
Back-references (`parent`, `knot`, `anchor`, `nexus`, `entity`) become shallow summaries, so there are no cycles. Functions are
dropped. `schema.serialization` holds the model's own XML, which SQL Server's schema tracking stores.

**Helpers become data, never language features.** A path in a template reaches only JSON properties and array indexes: there is
no `.length` and no call. Whatever a template needs beyond that is computed in the database's `derive.js`, as a count, a
boolean or a ready-made string. Do not extend the language for it, unless the C# renderer gets the change too, with a fixture in
the sisula repository.

**Shared parts that every database uses:**

- `FEATURES` in `SQL/Helpers.js` says what each database implements in each temporalization (equivalence, encryption). A
  feature that is not implemented is ignored, as if the model did not have it. A database that is not listed has everything.
  The modeler reads the same table (the JSON between `/*features*/` and `/*end features*/`) to hide those settings.
- `naturalKeys()` in `SQL/Helpers.js` turns the `<key>` routes into plain data. A `derive.js` calls it.
- `modules/ModelCheck.js` checks a model before anything is generated. It covers the rules of `anchor.xsd` that need no XML
  Schema 1.1 processor, plus the settings the generators read. The modeler uses it (XML view, Problems panel), and so do the
  hosted and portable generators.
- `modules/DataTypeConverter.js` converts data types between databases through generic types. Each database has a
  `<Database>_to_Generic` and a `Generic_to_<Database>` list, and the first matching rule wins. Conversion loses information on
  purpose where the target has no matching type, so converting there and back does not restore the original.

**Where generation runs.** All of these use the same templates and bindings:

- the modeler: `Actions.sql()`, *Generate > SQL code*;
- the portable generators: `tools/build-portable-generator.ps1` writes `anchor-generator-<database>.js`, one self-contained ES5
  file per database, for `anchor-modeling-skill`;
- the generator hosted in Snowflake: `tools/build-snowflake-generator.ps1`, for `anchor-snowflake-skill`;
- the C# renderer in `sisula-mssql`, inside SQL Server.

## The engine

`modules/sisula.js` is a byte-identical copy of `core/sisula.js` from the sisula repository. **Do not edit it.**

- `modules/sisula.lock.json` records the commit it came from and the SHA-256 of the engine and of `docs/SISULA.md`.
- `tools/sync-sisula.ps1 -Check` verifies both copies. `-Ref <tag>` takes a newer engine, from a pushed sisula commit only.

Things that have cost time:

- **ES5 only.** The engine and the prelude scripts run under Jint 2 too: no `async`, no arrow functions, no dotAll flag, and an
  unmatched regex group gives `""`, not `undefined`.
- **Engine behaviour:**
  - JSON arrays have no `length`.
  - An empty array is false.
  - A condition that cannot be parsed throws.
- **Template syntax:**
  - `OR` straight after an inline `$/ if cond` is read as the logical operator. Write `$/ if x $/ else OR$/ endif`.
  - An inline `if` cannot be nested. Use the block form.
- **Output.** A template must write the final text: nothing removes blank lines or runs of spaces afterwards.
- **Escaping.** `$'path'$` writes a SQL string literal, and `$|path|$` writes text that is safe in a `--` comment.
- **Long values in SQL Server.** SQL Server's `JSON_VALUE` returns at most 4,000 characters, so in the C# renderer a long text
  reaches a template only in pieces. See `schema.serialization.chunks` in `SQL/SQLServer/derive.js`.

## How to test

The tests live in the sisula repository, under `examples/anchor`. That folder holds the models, the golden files, the tools and
the server tests, and it reads the templates from an Anchor checkout beside it (`-Anchor <path>` points elsewhere). Everything
runs on Windows PowerShell 5.1 with the Jint in `sisula/lib` and headless Edge. Run these from `sisula/examples/anchor`, and
`tools\sync-sisula.ps1 -Check` in this repository:

```
tools\run-all.ps1 [-Temporalization bi] [-Name CreateKnots]   templates against the golden files, every model
tools\csharp-check.ps1                     the C# renderer on the same templates and bindings
tools\browser-check.ps1                    the real modeler: Generate SQL against the golden files
tools\browser-check.ps1 -Bindings          the modeler's JSON bindings against the resolver's
tools\browser-check.ps1 -Features          the modeler hides what a database does not implement
tools\browser-check.ps1 -Targets           every database and temporalization generates example.xml
tools\browser-check.ps1 -Canonicalize      saves models through the modeler
tools\lint-sql.ps1 [-Variant <name>]       known defect classes in the generated SQL
tools\portable-check.ps1 [-Target <db>]    the portable generators against the golden files
tools\hosted-check.ps1                     the Snowflake-hosted generator's JavaScript under Jint
tools\converter-check.ps1                  the data type converter, every pair of databases
tools\ui-check.ps1                         the modeler's user interface
tools\regenerate-golden.ps1                golden files from the templates; read git diff afterwards
tools\compare-sql.ps1 -Before <dir> -After <dir>   two sets of whole scripts
```

**Golden files are approved output.** After a change, regenerate them and read the diff before committing.

**Models:**

- A model names its database and temporalization in its `<metadata>`, and the tools take the directive from that.
- Models are saved through the modeler (`-Canonicalize`), because the modeler reinterprets a hand-edited file when it loads
  it. The `handwritten*` models are deliberately not canonical.
- Models for a new database come from `tools\make-target-models.ps1 -Database <db> [-From <db>]`.
- Do not run `make-sqlserver-bi-crt-models.ps1` again: it rewrites every bi and crt model.

**The lint is a stand-in, not a check of validity.** `lint-sql.ps1` learned one rule from each defect that running the SQL on
Snowflake found, for example:

- nameless columns, and missing or dangling commas;
- unbalanced parentheses;
- objects and columns that are used but never created, or created later;
- an empty `CLUSTER BY`.

It cannot say that SQL is valid. Every database so far needed changes once its SQL was actually run.

**Running the SQL on servers:**

- **SQL Server.** `tools\sqlserver-tests.ps1 -Server <name> [-Suite deploy,triggers,keys,indecisive]` makes an empty database
  for each suite and temporalization, runs the golden SQL and the tests, and drops the database again. When no `sqlcmd` is
  installed, it uses .NET's SqlClient. Generated SQL must run on SQL Server 2014, so it must not depend on the compatibility
  level: `FOR JSON` failed there.
- **Snowflake.** `tools\snowflake-tests.ps1 -Account <id> -TokenFile <path>` goes through the SQL API. The suites are
  perspectives, equivalence, integrity, decisive and keys, and every suite ends with `compile.sql`, which queries every view and
  calls every function once.
- **PostgreSQL.** `tools\postgres-tests.ps1` runs through `psql` against any server, for example a portable PostgreSQL 16.
- **Oracle.** `tools\oracle-syntax.ps1 -File <script>` parses a script with ANTLR's PL/SQL grammar.
  `tools\oracle-tests\` holds `deploy.sql` and the trigger tests, ready for a server.

## Adding a database

This is the path that PostgreSQL, Vertica, BigQuery and Oracle took:

1. **Write down the database's rules first:** types, names, keys, what it lacks. Start from the templates of the nearest
   database, not from nothing.
   - Every database has its own template set. A Sisula template holds no JavaScript, so differences go into the templates and
     into `derive.js`, not into switches inside shared templates.
   - The Oracle port used one rules file and parallel agents, one per group of templates.
2. **In this repository:**
   - `<Database>_{uni,bi,crt}.directive`.
   - `SQL/<Database>/NamingConvention.js`, `derive.js`, `CreateSchemas.sisula` and the templates.
   - The database in:
     - `FEATURES`;
     - the database list in `index.html`;
     - the default of "now" in `Settings.setDatabase`, if it has one;
     - the two lists in `modules/DataTypeConverter.js`;
     - the defaults table in `tools/build-portable-generator.ps1`.
3. **In the sisula repository:**
   - models and golden files;
   - the database in `lint-sql.ps1`, `browser-check.ps1`, `converter-check.ps1` and `portable-check.ps1`;
   - a test runner, with tests translated from `postgres-tests` and `snowflake-tests`.
4. **Run everything above**, then run the SQL on a server.
5. **Document it.** `ANCHOR.md` gets a section for the database and a column in *What each database implements*.
   `anchor-modeling-skill` gets the portable file.

## Decisions that hold

- **The engine is vendored, not a submodule.** A consumer takes a new engine deliberately, after checking it.
- **The C# renderer in `sisula-mssql` stays.** It is in production. The fixtures in the sisula repository decide, and the C#
  follows them.
- **One pipeline.** The modeler exports the bindings, and the hosted and portable generators consume the same JSON and
  templates.
- **Snowflake DDL:**
  - Names from the model are in double quotes, so they are case sensitive. The schema is quoted only when it has to be.
  - Every table has `CLUSTER BY`, with `ChangedAt` left out of the key of historized attribute tables.
  - Every key is `RELY`, for join elimination. Snowflake does not enforce keys, so the integrity checks are generated.
  - "now" is `sysdate()`, which is UTC.
  - Replaced views and functions carry `COPY GRANTS`.
  - Every generated identity comes from a sequence.
- **Snowflake loads** are a task graph, not generated procedures. A generator for them would need a source mapping, which is
  not designed yet.
- **Trigger rules.** The latest-view triggers of SQL Server, PostgreSQL and Oracle follow one set of rules, written in
  `ANCHOR.md` (*Loading through the latest views*). Assertions that arrive late in positing time are left as they are
  (2026-10-16, documented there).
- **Dummy columns.** The dummy column of a knot that has only an identity is a SQL Server workaround, so its name is set per
  database.
- **Equivalence and encryption** are generated only where `FEATURES` says. Today that is equivalence in uni for SQL Server,
  Snowflake and PostgreSQL, and encryption in SQL Server uni.

## State per database

| Database | uni, bi, crt | Run on a server |
|---|---|---|
| SQL Server | all three | yes, SQL Server 2014: deploy, triggers, indecisive (October 2026) |
| Snowflake | all three | yes, a test account: perspectives, equivalence, integrity, decisive; the hosted generator gave the golden files (October 2026) |
| PostgreSQL | all three | yes, PostgreSQL 16.4: deploy, perspectives, triggers, keys (November 2026) |
| Vertica | all three | no: linted only |
| BigQuery | all three | no: linted only |
| Oracle | all three (bi since 2026-11-26) | no: parsed and linted only; written for 19.7 or later |
| StarRocks | all three (since 2026-12-04; see `PLAN.md`) | yes, StarRocks 4.1.8 in a codespace: deploy, every view queried, and the suites of the Snowflake tests (perspectives, keys, integrity, decisiveness, in uni, bi and crt), 154 checks (`tools/starrocks-tests.ps1` in sisula, December 2026) |

## Known limits and open items

**Never run on a server.** Vertica, BigQuery and Oracle; expect what running finds.

- **BigQuery:**
  - Whether `QUALIFY` needs a `WHERE` before it (the templates have one anyway).
  - Whether column names with national characters are accepted.
  - Identity columns are in Preview.
- **Oracle, doubtful constructs:**
  - SQL macros that call macros, or take expressions as arguments;
  - a `LEFT JOIN` to a macro;
  - `FETCH FIRST` and window functions inside macro text;
  - `JSON_OBJECT` over a `raw(16)`;
  - local procedures inside procedures;
  - virtual columns over `STANDARD_HASH`;
  - `default <sequence>.nextval` and `RETURNING ... INTO`;
  - a unique constraint on a virtual column;
  - unquoted national names;
  - in bi, an `INSERT ... SELECT ... UNION ALL` into a view with an `INSTEAD OF` trigger.
- **Oracle, known and not fixed:**
  - A knot whose value is a LOB cannot be created, because `STANDARD_HASH` cannot hash a LOB.
  - A direct call of `ip_<attribute>` whose error is caught leaves a retraction behind. Call it in a savepoint.

**Generator-wide limits:**

- Equivalence is not generated in bi and crt, and encryption only in SQL Server uni (see `FEATURES`).
- With the original naming, two attributes of one anchor on the same knot give a perspective two columns of the same name.
  This is documented in `ANCHOR.md`, and the modeler warns when it loads such a model.

**SQL Server:**

- The schema tracking puts the model's XML into an `N'...'` literal without escaping it, so an apostrophe anywhere in the model
  breaks the script.
- The uni insert trigger of an encrypted historized attribute compares encrypted values, so identical rows and restatements are
  not recognised.
- The uni nexus key generator (`k<nexus>`) inserts only metadata, so it cannot make rows for a nexus with roles.
- Two different values for the same slot in one insert fail on the key of the trigger's table variable, not with the
  contradiction message.

**Natural keys:** a route cannot use another route (composition). This was left for later.

**Bindings:** `schema.serialization` is large, and its time stamp makes every export differ. A hosted generator does not need it.

**Snowflake:** some templates leave trailing spaces after commas, which the golden files carry.

## Where things are

- **anchor:** the modeler, the directives, the prelude scripts, the templates, the engine copy, the resolver, the build tools.
- **sisula:** the engine's source, `docs/LANGUAGE.md`, the fixtures, `examples/anchor` (the models, golden files, tools and
  server tests), and `lib/Jint.2.11.58.dll`.
- **sisula-mssql:** the C# renderer (`clr/SisulaRenderer.cs`) and `tests/run-fixtures.ps1`.
- **anchor-snowflake-skill:** the generator hosted in Snowflake, built by `tools/build-snowflake-generator.ps1`.
- **anchor-modeling-skill:** the portable generators.
- **workflower:** no longer uses Sisula (rebuilt 2026-11-27).
- **dw-framework:** the old ETL framework, on the original template dialect, not meant to change.
