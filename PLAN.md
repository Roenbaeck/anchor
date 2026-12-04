# Plan

Status: 2026-12-03, written against `master` at `df55962` (Anchor Modeler 1.0.3).

The review and plan of the modeler from 2026-11-19 has been carried out and merged (phases 0 to 4, versions 0.101.19 to 1.0.3).
It is in the history: `git show 6469555:PLAN.md`. Section 1 lists what it left open. Section 2 is the next goal, StarRocks as
a target database. Section 3 is what comes after it: Teradata, Citus, Redshift and DuckDB.

## 1. The modeler: what is left

These items from the plan of 2026-11-19 are not done (checked in `app/` on 2026-12-03):

- **Undo as commands.** Each change still stores a full XML snapshot (`Model.recordState`), and an undo rebuilds the model,
  which loses the selection and restarts the layout. Command objects with `do` and `undo` would keep both.
- **One registry for menus, shortcuts and settings.** The wiring is done (`data-action`, `data-setting`), but the menus and the
  settings form are still written by hand in `index.html`. A command palette (Ctrl+K) needs the registry.
- **Rename on the canvas** (double-click, F2). A new construct should also open with its name field focused and a mnemonic
  suggested from the descriptor.
- **A free-standing anchor.** `Model.addAnchor` only adds an anchor next to a construct that is already there.
- **Copy, paste, duplicate and marquee selection.**
- **Touch on a tablet.** It has been tested on a phone, not on a tablet.
- **The usability test.** Five people, 20 minutes each, with the five tasks of the old plan's section 6. It has not been run.
- **Layout.** The force-only layout on the branch `complex-layout` is not merged.
- **Only if wanted:** comparing two models, importing from DDL, and a read-only shared view.

## 2. Goal: StarRocks as a target database

### 2.1 Why

- **It is free and it scales out.** StarRocks is an open-source column store that spreads data over nodes (Apache 2.0, a
  Linux Foundation project, 4.1.8 released 2026-11-18). Every other target that does this is commercial: Vertica (whose free
  edition has limits), Snowflake and BigQuery. PostgreSQL is a single-node row store. StarRocks would be the first free target
  that scales out.
- **Its physical controls fit the Vertica templates.** Each table gets a hash distribution and a sort key, an anchor can be
  colocated with its attributes, and small tables are broadcast. That is what the Vertica templates already do with
  `SEGMENTED BY` and `UNSEGMENTED ALL NODES`.
- **It removes joins a query does not use** (table pruning). Perspectives depend on this. A query that reads three columns of a
  perspective over thirty attributes should only touch three attribute tables.

### 2.2 What the decision rests on

On 2026-12-03 an answer from Gemini about StarRocks for Anchor Modeling was checked against StarRocks's documentation and source
code (the grammar `StarRocks.g4`, the optimizer rules, `SessionVariable`). **Nothing has been run on a StarRocks server yet.**

**What holds:**

- **Colocation.** A table declares `"colocate_with" = "<group>"`. Tables in one group need the same type of bucket column, the
  same bucket count and the same number of replicas. A join on the bucket key then runs on each node without moving data. A
  group that is being rebalanced (Unstable) falls back to an ordinary join. Since 2.5.4, tables in different databases are
  colocated if they name the same group.
- **One distribution per table.** A tie can be colocated with one of its anchors only. Joins on its other roles can be bucket
  shuffle joins, where only one side moves.
- **No replicated tables.** Small tables are broadcast instead. The session variable `broadcast_row_limit` defaults to 15,000,000.
- **Table pruning** is off by default: `enable_rbo_table_prune` and `enable_cbo_table_prune`. Pruning a LEFT JOIN only needs
  the joined side to be unique on the join columns. A Primary Key table is unique by itself; other tables declare it in
  `unique_constraints`. Declared constraints are not enforced. Pruning works on native tables only.
