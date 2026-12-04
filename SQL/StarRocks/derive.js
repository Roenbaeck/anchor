// derive.js: the values the StarRocks templates need that Anchor's sisulets compute with helper
// functions or small expressions at generation time. The resolver runs it after Helpers.js and
// the naming conventions, in the same scope, so it can use their helpers and iterators.
//
// Facts are derived here, and the few ready-made strings that a template cannot put together: the values of the table
// properties that name keys, each of which has to be one string literal on one line.
//
//   comment         the description as the body of a string literal in single quotes, or null
//   hasComment      whether there is one. Tested instead of `comment`, which a template would read
//                   as false for a description that is literally "0", "false" or "null".
//   attributeCount  the number of attributes of an anchor or nexus
//   roleCount       the number of roles of a nexus or tie
//   uniqueColumnName       the column that a knot is unique on: its checksum if it has one, else its value
//   comparedColumnName     the column that tells whether an attribute has changed: its checksum if it has one,
//                          else its value (a knotted attribute's value column is the reference to the knot)
//   isComparable           whether two values of the attribute can be compared with =; a json, an array, a map, a
//                          struct, a bitmap and a hll cannot, unless there is a checksum to compare
//   schema.capsules        the databases of the model, each once
//
// The counts are data because a path in a template reaches only what the JSON holds. A template
// cannot ask an array for its length: JSON has no such member, and the JSON functions of SQL
// Server, which run the same templates, do not either.

