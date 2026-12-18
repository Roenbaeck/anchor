# Constraints on ties: a proposal (issue #1)

Status: proposed on 2026-12-18. Step 1 of "What it costs" (the notation and the modeler) is implemented (2026-12-18): the
reader and its problems and hints in ModelCheck, `<constraint>` in the model and in `anchor.xsd`, the number on the tie,
the label, the form, `u`, the documentation, and the comment in the generated code (`SQL/Constraints.sisula`). Nothing is
checked by the generated code yet. It replaces how [TIE-KEYS.md](TIE-KEYS.md) writes keys in the model
(the `unique` attribute) and how the modeler shows them. What a key means, and how each database keeps it, stay as
TIE-KEYS.md says. This is for whoever decides on it and whoever builds it.

## Why a language

Issue #1 asks for more than keys. The owner's comment on it gives two kinds of cardinality that a tie of four roles
(husband, wife, minister, church) needs, in a notation of its own:

- pairwise: `{(husband, 1, *), (minister, 1, 1)}`, a husband is married by one minister, and a minister marries many
  husbands;
- combined: `{({husband, wife}, 1, *), ({minister, church}, 1, 1)}`, a couple is married by one minister in one church,
  and a minister in a church marries many couples.

A flag or a number on each role (`identifier`, or TIE-KEYS.md's `unique`) can only say keys: which roles, together,
appear once. The comment's notation says keys too, and also what holds between some of the roles, how many at most and
how many at least. So a tie gets `<constraint>` elements written in that notation. The whole notation is designed here,
and its forms are built in the order of "What it costs". A model that is written with the first form stays valid when
the rest is built, and a model written with a later form is kept, not misread, by a modeler that does not know it yet.

## The notation

A constraint is a set of two or more terms. A term is some roles of the tie, with the least and the most number of
combinations of them that the rest of the constraint's roles can occur with:

```
rule        = cardinality                         (the only form for now: see "Forward compatibility")
cardinality = "{" term "," term { "," term } "}"
term        = "(" roles "," least "," most ")"
roles       = role | "{" role { "," role } "}"
role        = [ type ] name                       teaches, or LE teaches when two roles of the tie are called teaches
least       = number
most        = number | "*"
number      = digit { digit }
```

- There may be white space between any two symbols, and there is between a `type` and a `name`. They are words: anything
  but white space and the symbols `{ } ( ) ,`.
- A role is named by its role name, as the drawing shows it. When two roles of the tie have the same name (they then
  have different types, or their columns would clash), it is named by the type and the name, as the modeler labels it:
  `LE teaches`.
- The terms of a constraint have no role in common. Their roles need not be all the roles of the tie.
- `{in}` is the same as `in`. The order of the terms, and of the roles in a term, says nothing.
- `*` is "any number".

## What it means

Take a constraint with the terms (R<sub>1</sub>, l<sub>1</sub>, m<sub>1</sub>) to (R<sub>k</sub>, l<sub>k</sub>,
m<sub>k</sub>), and let S be all of their roles. Take the rows of the tie that hold, and keep only the roles in S, each
combination once. Then, for each term i: each combination of the roles of S outside R<sub>i</sub> occurs with at least
l<sub>i</sub> and at most m<sub>i</sub> combinations of the roles in R<sub>i</sub>.

"The rows that hold" is what TIE-KEYS.md says it is. In a static tie it is all of its rows. In a historized tie it is
the rows that hold at a time, and the constraint holds at every time: the point-in-time perspective, at any time,
satisfies it.

A combination that is in the tie occurs at least once, so a least of 0 and a least of 1 say the same. A least of 2 or
more says something; see "What it costs" for when it can be checked. That every instance of an anchor takes part (every
lecturer is in the timetable) is not something a least says; it would be a form of its own ("Forward compatibility").

### Keys are constraints

The timetable of TIE-KEYS.md, where a lecturer is in one room in a time slot, is

```xml
<tie timeRange="date">
    <role role="teaches" type="LE" identifier="false"/>
    <role role="in" type="RO" identifier="true"/>
    <role role="at" type="TS" identifier="true"/>
    <constraint rule="{({teaches, at}, 1, *), (in, 1, 1)}">
        <description>A lecturer is in one room in a time slot.</description>
    </constraint>
</tie>
```

The term `(in, 1, 1)` says it: at any time, each combination of a lecturer and a slot occurs with exactly one room. The
other term, `({teaches, at}, 1, *)`, says nothing (a room has any number of lecturers and slots); it is there because a
constraint is a set of terms, as in the issue.

In general, roles K of a tie with the roles T are a key when `{(K, 1, *), (T - K, 1, 1)}`. One constraint can also say
the whole cardinality of a tie: `{(teaches, 1, 1), (in, 1, 1), (at, 1, *)}` says both that a room and a slot have one
lecturer (which the identifiers say) and that a lecturer and a slot have one room.

### What a term says

| Least, most | Says, for each combination of the other roles of the constraint | Example |
|---|---|---|
| 0 or 1, 1 | exactly one | `(in, 1, 1)`: a lecturer and a slot have one room |
| 0 or 1, n | at most n | `(in, 1, 3)`: a lecturer is in at most three rooms in a slot |
| m, `*` | at least m | `(in, 2, *)`: ... in at least two rooms |
| m, n | between m and n | `(in, 2, 3)` |
| 0 or 1, `*` | nothing | `({teaches, at}, 1, *)` above |

A term with most 1 is a dependency: the other roles of the constraint decide the roles of the term. When the other
roles and the term are all the roles of the tie, the other roles are a key. When they are not, as in the issue's
`{(husband, 1, *), (minister, 1, 1)}` in a tie that also has wife and church, it is a dependency within the tie, which
no key can say.

### The issue's example

```xml
<tie>
    <role role="husband" type="PE" identifier="true"/>
    <role role="wife" type="PE" identifier="true"/>
    <role role="minister" type="PE" identifier="true"/>
    <role role="church" type="CH" identifier="true"/>
    <constraint rule="{(husband, 1, *), (minister, 1, 1)}"/>
    <constraint rule="{({husband, wife}, 1, *), ({minister, church}, 1, 1)}"/>
</tie>
```

With all four roles as identifiers, which is what the modeler can say today, the second constraint makes the couple a
key. The first is a dependency within the tie: a husband is married by one minister, whoever the wife and the church.
By Heath's theorem such a tie holds two facts and can be split without losing anything, into (husband, minister) and
(husband, wife, church). The modeler says so as a hint (below), and leaves the decision to whoever models it.

### In words

The modeler says each constraint in words: in its hover label, in the tie's form, in the documentation and in the
Problems panel. Each term that says something is a sentence, with the roles as the modeler labels them:

> At any time, each combination of LE teaches and TS at occurs with exactly one RO in.

A static tie leaves out "At any time". A term that says nothing is left out.

## In the model

```xml
<constraint rule="{({teaches, at}, 1, *), (in, 1, 1)}">
    <description>...</description>
    <metadata .../>
</constraint>
```

- `<constraint>` is a child of `<tie>`, after its roles, as many as there are constraints. It has the elements that
  every construct has (`description`, `metadata`), and no `layout`.
- `rule` is the constraint in the notation, as written. The modeler keeps it as written, so that what it cannot read
  (a mistake, or a form from a later version) is kept too.
- How a constraint is kept, as opposed to what it says, goes in its `<metadata>`, so that the notation never has to
  change for it: the lock of TIE-KEYS.md, for example, or a constraint that is only documentation.
- A modeler before this one drops the element when it saves a model, since each construct writes only what it knows.
- `anchor.xsd` gets the element. The notation is checked by ModelCheck, not by the schema.
- `rule` is not a name that the data type converter looks for (issue #230). The description of a constraint is not the
  description of its tie: what reads a tie's description has to read its own child, as Tie.js does.

## What is checked

ModelCheck reads the rule (the reader is shared by the modeler and the generators, so it is ES5, as ModelCheck is).

Problems:

- it is not the notation (with where it stops being it);
- a role that is not in the tie, a role in two terms, a name that two roles of the tie have, without its type;
- fewer than two terms, a term without roles, a least greater than its most, a most of 0;
- a constraint on a nexus (its identity is its key, and its natural keys are routes; constraints on nexuses are left
  for later).

Hints:

- all it says is said already, by the identifiers, by the tie being one to one, or by the tie's other constraints
  (worked out from the dependencies, the terms with most 1);
- a key that lies within the identifiers: the identifiers could be just its roles;
- a dependency within the tie that is not a key: the tie holds two facts, and could be split (Heath, above);
- a least of 0: it says the same as 1;
- a form that this version does not know: it is kept, and not checked.

The generators check what they can (see "What it costs"), and the generated SQL lists, in a comment, each constraint of
the model that it does not check. Nothing is left out without a word.

## Forward compatibility

So that the notation does not change when more is built:

1. **The first symbol says the form.** `{` is a cardinality. Every other form will begin with a word (a keyword), so a
   version tells a form it does not know from a cardinality that is wrong.
2. **Nothing may follow a cardinality now.** Words after its `}` are kept for qualifiers, such as one that would make a
   constraint hold over the whole history of a tie instead of at each time.
3. **A form or a qualifier that a version does not know is kept**, as written, shown with a hint, and listed in the
   generated SQL as not checked. It is never dropped and never read as something else.
4. **How a constraint is kept is metadata**, as above, not notation.
5. **A role is named as the drawing names it.** Constraints that span ties will need to name roles of other ties; they
   belong in `<schema>`, not in a tie, and the way they name a role is designed with them.

### Sketches of later forms

None of these is designed: the syntax only shows where each would fit. They are not cardinalities, since they say
something about values, or about other ties, and not how many.

- **Roles that must differ.** In the marriage tie, the husband, the wife and the minister are all persons, and no one is
  two of them in one marriage. No count says that:

  ```
  distinct (husband, wife, minister)
  ```

- **Ring constraints**, between two roles of one anchor, such as parent and child in the example model:

  ```
  irreflexive (parent, child)       no one is their own parent
  acyclic (parent, child)           no one is their own ancestor
  ```

- **Every instance takes part**, which a least does not say (see "Decided"). It can only be checked after a load, since
  an anchor is loaded before its ties:

  ```
  mandatory (teaches)               every lecturer is in the timetable
  ```

- **Across ties**, in `<schema>`: a subset (whoever teaches is employed), an exclusion, an equality. Their syntax waits
  for a way to name the roles of other ties (rule 5).
- **A qualifier after a cardinality** (rule 2), such as one that makes it hold over the whole history of the tie instead
  of at each time. Here a lecturer and a slot are only ever in one room, however the timetable changes:

  ```
  {({teaches, at}, 1, *), (in, 1, 1)} ever
  ```

- **Constraints on nexuses.**

Had a later form begun in another way, as `(parent, child) irreflexive` would, a version before it would start to read it
as a cardinality and call it a mistake, and a generator could refuse a model over a constraint that is right. A keyword
first is what lets that version say "a form I do not know" instead. Since a keyword only ever comes first, and a role
name only inside a term, a role may be called `distinct` without a clash.

## In the modeler

- **On the tie:** a small circle with the number of the tie's constraints, on the upper right of the diamond, drawn as the
  circle with a number on the role of a nexus's attribute is (the chronicle). A tie without constraints has none. It is
  in exported pictures and in the documentation's picture.
- **Pointing at the circle** shows the constraints in words. Clicking it selects the tie.
- **In the tie's form** (the properties panel and the context menu): a row *Constraints* with a field for each rule, and
  an empty one to start a new one. Under each, what it says in words, or what is wrong with it. Emptying a field
  removes its constraint. Pointing at a constraint lights up the lines of its roles, as a selected route lights up its
  stops.
- **Make unique key of selected** (`u`): with roles of one tie selected, it writes the key's constraint, such as
  `{({teaches, at}, 1, *), (in, 1, 1)}`, in the tie's order of roles. It is offered when the constraint would say
  something.
- **The documentation** lists each tie's constraints: the rule, what it says in words, and its description.

## What it costs, in order

1. **The notation and the modeler.** The reader in ModelCheck, the problems and hints, `<constraint>` in the model, the
   circle, the form, the operation, the documentation, `anchor.xsd` and `ANCHOR.md`. Nothing generated changes, except
   the comment that lists the constraints that are not checked.
2. **Keys in uni** (terms with most 1 whose constraint has all the roles of the tie), static and historized: TIE-KEYS.md's
   steps 2 and 3.
3. **Dependencies within a tie** (most 1, on some of its roles). The same check, on the roles of the constraint only.
4. **At most n** (most greater than 1). The same check, with a count instead of "another".
5. **At least m** (least 2 or more). It cannot be checked after each statement, since the first row of a combination
   always breaks it. PostgreSQL can check it at the commit, as a deferred constraint trigger; the other databases in an
   integrity check, after a load.
6. **bi and crt**, as TIE-KEYS.md says.

What is generated is one check for each tie that has constraints, and its error says which rule was broken. So no
generated name depends on the number or the order of the constraints.

## Decided

- **A least is counted among the combinations in the tie** (2026-12-18), as the issue's comment meant it: 0 and 1 say the
  same, and `(husband, 1, *)` says that a minister marries any number of husbands. Counting every instance of an anchor
  instead would only be clear for a term whose other side is one anchor role, and could not be checked while loading.

## Open questions

- **The names** `constraint` and `rule`.
- **A dependency within a tie** that is not a key: a hint that the tie could be split (proposed), or a problem?
- **A constraint that the generated SQL does not check yet**: listed in a comment and hinted at (proposed), or should the
  generator refuse the model?
- **What to design next**, of the forms under "Forward compatibility".