- **Materialized views.** An asynchronous materialized view has its own hash distribution and can be in a colocation group, and
  queries are rewritten to use it automatically. View Delta Join lets one view over several tables answer queries that join a
  subset of them, using the declared unique and foreign keys.

**What the answer got wrong:**

- **Hint syntax.** Join hints are written `JOIN [BROADCAST]`, `[SHUFFLE]`, `[BUCKET]` or `[COLOCATE]`, not
  `/*+ BROADCAST(t) */`. Any join hint also turns join reordering off, so generated views must not have hints.
- **Range distribution** (4.1, shared-data only, off by default) can be colocated, written `"group:col"`. The answer said it
  could not.
- **The join reordering tiers.** Up to 4 joins are searched exhaustively. Up to 10 tables use dynamic programming, and up to 16
  use greedy search; a left-deep heuristic always runs, and the cheapest plan wins. Above that only the left-deep order is
  used, but it is still ordered by cost. From 50 joins on, nothing is reordered. Without column statistics, only the left-deep
  order is used. Perspectives are LEFT JOINs from the anchor, so this matters little for them.

**What the answer left out, and what decides the generator:**

- **The latest version cannot be picked with a window.** Pruning tracks uniqueness through keys and `GROUP BY`, but not through a
  window. A `ROW_NUMBER() ... = 1` subquery is never pruned, and that is how the Vertica templates pick the latest version.
  Snowflake's templates use a correlated subquery in the join condition instead. On a server (2.6), `max(changing)` per id
  joined back on `(id, changing)` was pruned on its own, but never when a knot was joined to it. One `GROUP BY` of the id
  with `max_by(column, changing)`, and the knot joined inside it, was pruned in every case.
- **No constraint syntax.** The grammar only knows the table-model key clauses: `PRIMARY KEY`, `DUPLICATE KEY`, `UNIQUE KEY`
  and `AGGREGATE KEY`. There is no `CONSTRAINT`, `FOREIGN KEY` or `REFERENCES`. Unique and foreign keys are table properties
  (`unique_constraints`, `foreign_key_constraints`). Key columns must be the first columns of the table, in key order.
- **A Primary Key table upserts.** An insert whose key exists replaces the row instead of failing.
- **No sequences.** `AUTO_INCREMENT` (BIGINT, one column per table) gives unique values that are neither increasing nor free of
  gaps.
- **No table functions in SQL.** There are also no parameterized views, no procedures and no triggers. SQL functions (4.1) are
  scalar, and Java table functions return a single column.
- **Statements and syntax.** `CREATE OR REPLACE VIEW` is supported. `QUALIFY` is supported only in the form
  `ROW_NUMBER/RANK/DENSE_RANK() OVER (...) <op> <integer>`. Generated columns (3.1) are stored and must come after the regular
  columns. `COMMENT` works on columns and tables inside `CREATE TABLE`.
- **No schemas.** Names go catalog, database, table. `db.table` reaches across databases.
- **Types.** There is no TIME type, no type with a time zone and no TIMESTAMP keyword. DATETIME has microseconds from 3.3.5. There
  is BOOLEAN, VARBINARY (not usable as a key) and VARCHAR up to 1,048,576 bytes.
- **Names.** The documentation allows letters, digits and `_`, but the code accepts any character in table and column names.
  Table names are case sensitive and column names are not.

So the answer is right about the query side and silent about the generator side. The case for StarRocks still holds. It is the
same kind of target as Vertica: no table functions, no triggers, and explicit distribution.

### 2.3 Design

This is how the model maps to StarRocks. The spike (2.4, step 1) confirms or changes it. The templates start from Vertica's
(tables, rewinders, perspectives, in uni, bi and crt). The keys and integrity checks start from BigQuery's and Snowflake's.

