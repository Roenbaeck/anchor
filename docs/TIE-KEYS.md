# Keys of ties, held over time: a proposal (issue #1)

Status: proposed on 2026-12-17, nothing implemented. This is for whoever decides on it and whoever builds it. It assumes
[ANCHOR.md](ANCHOR.md) (ties, roles and cardinality) and [GENERATORS.md](GENERATORS.md) (how the SQL is generated).

**Superseded in part (2026-12-18)** by [CONSTRAINTS.md](CONSTRAINTS.md): a key is written as a `<constraint>` of the tie, in the
notation of the owner's comment on issue #1, instead of the `unique` attribute, and the modeler shows a tie's constraints as
a number on the tie instead of marks on the lines of its roles. So "Keys in the model" and "In the modeler" below are
replaced by it, and so is the open question on cardinalities between some of the roles. What a key means, how each
database keeps it, and the cases of the tests stand.

## What is asked for

Issue #1, "The n-way tie problem" (2014): some ties with more than two roles need cardinalities that the modeler cannot
state.

The cardinality of a tie is decided by one flag on each role, `identifier`. The identifier roles together are the primary
key of the tie, and a tie without identifiers is one to one: each of its anchor roles is a key on its own (ANCHOR.md,
"Cardinality"). So a tie has one key, or one key per anchor role. It cannot have two keys that share a role.

A timetable shows what is missing. A lecturer teaches in a room in a time slot:

```xml
<tie timeRange="date">
    <role role="teaches" type="LE" identifier="false"/>
    <role role="in" type="RO" identifier="true"/>
    <role role="at" type="TS" identifier="true"/>
</tie>
```

Two things hold: a room has one lecturer in a slot (room and slot are a key), and a lecturer is in one room in a slot
(lecturer and slot are a key). The identifiers can say one of them. Making the lecturer an identifier too says neither,
since the key is then all three. Nor can the tie be split into smaller ties: no role determines another on its own, so
ties of two roles would lose which combinations belong together.

Today a model can only get close in one of two ways:

- Pick one key as the identifiers and check the other in the loads, by hand.
- Make the lecture a thing instead of a relationship: a nexus with the three roles and two identifiers (key routes). That
  changes what the model says, and a route ends in values, such as the lecturer's name, not in the lecturer.

## Keys in the model

A tie may have more keys than its identifiers. A role says which ones it is in:

```xml
<tie timeRange="date">
    <role role="teaches" type="LE" identifier="false" unique="1"/>
    <role role="in" type="RO" identifier="true"/>
    <role role="at" type="TS" identifier="true" unique="1"/>
</tie>
```

- `identifier` stays what it is: the roles of the primary key.
- `unique` lists the other keys that the role is in, by number. The roles with a 1 make key 1, here the lecturer and the
  slot. A role can be in more than one key: `unique="1 2"`.
- The numbers are labels. The modeler gives a new key the lowest number that is free, and does not renumber the others
  when one is removed, since the number is in the names of what is generated.