// returns the description of a construct as an escaped string literal body, or null if it has none (a backslash
// is an escape character in a StarRocks string literal, so it is doubled, and so is a single quote)
var describe = function(construct) {
    if(!construct || !construct.description || !construct.description._description)
        return null;
    var text = String(construct.description._description).replace(/\s+/g, ' ').trim();
    if(text.length == 0)
        return null;
    return text.replace(/\\/g, '\\\\').replace(/'/g, "''");
};

function deriveComment(construct) {
    var comment = describe(construct);
    construct.comment = comment;
    construct.hasComment = comment !== null;
}

deriveComment(schema);

var knot;
while (knot = schema.nextKnot()) {
    deriveComment(knot);
    knot.uniqueColumnName = knot.hasChecksum() ? knot.checksumColumnName : knot.valueColumnName;
}

var anchor;
while (anchor = schema.nextAnchor()) {
    deriveComment(anchor);
    anchor.attributeCount = anchor.attributes ? anchor.attributes.length : 0;
}

var attribute;
while (attribute = schema.nextAttribute()) {
    deriveComment(attribute);
    var checksummed = !attribute.isKnotted() && attribute.hasChecksum();
    attribute.comparedColumnName = checksummed ? attribute.checksumColumnName : attribute.valueColumnName;
    attribute.isComparable = checksummed || attribute.isKnotted() || !/^\s*(json|array|map|struct|bitmap|hll|percentile)\b/i.test(attribute.dataRange || '');
}

var nexus, role;
while (nexus = schema.nextNexus()) {
    deriveComment(nexus);
    nexus.attributeCount = nexus.attributes ? nexus.attributes.length : 0;
    nexus.roleCount = nexus.roles ? nexus.roles.length : 0;
    while (role = nexus.nextRole()) deriveComment(role);
}

var tie;
while (tie = schema.nextTie()) {
    deriveComment(tie);
    tie.roleCount = tie.roles ? tie.roles.length : 0;
    while (role = tie.nextRole()) deriveComment(role);
}

// the databases that the model uses, each once, so that the script can make them before it makes anything in them; a
// name is written in backticks in the templates, so it is used as it is
var capsules = [];
var addCapsule = function(name) {
    if (name && capsules.indexOf(name) < 0) capsules.push(name);
};
var schemaOwner;
addCapsule(schema.metadata.encapsulation);
while (schemaOwner = schema.nextKnot()) addCapsule(schemaOwner.capsule);
while (schemaOwner = schema.nextAnchor()) addCapsule(schemaOwner.capsule);
while (schemaOwner = schema.nextNexus()) addCapsule(schemaOwner.capsule);
while (schemaOwner = schema.nextAttribute()) addCapsule(schemaOwner.capsule);
while (schemaOwner = schema.nextTie()) addCapsule(schemaOwner.capsule);
schema.capsules = capsules.map(function(name) { return { name: name }; });

// StarRocks has no function that returns a table, so the perspectives that take a time are not made; the latest and the now
// perspectives are views, and a view is written once for each of them. Each anchor, nexus and tie lists them.
//
//   perspectives    the views of an anchor, nexus or tie: name (l or n before the name of the construct), and whether the
//                   view looks only at what has changed by now
var perspectiveOwner;
var perspectivesOf = function(construct) {
    construct.perspectives = [
        { name: 'l' + construct.name, filtered: false },
        { name: 'n' + construct.name, filtered: true }
    ];
};
while (perspectiveOwner = schema.nextAnchor()) perspectivesOf(perspectiveOwner);
while (perspectiveOwner = schema.nextNexus()) perspectivesOf(perspectiveOwner);
while (perspectiveOwner = schema.nextTie()) perspectivesOf(perspectiveOwner);

// Distribution. Every table of an anchor is hashed on the anchor's identity into the same number of buckets, and the tables
// are colocated: they are in one colocation group, so that the bucket of an identity is on the same backend for all of them
// and a join on the identity is made where the rows are. A nexus and its attributes are the same. A tie is distributed by one
// of its roles, and is in that anchor's or nexus's group: the first role that is an anchor or a nexus and is part of the
// primary key (its identifiers, or all roles if it has none), since a Primary Key table must be distributed by key columns.
// A group is named after its anchor or nexus. A group of the same name in another database is the same group (from 2.5.4),
// which lets the capsules of a model be different databases; it also means that two models in one cluster with an anchor
// of the same name share its group, and must then give it the same identity type and number of buckets. A knot is small:
// it has one bucket and no group, and the optimizer sends it whole to every backend that joins it (a broadcast join).
//
//   schema.buckets            the number of buckets of every table but a knot: the model's buckets setting, or 8 (all the
//                             tables of a group must have the same number)
//   colocationGroup           the group of an anchor, nexus, attribute or tie (null for a tie of knots alone)
//   distributionColumnName    the column it is hashed on
var buckets = parseInt(schema.metadata.buckets, 10);
schema.buckets = buckets > 0 ? buckets : 8;
while (anchor = schema.nextAnchor()) {
    anchor.colocationGroup = anchor.name;
    anchor.distributionColumnName = anchor.identityColumnName;
}
while (nexus = schema.nextNexus()) {
    nexus.colocationGroup = nexus.name;
    nexus.distributionColumnName = nexus.identityColumnName;
}
while (attribute = schema.nextAttribute()) {
    attribute.colocationGroup = attribute.parent.name;
    attribute.distributionColumnName = attribute.entityReferenceName;
}
while (tie = schema.nextTie()) {
    var keyRoles = tie.identifiers && tie.identifiers.length ? tie.identifiers : tie.roles, placing = null;
    for (var kr = 0; kr < keyRoles.length && !placing; kr++) {
        if (tie.role[keyRoles[kr]].entity) placing = tie.role[keyRoles[kr]];
    }
    tie.colocationGroup = placing ? placing.entity.name : null;
    tie.distributionColumnName = placing ? placing.columnName : tie.role[keyRoles[0]].columnName;
}

// Keys that are not enforced, and the properties of a table. A Primary Key table keeps its key unique itself, but the other
// keys of the model are table properties, which the optimizer trusts (to leave out a join, or to rewrite a query to use a
// materialized view) and which nothing checks; the integrity checks (ic_<table>) find what breaks them. StarRocks reads a
// key in a property with a pattern that takes names of letters A-Z and a-z, digits and underscores only, with no quotes
// around them, and needs the table that a foreign key refers to to exist. A key with another name in it cannot be declared:
// it is left out, and the script says so above the table. A missing database in a reference would be the table's own, so
// the database is always given.
//
//   properties      the properties of a knot, anchor, nexus, attribute or tie, as name and value, in the order they are
//                   written: colocate_with (the colocation group), unique_constraints (a knot's value or checksum, and each
//                   anchor role of a tie without identifiers, with the changing time if it is historized; several are
//                   separated by semicolons) and foreign_key_constraints (one reference for each column that refers to
//                   another table, separated by semicolons); empty if there are none
//   keyNotes        the keys that are left out, as text for a comment
function isPlain(name) { return /^[A-Za-z0-9_]+$/.test(String(name)); }
function allPlain(names) {
    for (var p = 0; p < names.length; p++) if (!isPlain(names[p])) return false;
    return true;
}
function leaveOut(owner, what) {
    owner.keyNotes.push({ text: what + ' is not declared: a name in it has other characters than letters A-Z, digits and underscores' });
}
function reference(owner, column, table) {
    if (!allPlain([column, table.capsule, table.name, table.identityColumnName])) {
        leaveOut(owner, 'the reference of ' + column + ' to ' + table.name);
        return null;
    }
    return '(' + column + ') REFERENCES ' + table.capsule + '.' + table.name + '(' + table.identityColumnName + ')';
}
function addProperty(owner, name, values) {
    var given = [];
    for (var v = 0; v < values.length; v++) if (values[v] !== null) given.push(values[v]);
    if (given.length) owner.properties.push({ name: name, value: given.join(';') });
}
function startProperties(owner) {
    owner.properties = [];
    owner.keyNotes = [];
    if (owner.colocationGroup) owner.properties.push({ name: 'colocate_with', value: owner.colocationGroup });
}
while (knot = schema.nextKnot()) {
    startProperties(knot);
    if (isPlain(knot.uniqueColumnName)) addProperty(knot, 'unique_constraints', [knot.uniqueColumnName]);
    else leaveOut(knot, 'that ' + knot.uniqueColumnName + ' is unique');
}
while (anchor = schema.nextAnchor()) startProperties(anchor);
while (attribute = schema.nextAttribute()) {
    startProperties(attribute);
    var references = [reference(attribute, attribute.entityReferenceName, attribute.parent)];
    if (attribute.isKnotted()) references.push(reference(attribute, attribute.knotReferenceName, attribute.knot));
    addProperty(attribute, 'foreign_key_constraints', references);
}
var roleReferences = function(owner) {
    var references = [];
    for (var r = 0; owner.roles && r < owner.roles.length; r++) {
        var ownRole = owner.role[owner.roles[r]];
        references.push(reference(owner, ownRole.columnName, ownRole.entity || ownRole.knot));
    }
    return references;
};
while (nexus = schema.nextNexus()) {
    startProperties(nexus);
    addProperty(nexus, 'foreign_key_constraints', roleReferences(nexus));
}
while (tie = schema.nextTie()) {
    startProperties(tie);
    var uniques = [];
    if (!(tie.identifiers && tie.identifiers.length)) {
        for (var ar = 0; tie.anchorRoles && ar < tie.anchorRoles.length; ar++) {
            var anchorRole = tie.role[tie.anchorRoles[ar]];
            var unique = tie.isHistorized() ? [anchorRole.columnName, tie.changingColumnName] : [anchorRole.columnName];
            if (allPlain(unique)) uniques.push(unique.join(','));
            else leaveOut(tie, 'that ' + unique.join(', ') + ' is unique');
        }
    }
    addProperty(tie, 'unique_constraints', uniques);
    addProperty(tie, 'foreign_key_constraints', roleReferences(tie));
}

// Natural keys: the routes of every anchor and nexus, from naturalKeys() in Helpers.js. A checksum is xx_hash3_64() of the
// value as text, a bigint like the column it is read from. A value is compared with = when a key is looked up and when the
// integrity check looks for a key that two identities have; a json, an array, a map, a struct, a bitmap and a hll cannot
// be, so a route with such a value and no checksum on it is not usable.
//
//   schema.naturalKeys   one item for each route, as naturalKeys() describes it
schema.naturalKeys = naturalKeys();
var naturalKey, naturalKeyColumn;
for (var nk = 0; nk < schema.naturalKeys.length; nk++) {
    naturalKey = schema.naturalKeys[nk];
    for (var nc = 0; nc < naturalKey.columns.length; nc++) {
        naturalKeyColumn = naturalKey.columns[nc];
        if (naturalKeyColumn.isChecksum) naturalKeyColumn.type = 'bigint';
    }
    for (nc = 0; nc < naturalKey.matches.length; nc++) {
        naturalKeyColumn = naturalKey.matches[nc];
        if (naturalKeyColumn.isChecksum) naturalKeyColumn.type = 'bigint';
        else if (naturalKey.usable && /^\s*(json|array|map|struct|bitmap|hll|percentile)\b/i.test(naturalKeyColumn.type || '')) {
            naturalKey.usable = false;
            naturalKey.problem = naturalKeyColumn.name + ' is a ' + naturalKeyColumn.type + ', which cannot be compared, and it has no checksum';
        }
    }
    if (!naturalKey.usable) {
        naturalKey.notes = [];
        naturalKey.joins = [];
        naturalKey.columns = [];
        naturalKey.matches = [];
    }
}

// the type of the column of a role of a nexus or tie: the identity of the anchor, nexus or knot that it refers to
//
//   columnType      that type
var typedRole;
while (nexus = schema.nextNexus()) while (typedRole = nexus.nextRole()) typedRole.columnType = (typedRole.entity || typedRole.knot).identity;
while (tie = schema.nextTie()) while (typedRole = tie.nextRole()) typedRole.columnType = (typedRole.entity || typedRole.knot).identity;
