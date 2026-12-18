# Anchor Modeling constructs

This document explains the building blocks of an Anchor model, what each one is for, and how it
turns into database objects. It is written for anyone creating or reading models with this tool,
whether a person drawing in the modeler or an agent reading the XML to generate SQL or build a
semantic layer on top of the result.

Examples throughout come from [example.xml](../example.xml), a small model of a theatre business.
See http://www.anchormodeling.com for the theory behind the technique.

## The idea in brief

Anchor Modeling splits a domain into very small pieces, in the sixth normal form except where a
relationship must be recorded as a whole (see [ties](#atomic-relationships) and
[nexuses](#nexus)):

- **Things** that have an identity get their own table, holding nothing but that identity.
- **Every property** of a thing gets its own table.
- **Every relationship** between things gets its own table.

Because each piece lives on its own, the model can grow by adding new tables rather than
altering existing ones. Old queries keep working when the model is extended, and history can be
kept for exactly the properties and relationships that need it. Data is only ever added, never
updated in place, so a change is recorded as a new row with a later time rather than an
overwrite.

The result is many narrow tables, which often works in favor of query performance:

- A query that needs only a few attributes reads only their tables, which are much smaller than
  a wide table holding every property.
- A selective condition on one narrow table cuts down the rows early. A cost-based optimizer with
  column statistics can start from the most selective table and join outward, so the tables work
  much like indexes do.

For convenience, the generator also creates views, called perspectives, that join the pieces
back together into one wide row per thing. Optimizers that support join elimination skip the
tables a query against a perspective does not use.

## Constructs at a glance

| Symbol | Construct | XML element | Models | Becomes in the database |
|---|---|---|---|---|
| <img src="images/anchor.svg" height="24" alt="Anchor: filled red square"> | [Anchor](#anchor) | `<anchor>` | A thing with an identity, such as an actor or a stage | A table with one identity column |
| <img src="images/attribute.svg" height="24" alt="Attribute: circle"> <img src="images/attribute_historized.svg" height="24" alt="Historized attribute: double circle"> | [Attribute](#attribute) | `<attribute>` | A property of an anchor or nexus, such as a name | A table of values, keyed by the owner's identity |
| <img src="images/knot.svg" height="24" alt="Knot: rounded square"> | [Knot](#knot) | `<knot>` | A small, shared set of values, such as genders | A lookup table of identities and values |
| <img src="images/tie.svg" height="24" alt="Tie: filled grey diamond"> <img src="images/tie_historized.svg" height="24" alt="Historized tie: double diamond"> | [Tie](#tie) | `<tie>` | A relationship between anchors, such as who is cast in what | A table with one column per role |
| <img src="images/nexus.svg" height="24" alt="Nexus: red square with a white diamond inside"> | [Nexus](#nexus) | `<nexus>` | An event with its own identity and properties, such as a performance | A table holding the identity and its role references |
| <img src="images/role.svg" height="24" alt="Role: line with a single bar"> <img src="images/role_identifier.svg" height="24" alt="Identifier role: line with three bars"> | [Role](#role) | `<role>` | How an anchor, nexus or knot takes part in a tie or nexus | A column in the tie or nexus table |
| <img src="images/identifier.svg" height="24" alt="Identifier: grey circle with a keyhole"> <img src="images/identifier_historized.svg" height="24" alt="Historized identifier: double grey circle with a keyhole"> | [Key and identifier](#keys-and-identifiers) | `<key>`, `<identifier>` | A natural key, such as a stage being identified by its name | Key views (Snowflake, SQL Server, PostgreSQL) |

Where a construct has two symbols, the second, doubled outline marks the historized variant. On a
role, a single bar marks a role that is not an identifier and three bars mark an identifier role.

Most constructs can also carry a `<description>`, a `<metadata>` element with settings, and a
`<layout>` element with the diagram position.

## The example model

![The example model as drawn in the modeler](images/example.svg)

Stages (venues) play programs (shows). Actors have parts in programs and are cast in events.
An event is one performance of a program on a stage at a certain time.

## Anchor

An anchor represents a kind of thing in the domain that has an identity of its own and that you
want to say things about over time: a person, an actor, a stage, a program.

```xml
<anchor mnemonic="AC" descriptor="Actor" identity="int">
    <description>An actor, a person who performs parts in programs and is cast in events.</description>
    <attribute .../>
</anchor>
```

- `mnemonic` is a two-letter code, unique in the model. It prefixes every generated name.
- `descriptor` is the readable name, written in PascalCase.
- `identity` is the data type of the surrogate identity. Pick one large enough for the number of
  instances you expect.
- The generated table holds only the identity (`AC_Actor` with column `AC_ID`). Everything known
  about an actor lives in attribute and tie tables.
- Set `generator` in the metadata if the database should create identities for you from a
  sequence.

**Use an anchor when** the thing has an identity that persists while its properties change, and
other things relate to it. **Do not use an anchor when** the thing is just a value picked from a
short list, such as a status or a category. That is a [knot](#knot).

## Attribute

An attribute is a single property of an anchor or a nexus, such as an actor's name or an event's
audience size. Each attribute gets its own table.

```xml
<attribute mnemonic="NAM" descriptor="Name" timeRange="datetime" dataRange="varchar(42)">
    <description>Name of the actor, such as a stage name.</description>
</attribute>
```

- `mnemonic` is three letters, unique within its anchor or nexus.
- An attribute has either a `dataRange` (a data type, for its own values) or a `knotRange` (the
  mnemonic of a knot whose values it uses), never both.
- A `timeRange` makes it historized: every change is kept, stamped with the time it happened.

This gives four flavors:

| Flavor | Declared with | Example | Use when |
|---|---|---|---|
| Static | `dataRange` | Program name, event audience | The value is not expected to change once recorded |
| Historized | `dataRange` + `timeRange` | Actor name, program length | You need to know what the value was at an earlier point in time |
| Knotted static | `knotRange` | Actor gender | The value comes from a small shared set and does not change |
| Knotted historized | `knotRange` + `timeRange` | Actor professional level | The value comes from a small shared set and changes over time |

For the actor name in the example, the generated table is `AC_NAM_Actor_Name`, with the columns:

- `AC_NAM_AC_ID`, the actor it belongs to
- `AC_NAM_Actor_Name`, the value
- `AC_NAM_ChangedAt`, the time the value became valid

A knotted attribute stores a reference to the knot instead of a value, and the perspectives join
in the knot's value for you.

**Settings in `<metadata>`:**

- `restatable`: whether the same value may be recorded twice in a row over changing time (a
  restatement). Turn it off to add a constraint that rejects restatements with an error.
- `idempotent`: if on, the triggers silently skip a restatement instead of storing it, so loading
  the same data again changes nothing. This holds even when restatements are allowed. Not
  recommended when data can arrive out of order with respect to changing time.
- `assertive` (bi and crt): if on, the same value asserted again later with the same reliability
  gets an assertion of its own. If off, the triggers silently skip such a re-assertion.
- `deletable`: allows "deleting" values by updating to null, moving the affected rows to a
  deletion table.
- `equivalent`: allows several equivalent values at once, for example one per language or per
  tenant.
- `checksum`: adds a computed checksum column, for data types too large to index.
- `privacy`: what to do if the data becomes subject to privacy regulation, such as a GDPR request
  to be forgotten. This is informational only.
- `encryptionGroup`: marks the data for encryption at rest, grouped by the name given.

## Knot

A knot is a small, shared set of values that rarely or never changes, such as genders, ratings or
event types. Knots keep repeated strings out of attribute and tie tables and give one place to
maintain the list.

```xml
<knot mnemonic="RAT" descriptor="Rating" identity="tinyint" dataRange="varchar(42)">
    <description>Rating of how well an actor performs a part in a program.</description>
</knot>
```

- `mnemonic` is three letters, unique among knots.
- `identity` is usually a small type such as `tinyint`, since the set is small.
- `dataRange` is the type of the values themselves.
- A knot is used through a `knotRange` on an attribute, or through a role in a tie or nexus.
- `equivalent` and `checksum` work as for attributes.

**Use a knot when** the values form a closed, fairly stable list that many rows refer to.
**Use a plain attribute when** the values are open-ended, such as names, amounts or dates.

## Tie

A tie is a relationship between two or more anchors, possibly including knots. Each participant
takes part through a [role](#role), and a tie must involve at least two anchor roles (the same
anchor may appear twice, as in parent and child).

```xml
<tie timeRange="datetime">
    <role role="part" type="AC" identifier="true"/>
    <role role="in" type="PR" identifier="true"/>
    <role role="got" type="RAT" identifier="false"/>
</tie>
```

The tie's name is built from its roles, so the example above becomes `AC_part_PR_in_RAT_got`,
with the columns `AC_ID_part`, `PR_ID_in` and `RAT_ID_got`.

### Cardinality

The `identifier` flag on each role decides the cardinality. Roles marked as identifiers together
form the primary key of the tie.

| Identifier roles | Cardinality | Example |
|---|---|---|
| All anchor roles | Many-to-many | An actor can be cast in many events, and an event casts many actors (`EV in`, `AC wasCast`) |
| Some anchor roles | Many-to-one, from the identifier side | Each event has one program and one stage (`PR content`, `ST location`, `EV of`, where only the event is an identifier) |
| None | One-to-one | An actor has at most one partner at a time, and the partner has at most one partner too (`AC partner`, `AC with`) |

A knot role marked as an identifier is part of the key, so the same pair of anchors can be
related once per knot value (parent and child, once per parental type). A knot role not marked
as an identifier is a value of the relationship, such as the rating an actor got for a part.

### Atomic relationships

A tie with identifier roles and more than one non-identifier role is in the fifth normal form
rather than the sixth. It could be split into one tie per non-identifier role without losing any
data, but the split would lose a constraint: that the relationship is always recorded as a whole,
never with some of its parts missing. Use such a tie when that requirement holds. The example's
`PR content`, `ST location`, `EV of` states that an event always has both a program and a stage,
recorded together. Two separate ties would allow an event with a stage but no program.

### Flavors

As with attributes, a tie is static or historized (with a `timeRange`), and knotted or not:

- **Static tie:** the relationship holds once established, such as an actor being a person.
- **Historized tie:** the relationship can begin and end, such as which program a stage is
  playing. A new row with a later time replaces the earlier one.
- **Knotted tie:** carries a value from a knot, such as a rating.

A historized tie cannot delete a relationship that has ended, since history is only added to. A
common pattern is to include a knot role that records the state, as the `Ongoing` knot does for
partnerships: the end of a partnership is recorded as a new row saying it is no longer ongoing.

Ties support `restatable`, `idempotent`, `assertive` and `deletable` in their metadata, with the
same meaning as for attributes.

### Constraints

The identifiers are one key of a tie. Anything more that the tie should keep is written as a
`<constraint>` after its roles, with a rule in the constraint notation of
[CONSTRAINTS.md](CONSTRAINTS.md). In a timetable, a room in a time slot has one lecturer, so the
room and the slot are the identifiers; and a lecturer is in one room in a time slot, which is a
second key:

```xml
<tie timeRange="date">
    <role role="teaches" type="LE" identifier="false"/>
    <role role="in" type="RO" identifier="true"/>
    <role role="at" type="TS" identifier="true"/>
    <constraint rule="{({teaches, at}, 1, *), (in, 1, 1)}"/>
</tie>
```

The rule is a set of terms, each its roles, a least and a most: each combination of the other
roles of the constraint occurs with between least and most combinations of the term's roles,
among the rows of the tie (at any time, for a historized tie). This one says: at any time, each
combination of a lecturer and a slot occurs with exactly one room.

The modeler shows the number of a tie's constraints in a small circle on the tie, what they say
when it is pointed at, and a field for each in the tie's form; `u` on roles of one tie writes the
constraint that makes them a key. The generated code does not check constraints yet: it lists
them in a comment at its end, and what each database will do is in CONSTRAINTS.md and
[TIE-KEYS.md](TIE-KEYS.md).

## Nexus

A nexus is an event-like entity: something that happens at a point in time, involves one or more
anchors, and has properties of its own. In the example, an event is one performance of a program
on a stage, with a date, an audience size and a revenue.

```xml
<nexus mnemonic="EV" descriptor="Event" identity="int">
    <attribute mnemonic="DAT" descriptor="Date" dataRange="datetime" chronicle="1"/>
    <attribute mnemonic="AUD" descriptor="Audience" dataRange="int"/>
    <role role="wasHeldAt" type="ST" identifier="false"/>
    <role role="wasPlayed" type="PR" identifier="false"/>
    <role role="of" type="ETY" identifier="false"/>
</nexus>
```

A nexus combines features of an anchor and a tie:

- Like an anchor, it has its own identity (`EV_ID`) and can have attributes.
- Like a tie, it has roles that reference anchors and knots. It must reference at least one
  anchor. Its roles are stored as columns on the nexus table itself, and they are never
  identifiers, because the nexus's own identity already identifies it.
- Ties can reference a nexus, as the casting tie does: `EV in`, `AC wasCast`.
- The nexus itself is immutable once recorded, so its roles are static.
- A nexus is equivalent to an anchor with one static tie per role. Storing the roles together on
  one table puts a nexus with more than one role in the fifth normal form rather than the sixth,
  for the same reason as for [atomic ties](#atomic-relationships): every event is recorded with
  all its roles at once, and none of them can be missing.

**Chronicle.** An attribute with a `chronicle` ordinal of 1 or more places the nexus in time.
Every nexus should have at least one, and the modeler warns if it has none. If several attributes
are marked, the ordinal orders them.

**Use a nexus when** a relationship is really a happening in its own right: it has its own
properties, other things need to refer to it, or the same anchors can be involved in it many
times. **Use a tie when** the relationship is fully described by who takes part, with at most a
knot value and a history of changes.

The example deliberately models the event's program and stage twice, once as nexus roles and once
as the tie `PR content`, `ST location`, `EV of`, to show both styles side by side. In a real model
you would pick one.

## Role

A role says how a participant takes part in a tie or a nexus.

- `role` is the name of the part played, written in camelCase. It must be unique within its tie,
  which is what lets the same anchor take part twice, as with `parent` and `child`.
- `type` is the mnemonic of the anchor, nexus or knot playing the role.
- `identifier` makes the role part of the key. See [cardinality](#cardinality).
- `coloring` is a diagram color only, with no effect on the database.

Choose role names that read as a sentence together with the anchors: "actor **part** (in)
program **in**, **got** rating".

## Keys and identifiers

Surrogate identities (`AC_ID`) are what the model uses internally, but data from source systems
usually arrives with natural keys: a stage is known by its name, an event by its date, stage and
program. Keys describe these natural keys so that incoming data can be matched to existing
identities.

A **key route** is a path through the model that collects the values making up one natural key.
Each step on the path is a `<key>` element placed on an attribute or a role:

- `of` is the anchor or nexus being identified.
- `route` names the key, such as `1st` or `2nd`, so one entity can have several natural keys.
- `stop` is the position of this step along the path.
- `branch` separates parallel paths within the same route.

The event's first route in the example goes through three branches:

| Stop | Branch | Element | Contributes |
|---|---|---|---|
| 1 | 1 | `EV` attribute `Date` | The date of the event |
| 2 | 2 | `EV` role `wasHeldAt` | A path to the stage |
| 3 | 2 | `ST` attribute `Location` | The stage's location |
| 4 | 3 | `EV` role `wasPlayed` | A path to the program |
| 5 | 3 | `PR` attribute `Name` | The program's name |

So an event is identified by its date, the location of its stage and the name of its program.
The stage itself has two routes: the `1st` by location and the `2nd` by name.

Each branch starts at the anchor or nexus that `of` names and ends in a value. The stops are
numbered across the whole route, in the order the values make up the key, and along each branch in
the order it is walked:

- An attribute of what the branch has reached is a value, and ends the branch. A knotted attribute
  gives the value of its knot.
- A role of a nexus leads from the nexus to what the role refers to, in one stop, as `wasHeldAt`
  does above. A knot role, of a nexus or a tie, gives the value of its knot and ends the branch.
- A tie takes two stops in a row: the role the branch enters it by and the role it leaves it by.
  Both are needed, since an anchor can play more than one role in a tie, as an actor is both
  `parent` and `child`.

A route gives every identity one key only if every step on it is functional. An attribute and a
role leading out of a nexus always are. A tie is functional when no role other than the one it is
entered by is an identifier, and a branch that enters a nexus by one of its roles never is, since an
anchor can take part in many. A route that passes a historized attribute or tie changes over time.
Uniqueness, that no two identities have the same key, is a property of the data, which the model
cannot promise.

An `<identifier route="..."/>` on an anchor or nexus declares that the route is used as an
identifier for it. An identifier is historized if an attribute or a tie on its route is historized,
since the key can then change over time.

In the modeler, keys are drawn as routes on the diagram. To make one, select the anchor or nexus it
identifies and then what the route passes, in order (attributes and roles; a knot is not a stop),
and pick *Create key from selected*; *Add selected to key* continues the selected route, on a new
branch when the anchor or nexus is in the selection too. When a model is opened, the modeler checks
its routes with the same rules as the generators and writes what is wrong to the browser's console.

Snowflake, SQL Server and PostgreSQL (uni, bi and crt) turn every route into three objects:

- `key_<anchor>_<route>`, a view with the key of every identity, from the latest perspectives. A
  value that has a checksum, such as a geography, is followed by the checksum, which is what it is
  matched on (`hash(value)` in Snowflake, the MD5 of the value in SQL Server and PostgreSQL).
- `pkey_<anchor>_<route>(changingTimepoint)`, the key of every identity at a changing time, for a
  route that passes something historized.
- `ic_key_<anchor>_<route>`, the keys that more than one identity has and the identities that have
  more than one key, since no database enforces that on a view. In Snowflake
  `IntegrityViolations` includes it; in PostgreSQL it is a view of its own, with the key as jsonb.

Snowflake enforces no keys, so its generated SQL has the integrity checks instead, as views (`ic_<table>`
for every table, `ic_<attribute>` and `ic_<tie>` for what a posit and its annex say together in bi
and crt) and `IntegrityViolations`, which holds them all. Besides keys, references and restatements,
they find temporal duplicates and assertions that overlap or contradict at a time, which SQL Server's
assembled views and triggers reject.

With `naturalKeyAttributes` (*Create natural key attributes*), SQL Server also makes a table of the
key of every identity that has all of its values, `<anchor>_<route>`, with a primary key on the
identity and a unique constraint on the key, and a procedure that fills it from the key view,
`refresh_<anchor>_<route>`. The procedure fails, and leaves the table as it was, when two identities
have the same key; the table gives lookups an index.

A route that breaks one of the rules above is left out, with a comment in the script that says why,
and one that is not functional is generated with a comment that says where. In crt every key is per
positor. Other targets keep the keys in the model without generating objects from them.

## Descriptions

Add a `<description>` to anchors, attributes, knots, ties, nexuses and roles, and one directly
under `<schema>` for the model as a whole. Descriptions are written to the database as comments,
which catalogs, documentation tools and AI agents building semantic models can read.

Good descriptions say what an instance is, not how it is stored: "A single performance of a
program held at a stage", not "Nexus table for events". For attributes, mention the unit or format
when it is not obvious, and for knots, give example values.

## Capsules

A capsule groups parts of a model into a separate database schema, for separation of concerns.
It is set per construct in `<metadata capsule="..."/>` and defaults to the model's encapsulation
setting (`dbo` unless changed).

## Generated objects and naming

With the default naming, names are built from mnemonics and descriptors:

| Object | Pattern | Example |
|---|---|---|
| Anchor table | `{mnemonic}_{descriptor}` | `AC_Actor` |
| Anchor or nexus identity | `{mnemonic}_ID` | `AC_ID` |
| Attribute table and value column | `{anchor}_{attribute}_{anchor descriptor}_{attribute descriptor}` | `AC_NAM_Actor_Name` |
| Attribute changing time | `{anchor}_{attribute}_ChangedAt` | `AC_NAM_ChangedAt` |
| Knot table and value column | `{mnemonic}_{descriptor}` | `GEN_Gender` |
| Tie table | `{type}_{role}` for each role, joined by `_` | `AC_part_PR_in_RAT_got` |
| Tie role column | `{type}_ID_{role}` | `AC_ID_part` |

The original naming (`naming="original"`, which came before these names) names the knot value of a knotted attribute
in the perspectives after the knot alone, such as `UTL_Utilization`. So a model with that naming cannot have two
attributes of one anchor or nexus on the same knot: a perspective would get two columns of the same name, which no
database takes. The modeler warns about it in the browser's console when it loads such a model. Use the default
naming, or a knot for each attribute.

The generator also creates perspectives, which join an anchor, nexus or tie together with its
attributes and knots into one row:

| Perspective | Prefix | Shows |
|---|---|---|
| Latest | `l` | The most recent value of everything, for example `lAC_Actor` |
| Point-in-time | `p` | Values as they were at a given time (a function taking the time; in StarRocks a view, see below) |
| Now | `n` | Values as of the current time |
| Difference | `d` | Every change between two times |

For querying and for semantic models, the latest perspectives are usually the right starting
point, rather than the individual tables.

### Perspectives in Snowflake

Snowflake compiles the body of a view or a function when it is used, not when it is created, and
it cannot evaluate everything that SQL Server can:

- A point-in-time or time-traveling function cannot be called for each row of another table, as in
  `FROM dates d, TABLE(pAC_Actor(d.at))`. Snowflake rejects a function called like that when its
  argument is used in an outer join, a window or a subquery ("Unsupported subquery type"), and a
  perspective needs all three. Call it once for each time instead. The difference perspectives
  show every change in an interval, and they are built without such calls: they join each change
  to the values in effect then.
- In crt the time-traveling functions work out the views of all positors and keep the one asked
  for, so that the latest, point-in-time and now perspectives can call them for each positor. A
  positor has to be in the table of positors (`_Positor`) for anything of its to show.
- Snowflake has no encryption groups (see *What each database implements*): an attribute in one keeps its own type,
  and its values are stored as they are loaded.

### Perspectives in StarRocks

StarRocks has no function that returns a table, so every perspective is a view. A perspective that takes a time reads it
from a user variable, which a view reads from the session that queries it, when it is queried:

```sql
SET @changingTimepoint = '2024-06-01 00:00:00';
SELECT * FROM pAC_Actor;                          -- point in time; also rAC_NAM_Actor_Name and pkey_...

SET @intervalStart = '2024-01-01', @intervalEnd = '2024-12-31';
SET @selection = 'NAM PLV';                       -- the attributes whose changes to show; NULL for all
SELECT * FROM dAC_Actor;                          -- difference
```

The variables have the names of Snowflake's arguments. One that is not set is NULL. A point-in-time perspective then
has no value of a historized attribute, and a difference perspective has no row, as with a NULL time on other databases.

In bi and crt the time-traveling perspective (`t`) and the rewinders also read `@positingTimepoint`, what was known
then; the latest, point-in-time and now perspectives show what is known now. In crt `t` shows the view of one positor,
`@positor` (nothing when it is not set), and the assertions of one kind, `@assertion` (`'+'`, `'-'` or `'?'`, all of them
when it is not set); the latest, point-in-time and now perspectives show the positive assertions of every positor in the
table of positors (`_Positor`, which has positor 0 from the start). A rewinder shows the posits of `@positor`, or of
every positor when it is not set.

```sql
SET @positor = 0, @changingTimepoint = '2024-06-01', @positingTimepoint = '2024-07-01', @assertion = '+';
SELECT * FROM tAC_Actor;
```

In bi and crt an attribute or a tie is a posit table, hashed on the anchor's identity in the anchor's colocation group,
and an annex table, hashed on the posit's identity. The identity of a posit is given by the load, as every identity is.

StarRocks leaves out the joins that a query of a perspective does not use (table pruning) only when two session
variables are set, for each session or for all:

```sql
SET GLOBAL enable_rbo_table_prune = true;
SET GLOBAL enable_cbo_table_prune = true;
```

The keys of a knot's value, and of a one-to-one tie, are declared but not enforced. StarRocks trusts them when it plans
a query, so a value stored twice gives wrong results; the integrity checks (`IntegrityViolations`) find it.

## Temporalization

The model's temporalization setting decides what kinds of time the database keeps:

- **uni** (uni-temporal) keeps changing time only: when a value became valid in the domain.
- **crt** (concurrent-reliance-temporal) also keeps when each value was recorded, by whom (the
  positor), and how reliable it is thought to be, so that conflicting or retracted statements can
  coexist.
- **bi** (bitemporal) keeps changing time and the time each value was recorded (positing time),
  using the same posit and annex tables as crt.

The constructs and the model are the same in all three. Only the generated tables and
perspectives differ.

### What each database implements

Some features are implemented only for some databases and temporalizations:

| Feature | SQL Server uni | SQL Server bi, crt | Snowflake uni | Snowflake bi, crt | PostgreSQL uni | PostgreSQL bi, crt | Vertica | BigQuery | Oracle | StarRocks |
|---|---|---|---|---|---|---|---|---|---|---|
| Equivalence | yes | no | yes | no | yes | no | no | no | no | no |
| Encryption groups | yes | no | no | no | no | no | no | no | no | no |

Where a feature is not implemented, the generator ignores it, as if the model did not have it:
- No knot or attribute is equivalent.
- An attribute in an encryption group keeps its own type and is stored unencrypted. The generated SQL says so in a
  comment above the attribute's table.

The table is in `SQL/Helpers.js` (`FEATURES`), for every generator that runs on the model. The modeler reads the same table and
hides what the selected database and temporalization do not implement: the setting of equivalence and its suffix and
type, the default encryption group, and the Equivalent and Encryption group fields of knots, attributes and
identifiers. What a model already says about them stays in it (saving writes it out), and the modeler logs in the
browser's console how many items have it, since the generated SQL ignores it.

### PostgreSQL and Vertica

The generators of PostgreSQL and Vertica (bi and crt, and Vertica uni) are Sisula templates over the JSON bindings, like Snowflake's, in each database's
own SQL. They make the tables of knots, anchors, nexuses, attributes and ties (the posit and annex tables of attributes and ties),
the assembled views, the rewinders and the perspectives, the schemas that the model names, and the descriptions as comments. Vertica makes no triggers, so data is loaded into the tables, as it
is in Snowflake; PostgreSQL makes them (see below).

- **PostgreSQL** makes every perspective: time traveling (`t`), latest (`l`), point-in-time (`p`), now (`n`) and difference (`d`), with
  functions in SQL that return a table. Keys are enforced by the database. An identifier is at most 63 bytes in PostgreSQL, and the
  longest of the generated ones, such as the name of a sequence or a constraint, has to stay within it. A geography
  needs PostGIS. The uni-temporal generator is a set of Sisula templates as well (from Snowflake's, with equivalence, and the
  latest, point-in-time, now and difference perspectives of anchors, nexuses and ties). It has the triggers of the latest views (see
  "Loading through the latest views"), in all three temporalizations, written for PostgreSQL's row-level triggers: the rows of an
  insert are taken in the order they have, and an update states what has another value than the row had. In uni, a deletable
  attribute, nexus attribute or tie has its deletable column in the latest view, and a null with that column set moves the history
  to the deletion table, which the trigger makes the first time it is needed (in bi and crt a null is a retraction). The natural
  keys (`key_`, `pkey_` and `ic_key_`, see "Keys and identifiers") are made in all three temporalizations; they have no key
  tables, and uniqueness is checked by `ic_key_`, since a key is not a primary key.
- **Vertica** has no function that returns a table, so the rewinders are views that show what is known now (`r` before the name of an
  attribute or tie) and only the latest (`l`) and the now (`n`) perspectives are made, in all three temporalizations (uni has
  the tables and the two views of anchors, nexuses and ties, over the tables themselves).

### BigQuery

The generators of BigQuery (GoogleSQL) are Sisula templates for uni, bi and crt, made from Snowflake's and then by hand where BigQuery
differs. A dataset is the schema. What BigQuery does not have shapes the SQL:

- **No sequences and no identity column** that is generally available, so the load gives an identity to every anchor, nexus, knot and
  posit (`generator` in the model has no effect).
- **No unique constraints**, and primary and foreign keys are `NOT ENFORCED` (a primary key is written first in the table, the foreign
  keys after it). What is unique is kept so by the load, and the integrity checks (`ic_<table>`, `IntegrityViolations`) say when it
  is not, as they do in Snowflake.
- **No computed column**: a checksum is a plain `int64` column that the load fills in (`FARM_FINGERPRINT` of the value), and the
  assertion of a crt annex row (+, ? or -) is computed from its reliability where an annex is read.
- **Table functions** (`CREATE TABLE FUNCTION ... AS (query)`) for the rewinders and the perspectives that take a time, with no
  `RETURNS` clause, so the columns are the query's. A table function cannot be called for each row of another table, and a join
  condition cannot have a correlated subquery: a historized attribute is joined through a derived table that keeps the latest row of
  each owner (`QUALIFY`, which has a `WHERE TRUE` before it where there is no other `WHERE`).
- Descriptions are `OPTIONS(description='...')`, and `ALTER ... SET OPTIONS` for the tables and columns; a backslash and a single
  quote in a description are escaped with a backslash.
- The natural keys (`key_`, `pkey_`, `ic_key_`) are made as in Snowflake, with the key of a violation as text (`TO_JSON_STRING`). There
  is no equivalence.

None of it has been run on BigQuery. It is linted (`tools/lint-sql.ps1` knows BigQuery) and generates in the modeler and in the portable
generator, but BigQuery's own parser has not seen it: expect to find what it rejects by running it, as Snowflake's and PostgreSQL's
SQL taught.

### Oracle

The Oracle generators (uni, bi and crt) are Sisula templates over the JSON bindings, written for **Oracle
Database 19.7 or later** from PostgreSQL's (the same tables, views, functions, triggers and keys), in Oracle's own SQL and PL/SQL. They
have been parsed (`tools/oracle-syntax.ps1` in the sisula repository runs the PL/SQL grammar of ANTLR on every model's script, and
`tools/oracle-tests/` has the checks to run on a server), but **they have not been run on an Oracle server**: expect to find what Oracle
rejects by running them, as Snowflake's and PostgreSQL's SQL taught. What was decided, and why:

- **Names** are not quoted: Oracle folds them to upper case, so the objects can be written in any case in queries. A name is at most 128
  bytes (12.2 or later) and cannot start with an underscore, so the table of positors in crt is `Positor_` where PostgreSQL has `_Positor`;
  a mnemonic can be a word that Oracle reserves, so table aliases are written inside double quotes.
- **Schemas** are users, which a script cannot sensibly create: `CreateSchemas` only lists the ones the model uses. A model whose schema
  is `public` (what a model from another database has), or none, makes everything in the schema that the script is run in.
- **A script can be run again**: tables and sequences are made in a block that lets `ORA-00955` (the name is used) pass; views,
  functions, procedures and triggers are `CREATE OR REPLACE`.
- **Perspectives**: the latest and now perspectives are views, and the point-in-time, difference and time-traveling ones are SQL table
  macros (`SQL_MACRO`, 19.7 or later), which are called in a `FROM` clause. Oracle does not take a subquery in the `ON` of a
  `LEFT JOIN`, so the latest version of an attribute is joined as an inline view.
- **Triggers**: the latest views have `INSTEAD OF` triggers, as in PostgreSQL. Oracle does not let a row trigger read the table it is
  on (`ORA-04091`), which the rules of the attribute and tie tables (a contradiction, a restatement, an idempotent attribute, a
  retraction) do, so they are in procedures, `ip_<attribute>` and `ip_<tie>`, that the triggers call and a load can call too. A row
  put straight into an attribute table with an `INSERT` is not looked at, as in Snowflake and Vertica. There is no DDL in a trigger
  (it would end the transaction), so the deletion tables of deletable attributes and ties are made with the other tables.
- **Types and values**: a checksum is `raw(16)` and a virtual column over `STANDARD_HASH(value, 'MD5')`, which cannot hash a LOB or an
  `xmltype`, so the checksum of such an attribute is left out. A value of a LOB or an `xmltype` is compared with `DBMS_LOB.COMPARE`.
  A boolean is `number(1)`. Oracle has no empty string (it is null). Parameters of a function have no length or precision.
- **Bi-temporal** follows PostgreSQL's bi (a posit and an annex with the positing time and the reliability, no positor), in the same
  way as crt: the same procedures `ip_<attribute>` and `ip_<tie>` (without a positor), `eq_<attribute>` and `he_<attribute>`
  (the reliability that the latest annex row up to a positing time holds), and `INSTEAD OF` triggers on the latest views and on the
  assembled views. A delete is a posit with the delete reliability, so there are no deletion tables.
- **Not implemented**: equivalence; encryption groups; the scalar functions `pre` and `fol` of bi and crt (nothing uses them).

The SQL of PostgreSQL's generators has been run on PostgreSQL 16 (`tools/postgres-tests.ps1` in the sisula repository: every model is
deployed, and the latest, time-traveling, point-in-time and difference perspectives are tested over rows, as Snowflake's are). The SQL of
Vertica's has been generated and checked for the defects that the Snowflake SQL had (`tools/lint-sql.ps1`), but it has not been run on a
Vertica server yet: Snowflake's was found to need changes only by running it.

## Loading through the latest views

In SQL Server the latest views have triggers, so that data can be loaded with plain `INSERT`,
`UPDATE` and `DELETE` statements against them. Every statement is turned into new rows, since
history is only added to. The same rules hold for attributes and ties, in all three
temporalizations:

- **An insert** states each value given, valid from its changing time, or from now if none is
  given.
- **An update** states only what it changes. A value set to what it already is states nothing,
  unless a changing time or a positing time is set too, which states it again on purpose. A
  new value is a new version from the changing time given, or from now.
- **A static attribute or tie** behaves as if all its values had the same changing time. In
  uni, a value can be added where none is shown, and another value is an error (a
  contradiction). In bi and crt, another value corrects the shown one (see "Corrections"
  below).
- **A reliability without a new value** (bi and crt) asserts the shown version again with that
  reliability. A reliability of 0 retracts it.
- **Null** in a value retracts the shown version in bi and crt. In uni, for a deletable attribute
  whose deletable column is set to 1 in the same update, it moves the history to a deletion table;
  otherwise it does nothing.
- **A delete** retracts the shown versions in bi and crt, each for the positor of the row. In
  uni it removes the shown versions.

The latest views of nexuses take the same statements as those of anchors, in all three
temporalizations; the roles of a nexus are part of its identity and cannot be updated.

PostgreSQL has the same rules (SQL Server's tests, translated, run on PostgreSQL 16 for uni, bi, crt and crt without decisiveness).
Its triggers run for each row, and it cannot tell that a column is in the SET list of an update, only that the column has another value
than before: a value set to what it was, with a changing time or a positing time set to what it was too, is not a statement. Such a
statement is made by an insert instead, through the latest view with the identity or into the assembled view of the attribute or tie. In crt
without decisiveness this means that an update of a historized attribute is always a new version from now, and only a static attribute or
tie is corrected by an update.

The settings then decide what happens to what is stated, the same way for inserts and updates:

| What is stated | What happens |
|---|---|
| Something already stored (identical) | Nothing |
| The same value again later in changing time (a restatement) | Skipped if idempotent; otherwise stored if restatable, or an error |
| The same reliability again later in positing time (a re-assertion, bi and crt) | Stored if assertive, otherwise skipped |
| Another value at a changing time that already has one (uni only) | An error, whatever the settings say |
| Another value at a changing time where the positor holds one (bi, and crt with decisiveness) | A correction: the held posit is retracted at the new positing time |
| Another value at a positing time where the positor holds one (bi, and crt with decisiveness) | An error, whatever the settings say |
| Another reliability for a version at a positing time that already has one (bi and crt) | An error, whatever the settings say |
| An assertion that would make what the positor holds contradict itself (crt without decisiveness) | An error, whatever the settings say |

In bi and crt a later assertion corrects an earlier one, and in crt positors may disagree. What
cannot hold is two assertions of the same version, by the same positor, at the same positing time:
that is a contradiction, as another value at a taken changing time is in uni (a delete, which
writes its retractions directly, is refused by the key of the table instead).

The positing time is now (`sysdatetime()`) unless it is given, and the clock does not necessarily
move between two statements in a row. A retraction or a new reliability that follows the assertion
it is about within the same tick would get the same positing time and be refused as a
contradiction, so give positing times explicitly when statements about the same version follow
each other closely.

### Corrections

Another value at the same changing time, or any other value of a static attribute or tie, is a
correction: in transitional terms, a retraction of the posit that was held and an assertion of the
new one, both at the positing time of the new value. The triggers write the retraction as a row of
its own, with reliability 0 (the delete reliability in crt), so the data says what happened.
Retracting the correction later therefore leaves nothing of the corrected value in effect, where it
used to come back. A historized correction retracts only the version it corrects, so retracting it
shows the version before.

- **bi** is decisive: one value at a time is asserted. Every assertion, inserted or updated,
  retracts the posit in effect at its changing time when that has another value. The constraint
  of each assembled view has the reliability, so that the retraction and the new assertion can
  share a positing time; running the generated SQL again on an older database makes an older
  constraint again with it.
- **crt with decisiveness** works the same way, for each positor on its own: what one positor
  asserts never retracts what another holds. A decisive positor holds a single assertion in effect
  at a time, positive or negative (as the transitional modeling paper defines decisiveness), so a
  negative assertion of another value retracts what was held as well.
- **crt without decisiveness** lets a positor hold several values at once. An insert adds an
  alternative and retracts nothing. An update of a value at the changing time of the shown version
  (always, for a static attribute or tie) is a correction, which retracts the shown posit before
  the new value is asserted. The latest and point-in-time views still show one row for each
  identity and positor, the latest positive assertion; the assembled views show every value that
  is held, for whoever wants to weigh the alternatives.

What a positor holds may not contradict itself. In decisive models that is so by construction,
and another value at a positing time where the positor already holds one is refused as a
contradiction, since which of the two was meant cannot be told. Without decisiveness the triggers
apply the non-contradiction of transitional modeling: in what the positor holds at the changing
time of a new assertion, as of its positing time, a positive reliability counts as it is and a
negative one as one plus it, and the sum may not be more than one. "40 percent not A" and "40
percent not B" are 60 percent A and 60 percent B, which is refused; being certain that any number
of values are not it is not. The check is made on the slice that the new assertion is in (its
positor, its changing time, its positing time), which is the only one an assertion that arrives in
order can make contradictory: other changing times are slices of their own, and a retraction only
lowers the sum.

A correction to the value that the version before already has is a restatement. An idempotent
attribute or tie skips the restatement, but in a decisive model it still retracts what it corrects;
one that may not be restated refuses it, and the version has to be retracted instead.

A tie has corrections when it has identifiers and other roles: other values for the same
identifiers. A tie without identifiers is all identity, so another value is another posit, and
nothing is retracted.

Only the posit in effect is retracted, the one that would be shown. In a database loaded before
corrections retracted, a positor can hold several values from earlier corrections; they are left as
they are, and a correction retracts the one in effect.

**Assertions that arrive late.** The rules above hold when each positor's assertions arrive in the
order of their positing times. An assertion posited before one already stored is stored with its
start: it retracts what was held before it, at its own positing time. Nothing ends it, though:
with decisiveness it should end at the next assertion of another value that is already stored,
and the triggers do not move or add that retraction, since that would change rows already written
on what may be a wrong positing time. The views still show the later assertion after its positing
time; only if that one is retracted does the late one show where nothing should. Without
decisiveness the non-contradiction check is only made at the positing time of the late assertion,
not at the later ones it also falls in. Load in positing order, or check the result, when the
order cannot be relied on.

### What the crt views show

The latest, point-in-time, now and difference perspectives of crt, in SQL Server and in Snowflake,
show positive assertions only, one row for each identity and positor. What they show is the information in effect, as transitional
modeling defines it: for a historized attribute or tie, the latest changing time at which the
positor has an assertion that is not a retraction decides, and an assertion there supersedes those
at earlier changing times whatever its sign. So "Red" from 2000 followed by "certainly not Green"
from 2001 shows nothing from 2001 on (the views used to show Red), while a point in time in 2000
still shows Red. To go on believing Red past 2001, assert Red at 2001 too; without decisiveness it
is then held together with "not Green", and with decisiveness it replaces it, since being certain
of Red already says that it is not Green. A retraction does not supersede anything: retracting
"not Green" brings Red from 2000 back. The time-traveling functions (`t<name>`) take the assertion
to show as an argument; asked for positive or negative assertions they follow the same rule, asked
for all or for the uncertain they show the latest assertion as it is.