- It is on the role, as `identifier` is, so it stays right when a role is renamed.
- It is not called `key`, since `<key>` is already a step of a key route in the same element. Its name is not one that the
  data type converter looks for (`modules/DataTypeConverter.js` finds data types by attribute name, which is how issue
  #230 happened).

The modeler refuses a key (as a problem, see below) that

- is on a role of a nexus: a nexus is identified by its identity, and its natural keys are routes;
- is in a tie without identifiers: each of its anchor roles is a key already;
- has all of the identifiers, or the same roles as another key: the primary key or the other key says it already.

It hints at a key that has all the roles of another key (it says nothing more), and at one that lies within the
identifiers (the identifiers could be just those roles).

## What a key means

In a static tie: no two rows have the same values in the roles of the key.

In a historized tie: no two rows that hold at the same time have the same values in the roles of the key. Which rows hold
at a time is what the perspectives say: for each combination of identifiers, the row with the latest changing time up to
then. So a row holds from its changing time until the next row with the same identifiers, or for good if there is none.
Put another way: the point-in-time perspective, at any time, has no two rows with the same values in the key.

Ties without identifiers need nothing new. Their perspectives keep them one to one at every time, since a row holds until
a later row shares any of its anchors (the `OR` in their perspectives), and their unique constraints keep two rows from
starting at the same time.

## How a database keeps it

### Static ties

A static key is a unique constraint, as the keys of a tie without identifiers are: `constraint <tie>_uq1 unique (...)`.
Where a database has none, or does not enforce them, the integrity checks look for it.

### Historized ties

A unique constraint on the key and the changing time keeps two rows from starting at the same time, but rows that start at
different times can still hold together. The check has to compare times. A row breaks a key when a row of other
identifiers, with the same values in the key, holds at a time that it holds too:

- the other row starts before this one ends (or this one never ends), and
- this one starts before the other ends (or the other never ends),

where a row ends at the changing time of the next row with the same identifiers.

**The check of the article.** [Implementing constraints](https://www.anchormodeling.com/implementing-constraints/) (the
script is at https://pastebin.com/4eY4w30y) checks a stage name in the point-in-time perspective at the changing time of the
inserted row. That finds every conflict as long as history arrives in order. It misses history that arrives late:

1. Ann teaches in room 1 in the Monday slot from February.
2. Then the history of room 2 arrives: Ann from January, and nothing later.
3. At January, the time the check looks at, room 1 has nobody, so the row is let in.
4. From February Ann is in two rooms.

The check above finds it, since the row of room 2 holds from January on and the row of room 1 from February on.

**What an insert can break.** A new row holds from its changing time until the next change of its identifiers. It also
ends the row before it with the same identifiers, which only takes away. So an insert can only add conflicts that its own
rows are in, and the check looks at the inserted rows only, which keeps it cheap. A delete is different: the row before a
deleted row then lasts longer. The restatement trigger of SQL Server says of the same thing that "the remaining
information will not be checked" after deletes, and this proposal does the same (see the open questions).

**Where the check goes:**

| Database | Static tie | Historized tie |
|---|---|---|
| SQL Server | unique constraint | a trigger after insert, `kt_<tie>`, like the restatement trigger `rt_<tie>` |
| PostgreSQL | unique constraint | a constraint trigger `kt_<tie>` after insert, deferred to the commit |
| Oracle | unique constraint | a compound trigger `kt_<tie>` that collects the inserted rows and checks them after the statement (a row trigger cannot read its own table, the after-statement part can) |
| Snowflake | unique constraint, `RELY`, and a check in `ic_<tie>` | a check in `ic_<tie>` |
| BigQuery, StarRocks | a check in `ic_<tie>` | a check in `ic_<tie>` |
| Vertica | unique constraint (declared, not enforced, as its others) | nothing: Vertica has no triggers and no integrity checks |

A historized key also gets an index on its roles and the changing time, which the check looks rows up by (SQL Server,
PostgreSQL, Oracle). The row before or after, by identifiers, is found by the primary key.

For the timetable, the SQL Server trigger would be this (written by hand, and tested on SQL Server 2014; see the end of
"What it costs, and in what order"):

```sql
CREATE TRIGGER [dbo].[kt_LE_teaches_RO_in_TS_at] ON [dbo].[LE_teaches_RO_in_TS_at]
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @message varchar(max);
    DECLARE @locked int;
    -- loads of the tie wait for each other from here to the end of the transaction (see "Loads at the same time")
    EXEC @locked = sp_getapplock @Resource = 'kt_LE_teaches_RO_in_TS_at', @LockMode = 'Exclusive', @LockOwner = 'Transaction';
    IF @locked < 0
    BEGIN
        -- a lock that times out (SET LOCK_TIMEOUT) would otherwise leave the key unchecked
        RAISERROR('Key 1 of LE_teaches_RO_in_TS_at could not be checked, since the tie could not be locked', 16, 1);
        ROLLBACK;
        RETURN;
    END
    -- key 1: LE_ID_teaches, TS_ID_at
    SET @message = (
        SELECT TOP 1
            i.LE_ID_teaches, i.TS_ID_at, i.RO_ID_in, i.LE_teaches_RO_in_TS_at_ChangedAt,
            o.RO_ID_in, o.LE_teaches_RO_in_TS_at_ChangedAt
        FROM
            inserted i
        JOIN
            [dbo].[LE_teaches_RO_in_TS_at] o
        ON
            o.LE_ID_teaches = i.LE_ID_teaches AND o.TS_ID_at = i.TS_ID_at          -- the same values in the key
        AND NOT (o.RO_ID_in = i.RO_ID_in AND o.TS_ID_at = i.TS_ID_at)              -- other identifiers
        WHERE NOT EXISTS (                                                         -- the inserted row has not ended
            SELECT 42 FROM [dbo].[LE_teaches_RO_in_TS_at] n                        -- when the other starts
            WHERE n.RO_ID_in = i.RO_ID_in AND n.TS_ID_at = i.TS_ID_at
            AND n.LE_teaches_RO_in_TS_at_ChangedAt > i.LE_teaches_RO_in_TS_at_ChangedAt
            AND n.LE_teaches_RO_in_TS_at_ChangedAt <= o.LE_teaches_RO_in_TS_at_ChangedAt
        )
        AND NOT EXISTS (                                                           -- and the other has not ended
            SELECT 42 FROM [dbo].[LE_teaches_RO_in_TS_at] n                        -- when the inserted row starts
            WHERE n.RO_ID_in = o.RO_ID_in AND n.TS_ID_at = o.TS_ID_at
            AND n.LE_teaches_RO_in_TS_at_ChangedAt > o.LE_teaches_RO_in_TS_at_ChangedAt
            AND n.LE_teaches_RO_in_TS_at_ChangedAt <= i.LE_teaches_RO_in_TS_at_ChangedAt
        )
        FOR XML PATH('')
    );
    IF @message IS NOT NULL
    BEGIN
        SET @message = 'Key 1 of LE_teaches_RO_in_TS_at held twice at one time for: ' + @message;
        RAISERROR(@message, 16, 1);
        ROLLBACK;
    END
END
GO
```

Neither row's end needs to be computed: "this row has not ended when the other starts" is that no row of its identifiers
starts after it and no later than the other. Two rows of the same statement that break a key between them are caught, since
an after trigger sees all of them. The integrity checks of Snowflake, BigQuery and StarRocks make the same test over all
the rows, with the end of each row from `LEAD` over its identifiers, as a row of `ic_<tie>`: `duplicate unique key 1` in a
static tie, `duplicate unique key 1 over time` in a historized one.

**When it is checked.** A row can only be checked against the rows that are there, and its end comes with the next row of
its identifiers. A load that puts in a row before the row that ends it can therefore be refused, although the load as a
whole is right. So the check runs where it sees as much of the load as it can:

- In SQL Server, after each statement, as a constraint is checked. A load through the latest view is one statement, since
  the view's insert trigger puts all of its rows into the tie with one `INSERT`. A load in more than one statement has to
  keep the key after each of them.
- In PostgreSQL, when the transaction commits, by a constraint trigger that is `DEFERRABLE INITIALLY DEFERRED`. It is not
  in the insert trigger `it_<tie>`: that runs for each row before it is stored, and the rows of one statement come in no set
  order, so a right statement could be refused depending on the order. The latest view puts rows in a row at a time as
  well. At the commit, every row of the transaction is there, so a load can put the rows of a history in, in any order.
- In Oracle, after each statement, by a compound trigger on the tie table, which checks rows put straight into the table
  too (the rules in `ip_<tie>` do not). But Oracle has no deferred triggers, and the latest view's triggers put rows in a
  row at a time, so a load through the view is checked a row at a time. No one order of the rows is safe for every load:
  Ann moving from room 1 (since January) to room 2 in March needs room 1's next row before room 2's, while late history
  needs the later rows of a room before its earlier ones. A load that the view refuses for its order can put its rows
  straight into the table with one `INSERT`.

**Loads at the same time.** A unique constraint holds whatever the transactions do. This check does not: when two
transactions each insert one of two rows that break a key, neither sees the other's row, and both get through. That
happens where reads see the last committed rows, which is always in PostgreSQL and Oracle and in SQL Server with
`READ_COMMITTED_SNAPSHOT`. The check can take a lock on the tie for the rest of the transaction first (`sp_getapplock`,
`pg_advisory_xact_lock`, `DBMS_LOCK.REQUEST`), which makes loads of that tie wait for each other. Loads of one tie are
seldom run side by side, so this proposal takes the lock.

### The bindings and the templates

`Helpers.js` gives each tie a list `tie.keys`, empty when the tie has none. Each key has its `number`, its `name`
(`<tie>_uq<number>`) and its `roles`, the bindings of its roles in the order of the tie. The check also needs
`tie.identifiers`, which is there.

The templates of uni that change: `CreateTies` of every database (the unique constraints and the indexes), a new
template for the trigger in SQL Server, PostgreSQL and Oracle (in SQL Server after `AddTieRestatementConstraints`; it is
made whether or not the views have triggers, since it guards the table), and `CreateIntegrityChecks` of Snowflake,
BigQuery and StarRocks. A model without keys gets the same SQL as today, so every golden file must stay identical, which
is how the change is checked.

## In the modeler

### How a key is drawn

Today each role of a tie has a bubble with one bar (not an identifier) or three bars (an identifier). For a tie with one
key that is the whole cardinality. For a tie with more keys, the drawing has to show which roles each key spans.

A key is drawn as a short mark across the line of each of its roles, between the tie and the bubble. Key 1 is nearest
the tie and each next key a step further out, so the marks of one key are at the same distance from the tie, like a ring
that is only drawn where the key's roles are. ORM draws its uniqueness constraints as bars over the roles they span; this
is the same idea for roles that leave the tie in every direction. Pointing at a mark lights up the lines of the key's roles
and says which they are, as a selected route lights up its stops:

![The timetable tie with key 1 drawn as marks on the lines of LE teaches and TS at; on the right, pointing at a mark](images/tie_keys.svg)

- The bubbles keep their bars: three bars for the identifiers, the primary key.
- The marks follow the line when it is bent, as the bubble does (`Role.curvePoint`), and are in exported pictures and in
  the documentation's picture.
- Clicking a mark selects the key, so that *Delete selected* removes it.

### How a key is made

- **In the drawing:** select roles of one tie and choose *Make key of selected* in the context menu, or press `u`. It is
  offered when the roles are of one tie that has identifiers, they do not include all of its identifiers, and no key has
  the same roles.
- **In the tie's form** (the properties panel and the context menu): a row *Keys* with a grid, a line for each role of the
  tie and a column for each key. The first column is the identifiers, the same as *Toggle identifier*, and the last is
  empty, to start a new key in:

  | Role | Identifier | 1 | (new) |
  |---|---|---|---|
  | LE teaches | | ✓ | |
  | RO in | ✓ | | |
  | TS at | ✓ | ✓ | |

  Taking the last role out of a key removes the key. The form is a table of single fields today (`EditForm.fill`), so the
  grid is a new kind of field, built by its own `setElement`.
- When a role is removed from a tie, it leaves its keys, and a key left without roles is removed.

### What is checked

The rules in "Keys in the model" go into `modules/ModelCheck.js`, so the generators refuse what the modeler shows as a
problem, and the hints into the Problems panel's hints. Both point at the tie. Toggling an identifier can make a key
wrong (when the key then has all of the identifiers); that shows as a problem, as other mistakes do, and does not stop the
toggle.

### Elsewhere

- `Tie.fromXML` and `toXML` read and write `unique`. A modeler before this one drops it when it saves a model, since each
  construct writes only what it knows.
- The documentation lists the keys of each tie.
- `anchor.xsd` gets the attribute (a list of positive integers) and an assertion that no role of a nexus has it.
  `ANCHOR.md` gets it under "Cardinality", so that the agent skills know it.

## Natural keys over time (later)

The case of the article is a natural key: a stage name that only one stage has at any time. Natural keys are routes
(ANCHOR.md, "Keys and identifiers"), and their checks (`ic_key_` and the table that the refresh procedure fills) look at the
latest values only.

A route through one historized attribute is the same check as a historized tie key: the rows of the attribute, with the
anchor as the identifiers and the value as the key. So what is built for ties can make a trigger, or a check in `ic_key_`,
for those routes too. A route through more than one historized part (the article's stage name and performance date,
through a tie) needs a check on each table along it, at the changing times of each part. `pkey_<anchor>_<route>(time)`
gives the key at a time already, so that check is "no key twice in `pkey_` at any changing time that the statement adds".

## Bitemporal and concurrent-reliance-temporal (later)

In crt each positor has a history of its own, and a key holds per positor. In both bi and crt a key would have to hold at
every positing time too, among the posits that are asserted then, as the article says of the bitemporal triggers. That
is designed once uni works.

## What it costs, and in what order

1. **The model and the modeler.** The attribute, the rules in ModelCheck, the marks, the operation, the grid, the
   documentation, `anchor.xsd` and `ANCHOR.md`. Nothing generated changes yet.
2. **Static keys in uni**, in the seven databases. Golden models with keys: the timetable, static and historized.
3. **Historized keys in uni**: the SQL Server trigger, the PostgreSQL constraint trigger, the Oracle compound trigger, the
   integrity checks of Snowflake, BigQuery and StarRocks. Server tests for the cases below (sqlserver-tests,
   postgres-tests, snowflake-tests).
4. **Natural keys over time**, routes through one historized attribute first.
5. **bi and crt.**

The first three answer issue #1. The cases that the tests of step 3 need, for the timetable with the key of the lecturer
and the slot (each a statement, with what the check of this proposal and the check of the article should say):

| Case | This proposal | The article |
|---|---|---|
| Late history: room 2 from January after room 1 from February, Ann in both, nothing later | refused | let in |
| The same, but room 2 says Bob takes over on February 1 | let in | let in |
| Two rows of one statement: Cid in room 3 from March 1 and in room 4 from March 15 | refused | refused |
| Dan in room 5 until March; then room 6 from April | let in | let in |
| ... and then room 6 from February | refused | refused |
| Fay in room 7 from January for good; then room 8 from June | refused | refused |
| Late history that ends before the other starts: room 9 from January until April, room 10 from May | let in | let in |
| Jo in room 11 from March; then room 12's history: Kim from January, Jo from February | refused | let in |

These cases ran on Snowflake on 2026-12-17, as one query that rebuilds the table after each statement and runs three
tests: the one of this proposal with the end of each row from `LEAD`, the same test written as the trigger above writes it
(with `NOT EXISTS`), and the one of the article. All three said what the table says.

They also ran on SQL Server 2014 (12.0.6433) the same day, in a database made for it and dropped afterwards: the SQL that
the generators write today for the timetable, plus the trigger above. Every case did what the table says, both with the
rows put straight into the tie table and through the latest view, and a refused statement left no rows. Then two loads at
the same time, with `READ_COMMITTED_SNAPSHOT` on, the first inserting Ann in room 1 and not committing yet, the second Ann
in room 2 in the same slot: without the lock the second did not wait and got in, so both rows were stored; with the lock
it waited until the first committed and was refused.

## Open questions

- **The notation.** Marks across the lines (proposed), or the key numbers next to the role names? A mark is a bar, as the
  bubble of a role outside the identifiers is; is that confusing?
- **The name** of the attribute, `unique`.
- **The lock** in the check: always (proposed), as an option of the tie, or never?
- **When it is checked.** PostgreSQL at the commit, SQL Server and Oracle after each statement, and Oracle's latest view a
  row at a time. Is that difference acceptable, or should every database check after each statement, as SQL Server does?
- **Deletes** in deletable ties: should the check also run after a delete, for the row before the deleted one, or are
  deletes left unchecked, as they are for restatements? (The integrity checks of Snowflake, BigQuery and StarRocks find
  it either way.)
- **Cardinalities between some of the roles that are not keys**, the issue's pairwise ones: in (husband, wife, minister,
  church) with the couple as the key, that a husband is always married by the same minister. Such a dependency means the tie
  holds two facts, and it can be split at it without losing anything (Heath's theorem): (husband, minister) with the
  husband as the key, and (husband, wife, church). This proposal has keys only. Should the modeler know dependencies too,
  or say that the tie should be split?
- **Minimum cardinalities**, such as that every lecturer is in the timetable, cannot be kept while loading, since anchors
  are loaded before their ties. An integrity check could list what is missing. Is that wanted?