- **A capsule is a database.** `CreateSchemas` writes `CREATE DATABASE IF NOT EXISTS`. Names are in backticks.
- **Every table is a Primary Key table** (decision A). Each table gets the key the other targets declare:
  - knots, anchors, nexuses and static attributes: the identity;
  - historized attributes: the identity and the changing time;
  - ties: the identifier roles (or all roles), plus the changing time;
  - posits (bi and crt): the column the table is hashed on (the anchor's or nexus's identity, a tie's placing role), then the
    posit's identity, which is declared unique alone in `unique_constraints`;
  - annexes: the posit's identity, the positor (crt) and the positing time.

  Key columns come first in the column list, which puts the columns in a different order than on the other targets. Storage
  keeps the keys unique, so the uniqueness that pruning relies on cannot be false. A duplicate in a load replaces a row without
  an error.
- **Distribution:**
  - An anchor is `DISTRIBUTED BY HASH(<identity>) BUCKETS <n>` with `"colocate_with" = "<anchor name>"`. Its attributes are
    distributed by the anchor's identity in the same group. A nexus and its attributes work the same way.
  - A tie is distributed by the column of its first anchor or nexus role, in that role's group (decision G).
  - A knot has `BUCKETS 1` and no group. The optimizer broadcasts it because it is small (a choice by cost, below
    `broadcast_row_limit`); one bucket does not decide it.
  - `<n>` is one number for the whole model (decision C). `replication_num` is not written, so the cluster's default applies to
    every table and the groups stay consistent.
  - In bi and crt the posit table is hashed and grouped as the table of uni is. The annex is hashed on the posit's identity, in
    no group, as in Vertica, so joining an annex to its posits moves rows. Putting the anchor's identity in the annex as
    well would colocate it, but the load would then have to fill it; that is for later, if it is measured to matter.
- **Foreign keys** are written in `foreign_key_constraints` on attributes, nexuses and ties, and the unique keys that are not
  primary keys (a knot's value, each anchor of a one-to-one tie) in `unique_constraints`. A Primary Key table is unique on
  its key without a property. StarRocks reads the names in these properties with a pattern of letters A-Z, digits and `_`,
  without quotes, so a key with another name in it (a national letter, say) is left out, and a comment above the table says
  so. The table that a foreign key refers to must exist, which the order of the script sees to.
- **No dummy columns.** A table may consist of its key alone.
- **Identities are given by the load**, as in BigQuery, and `generator` has no effect (decision B).
- **A checksum** is a generated column after the other columns: `bigint AS xx_hash3_64(CAST(<value> AS VARCHAR))`.
  StarRocks makes a generated column nullable.
- **Descriptions** are `COMMENT`s inside `CREATE TABLE`, on the table and its columns.
- **Perspectives:**
  - Every perspective is a view: latest (`l`), point-in-time (`p`), now (`n`) and difference (`d`), and the rewinders (`r`).
    StarRocks has no table functions, so a view that takes a time reads it from a user variable. A view reads it from
    the session that queries it, when it is queried. The variables are `@changingTimepoint`, `@intervalStart`,
    `@intervalEnd` and `@selection`, the names of Snowflake's arguments. An unset variable is NULL, as a NULL argument is
    there. A point-in-time perspective then has no historized value, and a difference perspective no row. The
    variable becomes a constant in the plan, so a point-in-time perspective is pruned as the latest one is.
  - A historized attribute is joined through its latest version: one `GROUP BY` of the identity, with `max(<changing>)` and
    `max_by(<column>, <changing>)` for every other column, never a window. The knot of a knotted historized attribute is
    joined inside that `GROUP BY` and its columns are taken with `max_by` too. Joined after it, the knot kept the attribute in
    every plan, even when the knot itself was pruned. A static attribute and its knot are joined directly.
  - In bi and crt there is also the time-traveling perspective (`t`), which reads `@positingTimepoint`, and in crt
    `@positor` and `@assertion`; the others show what is known now, and in crt the positive assertions of every positor in
    `_Positor`. The posit shown is picked by `GROUP BY`s and `max_by` (bi) or by windows (crt), always below a last
    `GROUP BY` of the identity (and the positor), so that the joined side is unique and pruned. Tie perspectives are not
    joined into others, and use windows. There are forwarders (`f`) as on Snowflake; the scalar functions `pre` and `fol`
    are left out, since no view uses them.
  - Pruning needs both `enable_rbo_table_prune` and `enable_cbo_table_prune` on the session or the cluster (`SET GLOBAL`). The
    first prunes a historized attribute, a static attribute without a knot, and a knot. The second also prunes a static
    attribute that has a knot. A view cannot set them, so the script's header and `docs/ANCHOR.md` say so.
- **Natural keys** get `key_`, `pkey_` (over the point-in-time perspectives) and `ic_key_` views, as on Snowflake.
- **Integrity checks** get `ic_<table>` views and `IntegrityViolations`, as on Snowflake and BigQuery: orphans, restatements,
  and duplicates of the declared unique keys, which are not enforced. A duplicate primary key cannot occur. The optimizer
  takes a declared unique key to be true and turns a `GROUP BY` of it with `HAVING COUNT(*) > 1` into an empty set, so these
  checks count with a window.
- **"now"** is `utc_timestamp()` (UTC, like `sysdate()` on Snowflake).
- **No equivalence and no encryption.** `FEATURES` in `SQL/Helpers.js` records this.

### 2.4 Steps

1. **A spike by hand, on a server, before any template.**
   - **The model.** One anchor with ten attributes (static, historized, knotted static and knotted historized), two knots, a
     nexus, and a tie between two anchors. Write it by hand in the form of 2.3 and load a few thousand rows.
   - **Checks with `EXPLAIN`:**
     - A query of three columns of the latest view reads three attribute tables. Check this both for historized attributes in
       the `max` form and, for comparison, in the window form.
     - The attribute joins show `COLOCATE` and the knot joins `BROADCAST`. A join on the tie's second role is a bucket shuffle.
   - **Other checks:**
     - An insert of an existing key replaces the row.
     - Swedish table and column names work.
     - `utc_timestamp()` exists.
     - Whether a view can read a user variable (`SET @at = ...`). If it can, point-in-time perspectives can be views.
   - **If the `max` form is not pruned**, try a "latest" Primary Key table per historized attribute that the load keeps (more
     work per load), or a materialized view (refresh cost). Otherwise accept that historized attributes are not pruned.
   - **Servers.** Pruning can be seen on one node. Colocation and bucket shuffle need at least two backends, with a default
     replica count the cluster can satisfy.
   - **Write down what was seen.** It fixes the forms the templates take.
2. **Wiring in this repository.**
   - Add `StarRocks` to the database list in `index.html`, to `FEATURES`, and to the default of "now" in
     `Settings.setDatabase`.
   - Add `StarRocks_to_Generic` and `Generic_to_StarRocks` to `modules/DataTypeConverter.js`, and the defaults to
     `tools/build-portable-generator.ps1`.
   - Write `SQL/StarRocks/NamingConvention.js` and `derive.js`.
   - If decision C makes the bucket count a setting, it touches `anchor.xsd`, `modules/ModelCheck.js` and the settings dialog.
3. **uni.**
   - Write `StarRocks_uni.directive` and the templates in `SQL/StarRocks/uni/`, from Vertica's uni with keys and integrity
     checks added. Until step 4, the bi and crt directives list `SQL/Unsupported.sisula`.
   - In the sisula repository:
     - `starrocks-*` models, made with `make-target-models.ps1` and saved through the modeler, and their golden files;
     - StarRocks in `lint-sql.ps1`, `browser-check.ps1 -Targets`, `converter-check.ps1` and `portable-check.ps1`;
     - a `tools/starrocks-tests.ps1` that runs through the mysql client. It deploys every model and runs the perspective, key
       and integrity tests, translated from `postgres-tests` and `snowflake-tests` (latest and now only).
   - Run the tests on the server.
4. **bi and crt**, from Vertica's bi and crt, with the same checks.
5. **Release.**
   - The portable generator file for StarRocks goes into `anchor-modeling-skill`, with its documentation.
   - `docs/ANCHOR.md` gets a StarRocks section and a column in *What each database implements*.
   - The version goes up with the merge, as usual.
6. **Later, only if measured:**
   - a materialized view of a busy tie, distributed by its other role;
   - View Delta Join views for dashboards;
   - load patterns in the skill, with identities taken from a key table.

### 2.5 Decisions needed

| | Question | Recommendation |
|---|---|---|
| A | Table model: Primary Key, or Duplicate Key with declared `unique_constraints`? | Primary Key. Duplicate Key loads faster, but a duplicate breaks the uniqueness that pruning relies on. The same query could then return different rows depending on whether a join was pruned. |
| B | Identities: given by the load, or `AUTO_INCREMENT` where `generator="true"`? | Given by the load, as in BigQuery. An anchor table holds only the identity, so the values `AUTO_INCREMENT` just gave cannot be matched to the rows they were given for. |
| C | Bucket count: a setting in the model, a fixed number in the templates, or StarRocks's automatic count? | A setting, with a default taken from the spike. Every table in a group needs the same count, and the automatic count is chosen per table. |
| D | Oldest StarRocks version supported? | 3.3.5 (DATETIME with microseconds, sort keys apart from keys, pruning, generated columns), tested on 4.1. |
| E | Server for the tests? | A GitHub Codespace on the sisula repository, beside the tests. It runs the Linux tarball (x86 with AVX2, JDK 17), so no Docker is needed. The official `starrocks/allin1-ubuntu` image needs 4 GB. For a three-node look at the plans, the CelerData Cloud trial (30 days). The laptop cannot run StarRocks. |
| F | Order of work? | uni first, then bi and crt. |
| G | Which role places a tie? | The first anchor or nexus role in the model. A choice per tie only if the spike shows a need. |

The work that started on 2026-12-03 follows these recommendations until they are decided otherwise.

### 2.6 Progress

On 2026-12-03 and 2026-12-04, on the branch `starrocks` in this repository and in sisula (not committed yet):

- **Step 1 is done.** It ran on 2026-12-04 in a codespace on sisula (4 cores, 16 GB) with StarRocks 4.1.8: the Linux tarball
  (`StarRocks-4.1.8-ubuntu-amd64.tar.gz`, 1.65 GiB) and OpenJDK 17 from apt. It had one FE (heap 3 GB) and two BEs
  (`mem_limit` 4G), each BE with its own copy of `be/` and ports. Two BEs on one host need `default_replication_num = 1` in
  `fe.conf`. They also keep StarRocks from making its statistics tables (a replica on each backend), so `ANALYZE` fails
  there. The HTTP SQL API runs only queries, so the tests use the MySQL client. `starrocks-tests/spike.sql` in sisula has
  the checks and says what each showed:
  - **Pruning:** a query of the latest perspective reads the anchor and the tables of the columns it uses, and nothing
    else, with the forms of 2.3. The first templates' max-and-join-back form kept a knotted historized attribute in every
    plan. A window is never pruned, as expected.
  - **Distribution:**
    - an attribute and a tie on its first role are joined `COLOCATE`;
    - a knot is broadcast;
    - a tie on its second role was broadcast (500 rows) rather than bucket-shuffled;
    - each anchor's group is stable and holds its attributes and ties.
  - **Keys:** an insert of an existing key replaces the row. The integrity checks find an orphan, and a knot value stored
    twice once they count with a window.
  - **Joins on a foreign key:** a declared foreign key is trusted. A join of an attribute to its anchor, with no column of
    the anchor used, is left out.
  - **User variables:** a view reads a user variable from the querying session when it is queried. A filter on
    `@changingTimepoint` inside the `GROUP BY` of a historized attribute worked, for a string and a `DATETIME`, and the join
    was still pruned.
- **Step 2 is done**, except a field for the bucket count in the modeler. `derive.js` reads `buckets` from the model's
  metadata and takes 8 without it, but the modeler drops a setting it does not know, so only a hand-written model or the
  portable generator can set it for now.
- **Step 3: uni runs on the server.**
  - **What is written:** the uni templates, seven `starrocks-*` models and their golden files. The lint is clean, and the
    C# renderer, the portable generator and the modeler give the golden files.
  - **What ran:** each model on an empty server deploys without an error and every view it makes can be queried, except
    `starrocks-plain`. That model's original naming gives the stage two columns of the same name. Every target does this,
    and it is known from PostgreSQL.
  - **The tests** of what the perspectives, keys and checks show are below, with those of bi and crt.
- **The facts the templates rest on** were read on 2026-12-03 from the 4.1 documentation and source (branch-4.1 at `afe298f`):
  the clause order of `CREATE TABLE`, the key column types (no `DECIMAL` or `CHAR` in a primary key, which the data type
  converter avoids), distribution by key columns only, generated columns, the property syntax, colocation groups across
  databases, string escaping, `json_object` (no `DATE` or `DATETIME` values, so the integrity checks write values as text),
  and the pruning rule.
- **Point-in-time and difference perspectives** (2026-12-04, after 1.0.6). Since a view reads a user variable when it is
  queried (step 1), uni has them, with the rewinders and `pkey_`, as 2.3 says. On the server:
  - each model deploys and every view can be queried;
  - the point-in-time perspective shows the version at the time;
  - it is pruned as the latest one is;
  - at now it equals the now perspective, and `pkey_` equals `key_`;
  - the difference perspective shows each change in the interval with the values in effect then, for the attributes
    selected.

- **Step 4: bi and crt** (2026-12-04), from Snowflake's bi and crt, which have the perspectives that take a time:
  - **What is written:** the templates in `SQL/StarRocks/bi` and `crt`, with uni's knots, anchors, nexuses and keys;
    fourteen more models (`starrocks-*-bi`, `-crt`) and their golden files; the lint is clean.
  - **What ran:**
    - each model deploys on an empty server and every view can be queried, `starrocks-plain-bi` and `-crt` aside, as
      in uni;
    - by hand, over a few rows of corrections, retractions and two positors, what the perspectives show is what
      Snowflake's would show:
      - the time-traveling perspective before and after a correction;
      - the latest after a retraction;
      - a negative assertion that hides what came before it;
      - the rewinders per positor;
      - the difference perspectives;
      - the checks of more than one assertion at a time;
    - pruning reads the posit and annex of the columns used, and the table of positors.
- **The tests** (2026-12-04): `tools/starrocks-tests.ps1` in sisula runs `starrocks-tests/run.sh` in the codespace. They are
  the suites of the Snowflake tests with the same rows and expectations: perspectives, keys, integrity and decisiveness in
  uni, bi and crt, and every model deployed. All 154 checks pass. Writing them found two things:
  - **A crt difference perspective of a tie without identifiers** showed a posit after another one had replaced it for
    one of the tie's anchors. Snowflake's keeps the latest for each anchor at each time, and so does StarRocks's now.
  - **A StarRocks bug** (4.1.8, with `enable_rbo_table_prune` on): a filter on an expression of columns of both the
    posit and the annex, above a `GROUP BY` or a window that groups on them, fails in the optimizer
    (`CastOperator cannot be cast to ColumnRefOperator`). A filter on the `ViolationKey` of a temporal duplicate did
    that, so its key is made with `max()`, which is the same in a group and keeps the filter above the `GROUP BY`. It
    is StarRocks issue #82546 (a filter that compares an expression of columns of both sides of a join with a constant
    fails in `JoinReorderCardinalityPreserving`), fixed on 2026-11-26 in `main` and the branches 4.0, 4.1 and 4.2, so
    in 4.0.18 and 4.1.9; the `max()` stays for the versions before them. A query a user writes over an assembled
    view can still meet it on those versions.
- **The release** (step 5), on 2026-12-04: the generator, with its tests and documentation, is in `anchor-modeling-skill`.
  A model written by hand without an `identity` on an attribute or tie now gets the model's `positIdentity` as the type
  of its posit ids in bi and crt (in `SQL/Helpers.js`, as the modeler does when it loads a model).
- **Still to do:** the bucket count in the modeler (step 2).

## 3. After StarRocks: Teradata, Citus, Redshift and DuckDB

Once StarRocks is done, the next targets are Teradata, Citus, Redshift and DuckDB, each added as described in
`docs/GENERATORS.md` (*Adding a database*).

### 3.1 A branch to take ideas from

The branch `delostilos/issue228` has a first version of all four. It was written by Juan Jose van der Linden between October 2022
and April 2023 for issue #228, which is still open. It is kept for that reason; do not delete it until these targets are done.

**What it has:**

- **For each of the four:** a uni and a crt directive (bi says it is not supported), a naming file
  (`SQL/<Database>/NamingConvention.js`), and the database in the modeler's list.
- **Shared templates** in `SQL/Common/`, with the differences between databases as `switch` cases on the target:
  - in uni, the tables of knots, anchors, attributes and ties, knot equivalence views, and latest and now views of attributes
    and anchors;
  - in crt, the posit and annex tables and the assembled views of attributes and ties.
- **Idioms for each database:**
  - **Teradata:** no `IF NOT EXISTS`, so the script looks the table up in `DBC.TablesV` first; `REPLACE VIEW` instead of
    `CREATE OR REPLACE VIEW`.
  - **Citus:** sequences instead of identity columns in a primary key; no foreign keys from distributed tables to knots, which
    are reference tables; its own schema tracking.
  - **Redshift:** `DISTSTYLE KEY DISTKEY(<identity>) SORTKEY(<identity>)` for anchors and their attributes, and `DISTSTYLE ALL`
    for small tables.
  - **DuckDB:** sequences instead of identity columns, and data type lists in `modules/DataTypeConverter.js`.
- **The latest version of an attribute, picked for each database:** `DISTINCT ON` for PostgreSQL, Citus and DuckDB,
  `KEEP (DENSE_RANK LAST ...)` for Oracle, `QUALIFY ROW_NUMBER()` for Snowflake and Teradata, `LIMIT 1 OVER` for Vertica, and
  `ROW_NUMBER()` in a subquery for Redshift.
- **Two ideas master does not have:**
  - a `RecordedAt` column (the recording time, with now as its default) on every table when metadata is off;
  - `'infinity'` as the end of time in PostgreSQL. Master uses `'9999-12-31'` everywhere.

**What it does not have:** nexuses, tie perspectives, rewinders, point-in-time and difference perspectives, triggers, natural
keys, integrity checks, and bi. Nothing in the branch shows that its SQL was run on any of the four databases.

**It cannot be merged.** It is written as JavaScript sisulets for the original evaluator, which was removed on 2026-11-16, and
it is based on a master from 2024. Take the idioms from it, not the code. As for every database, each of the four gets its own
Sisula templates, starting from the nearest existing set; the differences go into those templates and `derive.js`, not into
switches.

### 3.2 Notes

- **Citus** is an extension of PostgreSQL, so its templates start from PostgreSQL's.
- **DuckDB** runs as a single program, Windows included, so it can be tested on the laptop, as the portable PostgreSQL was.
- **Order:** decided when StarRocks is done.
- **The two ideas** (`RecordedAt`, `'infinity'`) are decisions for all databases, not only these four. Take them up separately.
